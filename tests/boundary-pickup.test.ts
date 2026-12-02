import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  catalogEntry,
  skinApplicationProduct,
  createStudyLook,
  continuousSkinLook,
  boundaryFinishLook,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 256,
  mask = buildMask(face, size, 'p1-regions-v5'),
  grids = (region: Parameters<typeof regionGrid>[2], r: number) => regionGrid(face, 'p1-regions-v5', region, r);
const product = skinApplicationProduct(catalogEntry('fond-teint-dore')!.product),
  look = continuousSkinLook(createStudyLook([product]));
look.layers = look.layers.filter(l => l.region === 'faceSkin');
if ('simulation' in look)
  look.simulation = { model: 'surface-flow-v1', tick: 3600, flowEvents: [{ tick: 0, enabled: false }] };
const sample = (u: number, v: number, tMs: number, tick = 0) => ({
  uv: { u, v },
  pressure: 0.8,
  angleRad: 0,
  tMs,
  simulationTick: tick,
});
const deposit: BrushStroke = {
  id: 'old-foundation',
  layerId: look.layers[0]!.id,
  mode: 'deposit',
  applicator: 'soft-brush',
  radiusUV: 0.09,
  load: 1,
  seed: 42,
  material: { model: 'surface-film-v1' },
  transfer: { model: 'finite-brush-v2', flow: 2 },
  contact: { model: 'brush-contact-v2', brush: 'kabuki', target: 'all' },
  surface: { model: 'continuous-skin-v1', layerIds: [look.layers[0]!.id] },
  samples: [sample(0.35, 0.86, 0), sample(0.65, 0.86, 1500)],
};
look.strokes = Array.from({ length: 4 }, (_, i) => ({ ...deposit, id: `old-${i}` }));
const baseline = new PaintAtlas(size, mask, grids);
baseline.replay(look);
const checkpoint = baseline.checkpoint(look);
const balance = (a: PaintAtlas) =>
  a.mass() +
  a.materialTotals().released +
  [...a.brushFields.values()].reduce((s, f) => s + f.reduce((n, v) => n + v, 0), 0);
function run(model: 'brush-pickup-v1' | 'brush-pickup-v2') {
  const next = model === 'brush-pickup-v2' ? boundaryFinishLook(look) : structuredClone(look),
    a = new PaintAtlas(size, mask, grids);
  a.restoreCheckpoint(next, checkpoint);
  const before = a.materialTotals().pigment,
    initial = balance(a),
    values: number[] = [];
  for (let i = 0; i < 3; i++) {
    const s: BrushStroke = {
      ...deposit,
      id: `blend-${i}`,
      mode: 'smudge',
      transfer: undefined,
      pickup: { model },
      contact: { model: 'brush-contact-v2', brush: 'blending', target: 'all' },
      samples: [sample(0.35, 0.87, 0, 3600), sample(0.65, 0.87, 1500, 3600)],
      surface: {
        ...deposit.surface!,
        ...(model === 'brush-pickup-v2' ? { boundary: 'skin-boundary-v1' as const } : {}),
      },
    };
    next.strokes.push(s);
    a.applyStroke(s, product, next.layers[0]!);
    values.push(1 - a.materialTotals().pigment / before);
  }
  return { a, next, initial, values };
}
it('déplace vraiment un ancien film sec en un à trois passages, sans perdre pigment/liant/véhicule', () => {
  const old = run('brush-pickup-v1'),
    fresh = run('brush-pickup-v2');
  console.log('Film sec: part pigment déplacée vers outil', { old: old.values, modern: fresh.values });
  expect(fresh.values[0]!).toBeGreaterThan(old.values[0]! * 3);
  expect(fresh.values[2]!).toBeGreaterThan(fresh.values[0]!);
  expect(balance(fresh.a)).toBeCloseTo(fresh.initial, 8);
  parseLook(JSON.stringify(fresh.next));
  const restored = new PaintAtlas(size, mask, grids);
  restored.replay(fresh.next);
  const actual = fresh.a.checkpoint(fresh.next),
    replayed = restored.checkpoint(fresh.next);
  expect(sameBits(actual.material, replayed.material)).toBe(true);
  expect(sameBits(actual.brush!.values, replayed.brush!.values)).toBe(true);
  expect(fresh.next.strokes.slice(0, look.strokes.length)).toEqual(look.strokes);
});
