import { describe, expect, it } from 'vitest';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { filmProfile } from '../packages/paint-engine/src/film';
import {
  catalogEntry,
  skinApplicationProduct,
  createPickupLook,
  type BrushStroke,
  type MakeupLayer,
} from '../packages/domain/src';
const product = skinApplicationProduct(catalogEntry('fond-teint-dore')!.product);
const archived = createPickupLook([product]);
const size = 128;
const layers: MakeupLayer[] = ['rightCheek', 'faceSkin'].map((region, i) => ({
  id: `surface-${i}`,
  productId: product.id,
  region,
  visible: true,
  opacity: 1,
  order: 0,
  label: region,
})) as MakeupLayer[];
const mask = Uint8Array.from({ length: size * size }, (_, i) => (i % size < size / 2 ? 1 : 7));
const stroke = (v2 = true): BrushStroke =>
  ({
    id: 'pass',
    layerId: layers[0]!.id,
    mode: 'deposit',
    applicator: 'soft-brush',
    radiusUV: 0.07,
    load: 0.7,
    seed: 42,
    transfer: { model: v2 ? 'finite-brush-v2' : 'finite-brush-v1', flow: 0.8 },
    material: { model: 'surface-film-v1' },
    contact: { model: v2 ? 'brush-contact-v2' : 'brush-contact-v1', brush: 'kabuki', target: 'all' },
    surface: { model: 'continuous-skin-v1', layerIds: layers.map(l => l.id) },
    samples: [
      { uv: { u: 0.5, v: 0.4 }, pressure: 0.65, angleRad: 0, tMs: 0, simulationTick: 0 },
      { uv: { u: 0.5, v: 0.6 }, pressure: 0.65, angleRad: 0, tMs: 800, simulationTick: 0 },
    ],
  }) as BrushStroke;
const alpha = (atlas: PaintAtlas, id: string, index: number) => {
  const f = atlas.materialFields.get(id);
  if (!f) return 0;
  const p = filmProfile(product),
    a = index * 4;
  return 1 - Math.exp(-p.absorption * f[a]!);
};
function paint(v2 = true) {
  const atlas = new PaintAtlas(size, mask);
  atlas.configureSimulation({
    ...archived,
    layers,
    products: [product],
    strokes: [],
    simulation: { model: 'surface-flow-v1', tick: 0, flowEvents: [] },
  });
  const s = stroke(v2);
  if (!v2) delete s.surface;
  // The unlimited Studio reloads at 70%; a broad sweep is recorded as short refilled strokes.
  for (let i = 0; i < 25; i++) {
    const start = 0.4 + i * 0.008;
    atlas.applyStroke(
      {
        ...s,
        id: `refill-${i}`,
        samples: s.samples.map((p, j) => ({ ...p, uv: { u: 0.5, v: start + j * 0.008 }, tMs: j * 32 })),
      },
      product,
      layers[0]!,
    );
  }
  return { atlas, s };
}
describe('Couvrance progressive et surface continue', () => {
  it('garde le premier passage translucide et construit la couvrance par passages', () => {
    const { atlas, s } = paint();
    const index = 64 * size + 63,
      first = alpha(atlas, layers[0]!.id, index);
    expect(alpha(paint(false).atlas, layers[0]!.id, index)).toBeGreaterThan(0.55);
    expect(first).toBeGreaterThan(0.05);
    expect(first).toBeLessThan(0.35);
    const coverage = [first];
    for (let pass = 2; pass <= 5; pass++) {
      for (let i = 0; i < 25; i++)
        atlas.applyStroke(
          {
            ...s,
            id: `pass-${pass}-${i}`,
            samples: s.samples.map((p, j) => ({ ...p, uv: { u: 0.5, v: 0.4 + (i + j) * 0.008 }, tMs: j * 32 })),
          },
          product,
          layers[0]!,
        );
      coverage.push(alpha(atlas, layers[0]!.id, index));
    }
    expect(coverage[1]!).toBeGreaterThan(first * 1.4);
    expect(coverage[2]!).toBeGreaterThan(coverage[0]!);
    expect(coverage[4]!).toBeGreaterThan(coverage[2]!);
    // Same deposited mass per pass; the optical response, not an arbitrary cap, sets the progression.
    for (let i = 1; i < 5; i++) expect(coverage[i]).toBeCloseTo(1 - (1 - first) ** (i + 1), 6);
    console.log('Couverture pigmentaire 1/3/5 passages', {
      historicalFirst: alpha(paint(false).atlas, layers[0]!.id, index),
      first,
      third: coverage[2],
      fifth: coverage[4],
    });
  });
  it('réduit la marche optique au bord extérieur de l’empreinte', () => {
    const fresh = paint().atlas,
      old = paint(false).atlas,
      center = 64 * size + 63,
      edge = 64 * size + 56;
    const relative = (a: PaintAtlas) => alpha(a, layers[0]!.id, edge) / alpha(a, layers[0]!.id, center);
    expect(relative(fresh)).toBeLessThan(relative(old) * 0.5);
  });
  it('ne coupe plus une empreinte au code de région situé sous son centre', () => {
    const { atlas } = paint();
    const left = alpha(atlas, layers[0]!.id, 64 * size + 63),
      right = alpha(atlas, layers[1]!.id, 64 * size + 64);
    expect(right).toBeGreaterThan(0.05);
    expect(Math.abs(left - right)).toBeLessThan(0.005);
  });
});

import { createStudyLook, continuousSkinLook, studyCapacity, compatibleSurfaceRegions } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { touchedSurfaceRegions } from '../packages/paint-engine/src/surface-contact';
import { sameBits } from './same-bits';
const mass = (atlas: PaintAtlas) =>
  atlas.materialTotals().released +
  atlas.mass() +
  [...atlas.brushFields.values()].reduce((sum, f) => sum + f.reduce((a, b) => a + b, 0), 0);

describe('Bilan et contrats de surface continue', () => {
  it('intègre une réserve unique sur les deux demi-empreintes', () => {
    const atlas = new PaintAtlas(size, mask);
    atlas.configureSimulation({ ...archived, layers });
    const s = stroke();
    atlas.applyStroke(s, product, layers[0]!);
    expect(mass(atlas)).toBeCloseTo(atlas.lastTransfer!.transferred, 9);
  });
  it('estompe une marque unilatérale au-delà de la frontière sans perdre de matière', () => {
    const atlas = new PaintAtlas(size, mask);
    atlas.configureSimulation({ ...archived, layers });
    const s = stroke();
    atlas.applyStroke({ ...s, surface: undefined }, product, layers[0]!);
    const before = mass(atlas),
      rightBefore = atlas.materialFields.get(layers[1]!.id);
    expect(rightBefore).toBeUndefined();
    for (let i = 0; i < 4; i++)
      atlas.applyStroke(
        { ...s, id: `blend-${i}`, transfer: undefined, mode: 'smudge', pickup: { model: 'brush-pickup-v1' } },
        product,
        layers[0]!,
      );
    expect(atlas.materialFields.get(layers[1]!.id)!.some(v => v > 0)).toBe(true);
    expect(atlas.tool(product.id).some(v => v > 0)).toBe(true);
    expect(mass(atlas)).toBeCloseTo(before, 9);
    atlas.cleanTool(product.id);
    expect(mass(atlas)).toBeCloseTo(before, 9);
  });
  it('une continuation immobile ne rajoute ni dab ni prélèvement', () => {
    const { atlas, s } = paint();
    const before = layers.map(l => atlas.materialFields.get(l.id)!.slice());
    const continuation: BrushStroke = {
      ...s,
      samples: [s.samples[0]!],
      surface: { ...s.surface!, continuation: true },
    };
    atlas.applyStroke(continuation, product, layers[0]!);
    expect(atlas.lastTransfer!.transferred).toBe(0);
    atlas.applyStroke(
      { ...continuation, mode: 'smudge', transfer: undefined, pickup: { model: 'brush-pickup-v1' } },
      product,
      layers[0]!,
    );
    expect(layers.every((l, i) => sameBits(before[i]!, atlas.materialFields.get(l.id)!))).toBe(true);
    expect(atlas.tool(product.id).every(v => v === 0)).toBe(true);
  });
  it('réserve une région mince traversée entre deux événements éloignés', () => {
    const narrow = Uint8Array.from({ length: size * size }, (_, i) => (i % size === 64 ? 5 : 7));
    const allowed = ['faceSkin', 'rightEyelid'] as const;
    expect(touchedSurfaceRegions(size, narrow, { uv: { u: 0.8, v: 0.5 } }, 0.01, allowed)).toEqual(['faceSkin']);
    expect(touchedSurfaceRegions(size, narrow, { uv: { u: 0.8, v: 0.5 } }, 0.01, allowed, { u: 0.2, v: 0.5 })).toEqual([
      ...allowed,
    ]);
  });
  it('sépare lèvres et peau et conserve les plafonds étendus', () => {
    const look = continuousSkinLook(createStudyLook([product]));
    expect(studyCapacity(look)).toEqual({ layers: 64, cells: 4_000_000 });
    expect(compatibleSurfaceRegions(product, 'rightCheek')).not.toContain('upperLip');
    expect(
      compatibleSurfaceRegions(skinApplicationProduct(catalogEntry('lipstick-carmin')!.product), 'upperLip'),
    ).toEqual(['upperLip', 'lowerLip']);
  });
  it('valide uniquement v0.16 et invalide les références et clés de rejeu concernées', () => {
    const look = continuousSkinLook(createStudyLook([product]));
    look.layers = layers;
    look.strokes = [stroke()];
    expect(parseLook(JSON.stringify(look)).strokes).toEqual(look.strokes);
    expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.15.0' }))).toThrow();
    const invalid = structuredClone(look);
    (invalid.strokes[0] as BrushStroke).surface!.layerIds.push('missing');
    expect(() => parseLook(JSON.stringify(invalid))).toThrow();
    const changed = structuredClone(look);
    changed.layers[1]!.region = 'leftCheek';
    expect(boundaryKeys(changed).at(-1)).not.toBe(boundaryKeys(look).at(-1));
    const old = createStudyLook([product]);
    const promoted = continuousSkinLook(old);
    expect(boundaryKeys(promoted)).toEqual(boundaryKeys(old));
    expect(promoted.strokes).toEqual(old.strokes);
    expect(promoted.atlas).toEqual(old.atlas);
  });
});
