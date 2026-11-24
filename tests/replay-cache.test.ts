import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createPickupLook, setLookFlow, type BrushStroke, type MakeupLook, type PickupLook } from '../packages/domain/src';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { ReplayCheckpointCache, boundaryKeys, prefixLook, replaySuffix } from '../packages/paint-engine/src/replay-cache';
const size = 128, mask = buildMask(parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')), size);
const yieldWork = async () => {};
const sameBits = (a: Float32Array, b: Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
function expectSame(a: PaintCheckpoint, b: PaintCheckpoint) {
  expect(a.tick).toBe(b.tick); expect(a.strokeCount).toBe(b.strokeCount);
  expect(sameBits(a.scalar, b.scalar)).toBe(true); expect(sameBits(a.material, b.material)).toBe(true);
  expect(sameBits(a.brush!.values, b.brush!.values)).toBe(true);
}

/** Deposits, erase, smudges with retained material, cleans and flow switches at recorded ticks. */
function journal(): PickupLook {
  let look: PickupLook = createPickupLook();
  const stroke = (id: string, layerId: string, mode: BrushStroke['mode'], tick: number, u: number, v: number): BrushStroke => ({
    id, layerId, mode, radiusUV: mode === 'smudge' ? .025 : .02, load: .65, seed: 41, applicator: 'precision-tip', material: { model: 'surface-film-v1' },
    ...(mode === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } } : {}),
    ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
    samples: [0, 1, 2].map(i => ({ uv: { u: u + i * .012, v }, pressure: .7, angleRad: 0, tMs: i * 40, simulationTick: tick + i * 2 })) });
  const add = (value: BrushStroke) => { look.strokes.push(value); look.simulation.tick = value.samples.at(-1)!.simulationTick!; };
  add(stroke('gloss-a', 'gloss-clear-lowerLip', 'deposit', 0, .47, .28));
  add(stroke('lip-a', 'lipstick-carmin-upperLip', 'deposit', 12, .46, .335));
  add(stroke('blush-a', 'blush-rose-leftCheek', 'deposit', 30, .7, .48));
  add(stroke('gloss-smudge', 'gloss-clear-lowerLip', 'smudge', 45, .48, .28));
  look.toolCleanEvents.push({ id: 'clean-gloss', productId: 'gloss-clear', afterStrokeId: 'gloss-smudge', tick: 60 }); look.simulation.tick = 60;
  look = setLookFlow(look, false);
  add(stroke('lip-erase', 'lipstick-carmin-upperLip', 'erase', 75, .47, .335));
  add(stroke('blush-b', 'blush-rose-rightCheek', 'deposit', 90, .28, .48));
  look.simulation.tick = 120; look = setLookFlow(look, true);
  add(stroke('blush-smudge', 'blush-rose-rightCheek', 'smudge', 130, .29, .48));
  add(stroke('gloss-b', 'gloss-clear-lowerLip', 'deposit', 150, .5, .28));
  look.simulation.tick = 240; return look;
}
async function fullReplay(look: MakeupLook) {
  const atlas = new PaintAtlas(size, mask); atlas.configureSimulation(look);
  await replayFilmTimelineAsync(look, atlas, yieldWork);
  return { checkpoint: atlas.checkpoint(look), transfer: atlas.lastTransfer };
}
/** What the studio does on undo/redo: restore the furthest exact boundary, replay the suffix. */
async function cachedReplay(look: MakeupLook, cache: ReplayCheckpointCache) {
  const start = cache.nearest(look), atlas = new PaintAtlas(size, mask);
  if (start.entry) atlas.restoreCheckpoint(start.prefix!, start.entry.checkpoint);
  const result = await replaySuffix(look, cache, start, atlas, prefix => atlas.checkpoint(prefix), yieldWork);
  return { checkpoint: atlas.checkpoint(look), transfer: atlas.lastTransfer, from: start.entry?.boundary ?? 0, ...result };
}
const undo = (look: PickupLook) => {
  const next = structuredClone(look), clean = next.toolCleanEvents.at(-1);
  if (clean && clean.afterStrokeId === (next.strokes.at(-1)?.id ?? null)) { next.toolCleanEvents.pop(); return { next, action: clean }; }
  return { next, action: next.strokes.pop()! };
};

describe('replay-cache-v1 : checkpoints exacts pour annuler et rétablir', () => {
  it('reprend à chaque frontière avec les bits du rejeu complet', async () => {
    const look = journal(), cache = new ReplayCheckpointCache(64 * 2 ** 20, 1);
    const reference = await fullReplay(look), seeded = await cachedReplay(look, cache);
    expect(reference.checkpoint.material.some(value => value > 0)).toBe(true); expect(reference.checkpoint.brush!.values.some(value => value > 0)).toBe(true);
    expect(seeded.captured).toBe(look.strokes.length); expectSame(seeded.checkpoint, reference.checkpoint);
    const keys = boundaryKeys(look);
    for (let boundary = 1; boundary <= look.strokes.length; boundary++) {
      // Keep only one entry so that the replay resumes at this boundary.
      const single = new ReplayCheckpointCache(64 * 2 ** 20, 1), entry = cache.nearest({ ...look, strokes: look.strokes.slice(0, boundary) } as MakeupLook).entry!;
      expect(entry.key).toBe(keys[boundary]);
      single.store(look, entry.key, boundary, entry.checkpoint, entry.transfer);
      const resumed = await cachedReplay(look, single);
      expect(resumed.from).toBe(boundary); expectSame(resumed.checkpoint, reference.checkpoint); expect(resumed.transfer).toEqual(reference.transfer);
      // The boundary state is the replay of its prefix look.
      expectSame(entry.checkpoint, (await fullReplay(prefixLook(look, boundary, entry.tick))).checkpoint);
    }
  });

  it('enchaîne annulations, rétablissements et nettoyages comme le rejeu complet', async () => {
    let look = journal(); const cache = new ReplayCheckpointCache(64 * 2 ** 20, 4), redo: ReturnType<typeof undo>['action'][] = [], froms: number[] = [];
    const check = async () => {
      const cached = await cachedReplay(look, cache), reference = await fullReplay(look);
      expectSame(cached.checkpoint, reference.checkpoint); expect(cached.transfer).toEqual(reference.transfer); froms.push(cached.from);
    };
    for (let i = 0; i < 5; i++) { const step = undo(look); look = step.next; redo.push(step.action); await check(); }
    for (let i = 0; i < 3; i++) {
      const action = redo.pop()!, next = structuredClone(look);
      if ('samples' in action) next.strokes.push(action); else next.toolCleanEvents.push(action);
      look = next; await check();
    }
    // The fifth undo removes the clean: its boundary key changes, and the replay resumes earlier.
    expect(froms[0]).toBe(0); expect(froms.slice(1, 4)).toEqual([6, 5, 4]);
    expect(cache.size).toBeGreaterThan(0);
  });

  it('ignore les commutations postérieures à la frontière et refuse un passé modifié', async () => {
    const look = journal(), cache = new ReplayCheckpointCache(64 * 2 ** 20, 1); await cachedReplay(look, cache);
    const later = structuredClone(look); later.simulation.tick = 300; const toggled = setLookFlow(later, false);
    expect(cache.nearest(toggled).entry?.boundary).toBe(look.strokes.length);
    const rewritten = structuredClone(look); rewritten.simulation.flowEvents[1]!.tick = 70;
    expect(cache.nearest(rewritten).entry!.tick).toBeLessThan(70);
    const grown = structuredClone(look); grown.strokes.at(-1)!.samples.push({ ...grown.strokes.at(-1)!.samples.at(-1)!, tMs: 999 });
    expect(cache.nearest(grown).entry?.boundary).toBe(look.strokes.length - 1);
    // Le blush n'entre dans le journal qu'au troisième geste : les frontières antérieures restent exactes.
    const otherProduct = structuredClone(look); otherProduct.products[0]!.parameters.viscosity += .1;
    expect(cache.nearest(otherProduct).entry?.boundary).toBe(2);
    const firstProduct = structuredClone(look); firstProduct.products.find(product => product.id === 'gloss-clear')!.parameters.viscosity += .1;
    expect(cache.nearest(firstProduct).entry).toBeNull();
  });

  it('borne la mémoire en évinçant le moins récemment utilisé', async () => {
    const look = journal(), probe = new ReplayCheckpointCache(64 * 2 ** 20, 1); await cachedReplay(look, probe);
    const entry = (boundary: number) => probe.nearest({ ...look, strokes: look.strokes.slice(0, boundary) } as MakeupLook).entry!;
    const one = entry(1).bytes, cache = new ReplayCheckpointCache(one * 2 + 1, 1);
    for (const boundary of [1, 2]) { const e = entry(boundary); cache.store(look, e.key, boundary, e.checkpoint, e.transfer); }
    expect(cache.nearest({ ...look, strokes: look.strokes.slice(0, 1) } as MakeupLook).entry?.boundary).toBe(1);
    const third = entry(3); cache.store(look, third.key, 3, third.checkpoint, third.transfer);
    expect(cache.size).toBe(2); expect(cache.bytes).toBeLessThanOrEqual(cache.budgetBytes); expect(cache.evictions).toBe(1);
    expect(cache.nearest({ ...look, strokes: look.strokes.slice(0, 2) } as MakeupLook).entry?.boundary).toBe(1);
    const disabled = new ReplayCheckpointCache(0); expect(disabled.wants('k', 8, 8)).toBe(false);
  });

  it('ne relit que les frontières que le budget gardera, sans changer l’état final du cache', async () => {
    const look = journal(), probe = new ReplayCheckpointCache(64 * 2 ** 20, 1); await cachedReplay(look, probe);
    const one = probe.nearest(look).entry!.bytes;
    const run = async (budget: number, sized: boolean) => {
      const cache = new ReplayCheckpointCache(budget, 1), atlas = new PaintAtlas(size, mask), read: number[] = [];
      const target = sized ? Object.assign(atlas, { checkpointBytes: () => one }) : atlas;
      await replaySuffix(look, cache, cache.nearest(look), target, prefix => { read.push(prefix.strokes.length); return atlas.checkpoint(prefix); }, yieldWork);
      const kept = look.strokes.map((_, i) => cache.nearest({ ...look, strokes: look.strokes.slice(0, i + 1) } as MakeupLook).entry?.boundary);
      return { read, kept };
    };
    const n = look.strokes.length, wide = await run(one * 2 + 1, false), narrow = await run(one * 2 + 1, true);
    expect(wide.read.length).toBe(n); expect(narrow.read).toEqual([n - 1, n]); expect(narrow.kept).toEqual(wide.kept);
    const none = await run(one - 1, true); expect(none.read).toEqual([]); expect(none.kept.every(value => value === undefined)).toBe(true);
  });
});
