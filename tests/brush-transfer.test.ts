import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFiniteLook, createLook, finiteBrushLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas, strokeStamps } from '../packages/paint-engine/src/atlas';
import { brushCapacity, FiniteBrushPlan } from '../packages/paint-engine/src/brush-transfer';

const size = 128;
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const mask = buildMask(face, size);
const point = (u: number, tMs: number, v = 0.47) => ({ uv: { u, v }, pressure: 0.7, angleRad: 0, tMs });
function fixture() {
  const look = createFiniteLook(),
    product = look.products[0]!,
    layer = look.layers.find(l => l.region === 'leftCheek')!;
  const stroke: BrushStroke = {
    id: 'finite-test',
    layerId: layer.id,
    mode: 'deposit',
    applicator: 'soft-brush',
    radiusUV: 0.045,
    load: 0.65,
    seed: 41,
    samples: [point(0.69, 0), point(0.79, 300)],
    transfer: { model: 'finite-brush-v1', flow: 1 },
  };
  return { look, product, layer, stroke };
}

describe('Réserve et bilan du pinceau', () => {
  it('fige le comportement de finite-brush-v1 pour les futurs rejeux', () => {
    const { product, layer, stroke } = fixture();
    product.family = 'powder';
    product.parameters.adhesion = 0.65;
    product.parameters.grain = 0.35;
    stroke.samples = [point(0.69, 0), point(0.79, 400)];
    const atlas = new PaintAtlas(size, mask);
    atlas.applyStroke(stroke, product, layer);
    expect(brushCapacity(product)).toBe(0.004);
    expect(brushCapacity({ ...product, family: 'cream' })).toBe(0.0025);
    expect(brushCapacity({ ...product, family: 'gloss' })).toBe(0.003);
    expect(atlas.mass()).toBeCloseTo(0.001496142110952614, 10);
    expect(atlas.lastTransfer!.remaining).toBeCloseTo(0.2759644728265105, 12);
  });
  it('retrouve sur la peau exactement la réserve consommée, sans traverser le masque', () => {
    const { product, layer, stroke } = fixture();
    const atlas = new PaintAtlas(size, mask);
    atlas.applyStroke(stroke, product, layer);
    const report = atlas.lastTransfer!;
    expect(atlas.mass()).toBeCloseTo(report.transferred, 10);
    expect(atlas.mass() + report.remaining * report.capacity).toBeCloseTo(stroke.load * report.capacity, 10);
    atlas.field(layer.id).forEach((value, i) => {
      if (mask[i] !== 2) expect(value).toBe(0);
    });
  });
  it('s’épuise sur un long geste et ne crée plus de matière après épuisement', () => {
    const { product, layer, stroke } = fixture();
    stroke.samples = Array.from({ length: 160 }, (_, i) => point(i % 2 ? 0.78 : 0.69, i * 200));
    const atlas = new PaintAtlas(size, mask);
    atlas.applyStroke(stroke, product, layer);
    expect(atlas.lastTransfer!.remaining).toBe(0);
    expect(atlas.mass()).toBeCloseTo(brushCapacity(product) * stroke.load, 9);
    const before = atlas.field(layer.id).slice();
    atlas.applyStroke({ ...stroke, id: 'empty', load: 0 }, product, layer);
    expect(atlas.field(layer.id)).toEqual(before);
  });
  it('conserve une réserve intacte hors de la région autorisée', () => {
    const { product, layer, stroke } = fixture();
    stroke.samples = [point(0.05, 0, 0.95), point(0.1, 300, 0.95)];
    const atlas = new PaintAtlas(size, mask);
    atlas.applyStroke(stroke, product, layer);
    expect(atlas.mass()).toBe(0);
    expect(atlas.lastTransfer!.remaining).toBe(stroke.load);
  });
  it('dépose davantage avec un mouvement lent ou un débit plus élevé', () => {
    const { product, layer, stroke } = fixture();
    const mass = (duration: number, flow: number) => {
      const atlas = new PaintAtlas(size, mask);
      atlas.applyStroke(
        { ...stroke, transfer: { model: 'finite-brush-v1', flow }, samples: [point(0.69, 0), point(0.79, duration)] },
        product,
        layer,
      );
      return atlas.mass();
    };
    expect(mass(450, 1)).toBeGreaterThan(mass(100, 1) * 1.5);
    expect(mass(300, 1.5)).toBeGreaterThan(mass(300, 0.5) * 1.5);
  });
  it('rejoue le même geste indépendamment de la densité des événements et de son découpage', () => {
    const { product, layer, stroke } = fixture();
    const dense = { ...stroke, samples: Array.from({ length: 11 }, (_, i) => point(0.69 + i * 0.01, i * 30)) };
    const a = new PaintAtlas(size, mask),
      b = new PaintAtlas(size, mask);
    a.applyStroke(stroke, product, layer);
    b.applyStroke(dense, product, layer);
    expect(a.mass()).toBeCloseTo(b.mass(), 10);
    expect(a.lastTransfer!.remaining).toBeCloseTo(b.lastTransfer!.remaining, 12);
    const plan = new FiniteBrushPlan(size, mask, 2, dense, product);
    const initial = strokeStamps(dense.samples.slice(0, 4), dense.radiusUV);
    plan.append(initial);
    plan.append(strokeStamps(dense.samples, dense.radiusUV), initial.length);
    expect(plan.report.remaining).toBeCloseTo(a.lastTransfer!.remaining, 12);
    expect(plan.report.transferred).toBeCloseTo(a.lastTransfer!.transferred, 12);
  });
});

describe('Format v0.2 et compatibilité', () => {
  it('préserve un vrai look v0.1 et ses champs pendant l’ajout de nouvelles réserves', () => {
    const old = parseLook(readFileSync('output/playwright/avatar-painted.look.json', 'utf8'));
    expect(old.schemaVersion).toBe('0.1.0');
    const a = new PaintAtlas(size, mask);
    a.replay(old);
    const upgraded = finiteBrushLook(structuredClone(old));
    const b = new PaintAtlas(size, mask);
    b.replay(upgraded);
    expect(b.mass()).toBe(a.mass());
    for (const [id, field] of a.fields) expect(b.field(id)).toEqual(field);
    expect(upgraded.strokes).toEqual(old.strokes);
    expect(parseLook(JSON.stringify(old))).toEqual(old);
  });
  it('enregistre la réserve et les paramètres du transfert pour reprendre et rejouer', () => {
    const { look, product, layer, stroke } = fixture();
    look.strokes.push(stroke);
    const a = new PaintAtlas(size, mask);
    a.replay(look);
    look.brushReserves[product.id] = a.lastTransfer!.remaining;
    const imported = parseLook(JSON.stringify(look));
    expect(imported).toEqual(look);
    const b = new PaintAtlas(size, mask);
    b.replay(imported);
    expect(b.field(layer.id)).toEqual(a.field(layer.id));
  });
  it('refuse les réserves et transferts invalides avant de modifier une étude', () => {
    const { look, product, stroke } = fixture();
    expect(() => parseLook(JSON.stringify({ ...look, brushReserves: {} }))).toThrow('Réserves');
    expect(() =>
      parseLook(JSON.stringify({ ...look, brushReserves: { ...look.brushReserves, [product.id]: -1 } })),
    ).toThrow();
    for (const transfer of [
      { model: 'unknown', flow: 1 },
      { model: 'finite-brush-v1', flow: 50 },
    ]) {
      expect(() => parseLook(JSON.stringify({ ...look, strokes: [{ ...stroke, transfer }] }))).toThrow();
    }
    expect(() => parseLook(JSON.stringify({ ...look, strokes: [{ ...stroke, mode: 'erase' }] }))).toThrow('réserve');
    expect(() => parseLook(JSON.stringify({ ...createLook(), strokes: [stroke] }))).toThrow();
  });
});
