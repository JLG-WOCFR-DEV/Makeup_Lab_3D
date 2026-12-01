import { readFileSync } from 'node:fs';
import {
  checkpointRanges,
  denseFrom,
  sparseAfter,
  sparseFrom,
  validateRanges,
} from '../packages/paint-engine/src/sparse-checkpoint';
import { describe, expect, it } from 'vitest';
import {
  createPickupLook,
  setLookFlow,
  type BrushStroke,
  type MakeupLook,
  type PickupLook,
} from '../packages/domain/src';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import {
  ReplayCheckpointCache,
  boundaryKeys,
  prefixLook,
  replaySuffix,
} from '../packages/paint-engine/src/replay-cache';
const size = 128,
  mask = buildMask(
    parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
    size,
  );
const yieldWork = async () => {};
const sameBits = (a: Float32Array, b: Float32Array) =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
function expectSame(a: PaintCheckpoint, b: PaintCheckpoint) {
  expect(a.tick).toBe(b.tick);
  expect(a.strokeCount).toBe(b.strokeCount);
  expect(sameBits(a.scalar, b.scalar)).toBe(true);
  expect(sameBits(a.material, b.material)).toBe(true);
  expect(sameBits(a.brush!.values, b.brush!.values)).toBe(true);
}

/** Deposits, erase, smudges with retained material, cleans and flow switches at recorded ticks. */
function journal(): PickupLook {
  let look: PickupLook = createPickupLook();
  const stroke = (
    id: string,
    layerId: string,
    mode: BrushStroke['mode'],
    tick: number,
    u: number,
    v: number,
  ): BrushStroke => ({
    id,
    layerId,
    mode,
    radiusUV: mode === 'smudge' ? 0.025 : 0.02,
    load: 0.65,
    seed: 41,
    applicator: 'precision-tip',
    material: { model: 'surface-film-v1' },
    ...(mode === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } } : {}),
    ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
    samples: [0, 1, 2].map(i => ({
      uv: { u: u + i * 0.012, v },
      pressure: 0.7,
      angleRad: 0,
      tMs: i * 40,
      simulationTick: tick + i * 2,
    })),
  });
  const add = (value: BrushStroke) => {
    look.strokes.push(value);
    look.simulation.tick = value.samples.at(-1)!.simulationTick!;
  };
  add(stroke('gloss-a', 'gloss-clear-lowerLip', 'deposit', 0, 0.47, 0.28));
  add(stroke('lip-a', 'lipstick-carmin-upperLip', 'deposit', 12, 0.46, 0.335));
  add(stroke('blush-a', 'blush-rose-leftCheek', 'deposit', 30, 0.7, 0.48));
  add(stroke('gloss-smudge', 'gloss-clear-lowerLip', 'smudge', 45, 0.48, 0.28));
  look.toolCleanEvents.push({ id: 'clean-gloss', productId: 'gloss-clear', afterStrokeId: 'gloss-smudge', tick: 60 });
  look.simulation.tick = 60;
  look = setLookFlow(look, false);
  add(stroke('lip-erase', 'lipstick-carmin-upperLip', 'erase', 75, 0.47, 0.335));
  add(stroke('blush-b', 'blush-rose-rightCheek', 'deposit', 90, 0.28, 0.48));
  look.simulation.tick = 120;
  look = setLookFlow(look, true);
  add(stroke('blush-smudge', 'blush-rose-rightCheek', 'smudge', 130, 0.29, 0.48));
  add(stroke('gloss-b', 'gloss-clear-lowerLip', 'deposit', 150, 0.5, 0.28));
  look.simulation.tick = 240;
  return look;
}
async function fullReplay(look: MakeupLook) {
  const atlas = new PaintAtlas(size, mask);
  atlas.configureSimulation(look);
  await replayFilmTimelineAsync(look, atlas, yieldWork);
  return { checkpoint: atlas.checkpoint(look), transfer: atlas.lastTransfer };
}
/** What the studio does on undo/redo: restore the furthest exact boundary, replay the suffix. */
async function cachedReplay(look: MakeupLook, cache: ReplayCheckpointCache) {
  const start = cache.nearest(look),
    atlas = new PaintAtlas(size, mask);
  if (start.entry) atlas.restoreCheckpoint(start.prefix!, start.entry.checkpoint);
  const result = await replaySuffix(look, cache, start, atlas, prefix => atlas.checkpoint(prefix), yieldWork);
  return {
    checkpoint: atlas.checkpoint(look),
    transfer: atlas.lastTransfer,
    from: start.entry?.boundary ?? 0,
    ...result,
  };
}
const undo = (look: PickupLook) => {
  const next = structuredClone(look),
    clean = next.toolCleanEvents.at(-1);
  if (clean && clean.afterStrokeId === (next.strokes.at(-1)?.id ?? null)) {
    next.toolCleanEvents.pop();
    return { next, action: clean };
  }
  return { next, action: next.strokes.pop()! };
};

describe('replay-cache-v1 : checkpoints exacts pour annuler et rétablir', () => {
  it('reprend à chaque frontière avec les bits du rejeu complet', async () => {
    const look = journal(),
      cache = new ReplayCheckpointCache(64 * 2 ** 20, 1);
    const reference = await fullReplay(look),
      seeded = await cachedReplay(look, cache);
    expect(reference.checkpoint.material.some(value => value > 0)).toBe(true);
    expect(reference.checkpoint.brush!.values.some(value => value > 0)).toBe(true);
    expect(seeded.captured).toBe(look.strokes.length);
    expectSame(seeded.checkpoint, reference.checkpoint);
    const keys = boundaryKeys(look);
    for (let boundary = 1; boundary <= look.strokes.length; boundary++) {
      // Keep only one entry so that the replay resumes at this boundary.
      const single = new ReplayCheckpointCache(64 * 2 ** 20, 1),
        entry = cache.nearest({ ...look, strokes: look.strokes.slice(0, boundary) } as MakeupLook).entry!;
      expect(entry.key).toBe(keys[boundary]);
      single.store(look, entry.key, boundary, entry.checkpoint, entry.transfer);
      const resumed = await cachedReplay(look, single);
      expect(resumed.from).toBe(boundary);
      expectSame(resumed.checkpoint, reference.checkpoint);
      expect(resumed.transfer).toEqual(reference.transfer);
      // The boundary state is the replay of its prefix look.
      expectSame(entry.checkpoint, (await fullReplay(prefixLook(look, boundary, entry.tick))).checkpoint);
    }
  });

  it('enchaîne annulations, rétablissements et nettoyages comme le rejeu complet', async () => {
    let look = journal();
    const cache = new ReplayCheckpointCache(64 * 2 ** 20, 4),
      redo: ReturnType<typeof undo>['action'][] = [],
      froms: number[] = [];
    const check = async () => {
      const cached = await cachedReplay(look, cache),
        reference = await fullReplay(look);
      expectSame(cached.checkpoint, reference.checkpoint);
      expect(cached.transfer).toEqual(reference.transfer);
      froms.push(cached.from);
    };
    for (let i = 0; i < 5; i++) {
      const step = undo(look);
      look = step.next;
      redo.push(step.action);
      await check();
    }
    for (let i = 0; i < 3; i++) {
      const action = redo.pop()!,
        next = structuredClone(look);
      if ('samples' in action) next.strokes.push(action);
      else next.toolCleanEvents.push(action);
      look = next;
      await check();
    }
    // The fifth undo removes the clean: its boundary key changes, and the replay resumes earlier.
    expect(froms[0]).toBe(0);
    expect(froms.slice(1, 4)).toEqual([6, 5, 4]);
    expect(cache.size).toBeGreaterThan(0);
  });

  it('ignore les commutations postérieures à la frontière et refuse un passé modifié', async () => {
    const look = journal(),
      cache = new ReplayCheckpointCache(64 * 2 ** 20, 1);
    await cachedReplay(look, cache);
    const later = structuredClone(look);
    later.simulation.tick = 300;
    const toggled = setLookFlow(later, false);
    expect(cache.nearest(toggled).entry?.boundary).toBe(look.strokes.length);
    const rewritten = structuredClone(look);
    rewritten.simulation.flowEvents[1]!.tick = 70;
    expect(cache.nearest(rewritten).entry!.tick).toBeLessThan(70);
    const grown = structuredClone(look);
    grown.strokes.at(-1)!.samples.push({ ...grown.strokes.at(-1)!.samples.at(-1)!, tMs: 999 });
    expect(cache.nearest(grown).entry?.boundary).toBe(look.strokes.length - 1);
    // Le blush n'entre dans le journal qu'au troisième geste : les frontières antérieures restent exactes.
    const otherProduct = structuredClone(look);
    otherProduct.products[0]!.parameters.viscosity += 0.1;
    expect(cache.nearest(otherProduct).entry?.boundary).toBe(2);
    const firstProduct = structuredClone(look);
    firstProduct.products.find(product => product.id === 'gloss-clear')!.parameters.viscosity += 0.1;
    expect(cache.nearest(firstProduct).entry).toBeNull();
  });

  it('borne la mémoire en évinçant le moins récemment utilisé, chaque bloc partagé compté une fois', async () => {
    const look = journal(),
      probe = new ReplayCheckpointCache(64 * 2 ** 20, 1);
    await cachedReplay(look, probe);
    const entry = (boundary: number) =>
      probe.nearest({ ...look, strokes: look.strokes.slice(0, boundary) } as MakeupLook).entry!;
    const all = look.strokes.map((_, i) => entry(i + 1)),
      full = all.reduce((sum, e) => sum + e.bytes, 0);
    expect(probe.bytes).toBeGreaterThan(0);
    expect(probe.bytes).toBeLessThanOrEqual(full);
    // Sans partage (checkpoints denses stockés séparément), deux entrées tiennent et la plus ancienne non relue part.
    const budget = Math.max(...all.slice(0, 3).map(e => e.bytes)) * 2 + 1,
      cache = new ReplayCheckpointCache(budget, 1);
    for (const boundary of [1, 2]) {
      const e = entry(boundary);
      cache.store(look, e.key, boundary, e.checkpoint, e.transfer);
    }
    expect(cache.nearest({ ...look, strokes: look.strokes.slice(0, 1) } as MakeupLook).entry?.boundary).toBe(1);
    const tight = new ReplayCheckpointCache(all[0]!.bytes + all[2]!.bytes + 1, 1);
    for (const boundary of [1, 2]) {
      const e = entry(boundary);
      tight.store(look, e.key, boundary, e.checkpoint, e.transfer);
    }
    tight.nearest({ ...look, strokes: look.strokes.slice(0, 1) } as MakeupLook);
    const third = entry(3);
    tight.store(look, third.key, 3, third.checkpoint, third.transfer);
    expect(tight.bytes).toBeLessThanOrEqual(tight.budgetBytes);
    expect(tight.evictions).toBeGreaterThan(0);
    expect(tight.nearest({ ...look, strokes: look.strokes.slice(0, 2) } as MakeupLook).entry?.boundary).toBe(1);
    tight.clear();
    expect([tight.bytes, tight.size]).toEqual([0, 0]);
    const disabled = new ReplayCheckpointCache(0);
    expect(disabled.wants('k', 8, 8)).toBe(false);
  });

  it('stocke creux et relit par plages sans perdre un bit', () => {
    const layout = {
      size: 128,
      count: 5000 + 300,
      tiles: [
        { id: 'a', regionCode: 1, x: 0, y: 0, width: 100, height: 50, offset: 0 },
        { id: 'b', regionCode: 2, x: 0, y: 0, width: 30, height: 10, offset: 5000 },
      ],
    };
    const meta = { format: 'paint-f32-v1' as const, layout, tick: 0, strokeCount: 1 };
    const dense = { ...meta, scalar: new Float32Array(layout.count), material: new Float32Array(layout.count * 4) };
    dense.scalar[2047] = 0.25;
    dense.scalar[2048] = 1e-40;
    dense.scalar[10] = -0;
    dense.material[5299 * 4 + 2] = 0.5;
    dense.material[5299 * 4 + 3] = 0.75;
    const first = sparseFrom(dense),
      back = denseFrom(first);
    expect(sameBits(back.scalar, dense.scalar) && sameBits(back.material, dense.material)).toBe(true);
    // Une plage à cheval sur deux blocs du premier calque : le second calque reste partagé, l'ancien état intact.
    const next = { ...dense, scalar: dense.scalar.slice(), material: dense.material.slice() };
    for (let i = 2000; i < 2100; i++) {
      next.scalar[i] = i;
      next.material[i * 4] = 0.1;
    }
    const second = sparseAfter(first, { ...meta, strokeCount: 2 }, [
      {
        tile: layout.tiles[0]!,
        from: 2000,
        scalar: next.scalar.slice(2000, 2100),
        material: next.material.slice(8000, 8400),
      },
    ]);
    expect(sameBits(denseFrom(second).scalar, next.scalar) && sameBits(denseFrom(second).material, next.material)).toBe(
      true,
    );
    expect(sameBits(denseFrom(first).scalar, dense.scalar)).toBe(true);
    expect(second.tiles.get('b')!.blocks[0]).toBe(first.tiles.get('b')!.blocks[0]);
    expect(first.tiles.get('a')!.blocks[2]).toBeNull();
    const erased = sparseAfter(second, meta, checkpointRanges(dense));
    expect(sameBits(denseFrom(erased).scalar, dense.scalar)).toBe(true);
    for (const bad of [NaN, -1, 2e6])
      expect(() =>
        validateRanges([
          { tile: layout.tiles[1]!, from: 0, scalar: new Float32Array([bad]), material: new Float32Array(4) },
        ]),
      ).toThrow();
    expect(() =>
      validateRanges([
        { tile: layout.tiles[1]!, from: 0, scalar: new Float32Array(1), material: new Float32Array([0, 0, 1, 0]) },
      ]),
    ).toThrow('Bilan');
  });
});
