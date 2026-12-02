import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFilmLook, createFiniteLook, filmLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { filmProfile, FILM_HZ } from '../packages/paint-engine/src/film';
const size = 128;
const mask = buildMask(
  parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
  size,
);
function fixture(family: 'cream' | 'gloss' | 'powder' = 'cream') {
  const look = createFilmLook(),
    product = look.products.find(p => p.family === family)!,
    layer = look.layers.find(l => l.productId === product.id)!;
  const u = family === 'powder' ? (layer.region === 'leftCheek' ? 0.73 : 0.27) : 0.5,
    v = family === 'powder' ? 0.47 : layer.region === 'upperLip' ? 0.335 : 0.28;
  const stroke: BrushStroke = {
    id: 'material-fixture',
    layerId: layer.id,
    mode: 'deposit',
    load: 0.65,
    radiusUV: 0.025,
    seed: 41,
    applicator: 'precision-tip',
    transfer: { model: 'finite-brush-v1', flow: 1 },
    material: { model: 'surface-film-v1' },
    samples: [
      { uv: { u: u - 0.02, v }, pressure: 0.7, angleRad: 0, tMs: 0, simulationTick: 0 },
      { uv: { u: u + 0.02, v }, pressure: 0.7, angleRad: 0, tMs: 200, simulationTick: 6 },
    ],
  };
  look.strokes.push(stroke);
  look.simulation.tick = 6;
  return { look, product, layer, stroke };
}
const all = (t: ReturnType<PaintAtlas['materialTotals']>) => t.pigment + t.binder + t.vehicle + t.released;
describe('Pigment, liant, véhicule et temps', () => {
  it('fige les fractions et taux du modèle surface-film-v1', () => {
    const { product } = fixture(),
      p = filmProfile(product);
    expect(p.pigment).toBeCloseTo(0.4275, 12);
    expect(p.binder).toBeCloseTo(0.3775, 12);
    expect(p.vehicle).toBe(0.195);
    expect(p.dryingRate).toBe(0.035);
    expect(p.absorption).toBe(5.4);
    expect(p.dryRoughness).toBe(0.18);
    expect(p.smudgeMobility).toBeCloseTo(0.234, 12);
  });
  it('sépare les trois composants et conserve la dose consommée', () => {
    for (const family of ['powder', 'cream', 'gloss'] as const) {
      const { look, product } = fixture(family),
        atlas = new PaintAtlas(size, mask);
      atlas.replay(look);
      const totals = atlas.materialTotals(),
        profile = filmProfile(product),
        dose = atlas.lastTransfer!.transferred;
      expect(dose).toBeGreaterThan(0);
      expect(all(totals)).toBeCloseTo(dose, 10);
      expect(totals.pigment).toBeCloseTo(dose * profile.pigment, 10);
      expect(totals.binder).toBeCloseTo(dose * profile.binder, 10);
      if (family === 'gloss') expect(totals.pigment).toBe(0);
      expect(atlas.fields.size).toBe(0);
    }
  });
  it('fait sécher le véhicule sans enlever pigment ni liant', () => {
    const { look } = fixture(),
      atlas = new PaintAtlas(size, mask);
    atlas.replay(look);
    const before = atlas.materialTotals();
    atlas.advanceToTick(look.simulation.tick + 30 * FILM_HZ);
    const after = atlas.materialTotals();
    expect(after.pigment).toBe(before.pigment);
    expect(after.binder).toBe(before.binder);
    expect(after.vehicle).toBeLessThan(before.vehicle * 0.4);
    expect(after.released).toBeGreaterThan(before.released);
    expect(all(after)).toBeCloseTo(all(before), 10);
  });
  it('conserve le pigment et le bilan pendant une estompe puis une gomme', () => {
    const { look, product, layer, stroke } = fixture(),
      atlas = new PaintAtlas(size, mask);
    atlas.replay(look);
    const before = atlas.materialTotals();
    const edit = { ...stroke, transfer: undefined, mode: 'smudge' as const };
    atlas.applyStroke(edit, product, layer);
    const blended = atlas.materialTotals();
    expect(blended.pigment).toBeCloseTo(before.pigment, 10);
    expect(all(blended)).toBeCloseTo(all(before), 10);
    atlas.applyStroke({ ...edit, mode: 'erase' }, product, layer);
    const erased = atlas.materialTotals();
    expect(erased.pigment).toBeLessThan(blended.pigment);
    expect(erased.released).toBeGreaterThan(blended.released);
    expect(all(erased)).toBeCloseTo(all(before), 10);
  });
  it('étale davantage une crème fraîche que la même crème sèche', () => {
    const { look, product, layer, stroke } = fixture(),
      wet = new PaintAtlas(size, mask),
      dry = new PaintAtlas(size, mask);
    wet.replay(look);
    dry.replay(look);
    dry.advanceToTick(1800);
    const a = wet.materialFields.get(layer.id)!.slice(),
      b = dry.materialFields.get(layer.id)!.slice();
    const edit = { ...stroke, transfer: undefined, mode: 'smudge' as const };
    wet.applyStroke(edit, product, layer);
    dry.applyStroke(edit, product, layer);
    const delta = (atlas: PaintAtlas, before: Float32Array) =>
      atlas.materialFields.get(layer.id)!.reduce((sum, v, i) => sum + (i % 4 === 0 ? Math.abs(v - before[i]!) : 0), 0);
    expect(delta(wet, a)).toBeGreaterThan(delta(dry, b) * 1.5);
  });
  it('refuse une horloge négative, fractionnaire ou qui recule', () => {
    const atlas = new PaintAtlas(size, mask);
    expect(() => atlas.advanceToTick(-1)).toThrow();
    expect(() => atlas.advanceToTick(0.5)).toThrow();
    atlas.advanceToTick(10);
    expect(() => atlas.advanceToTick(9)).toThrow();
    expect(() => atlas.advanceToTick(108001)).toThrow();
  });
  it('reproduit la chronologie d’arrivée et l’état sec enregistré', () => {
    const { look, product, layer, stroke } = fixture(),
      live = new PaintAtlas(size, mask);
    const first = { ...stroke, samples: stroke.samples.slice(0, 1) };
    const count = live.applyStroke(first, product, layer);
    live.advanceToTick(6);
    live.applyStroke(stroke, product, layer, count);
    live.advanceToTick(900);
    look.simulation.tick = 900;
    const replay = new PaintAtlas(size, mask);
    replay.replay(parseLook(JSON.stringify(look)));
    expect(replay.materialFields.get(layer.id)).toEqual(live.materialFields.get(layer.id));
  });
  it('borne la différence entre évolution par ticks et intégration analytique', () => {
    const { look } = fixture(),
      a = new PaintAtlas(size, mask),
      b = new PaintAtlas(size, mask);
    a.replay(look);
    b.replay(look);
    a.advanceToTick(906);
    for (let tick = 7; tick <= 906; tick++) b.advanceToTick(tick);
    expect(b.materialTotals().vehicle).toBeCloseTo(a.materialTotals().vehicle, 8);
    expect(all(b.materialTotals())).toBeCloseTo(all(a.materialTotals()), 8);
  });
  it('conserve le bilan après dix minutes à 30 ticks par seconde', () => {
    const { look } = fixture(),
      atlas = new PaintAtlas(size, mask);
    atlas.replay(look);
    const before = atlas.materialTotals();
    for (let tick = 7; tick <= 18006; tick++) atlas.advanceToTick(tick);
    const after = atlas.materialTotals();
    expect(after.pigment).toBe(before.pigment);
    expect(after.binder).toBe(before.binder);
    expect(all(after)).toBeCloseTo(all(before), 10);
    expect(after.vehicle).toBeLessThan(before.vehicle * 1e-8);
  });
  it('garde la couleur pigmentaire en séchant et fait évoluer la rugosité', () => {
    const { look } = fixture(),
      a = new PaintAtlas(size, mask);
    a.replay(look);
    const wet = a.compose(look),
      color = wet.color.slice(),
      surface = wet.surface.slice();
    a.advanceToTick(1800);
    const dry = a.compose(look);
    expect(dry.color).toEqual(color);
    expect(dry.surface.some((v, i) => i % 4 === 1 && v > surface[i]!)).toBe(true);
  });
  it('préserve les anciens champs et rejette les temps incohérents', () => {
    const old = createFiniteLook(),
      a = new PaintAtlas(size, mask),
      b = new PaintAtlas(size, mask);
    a.replay(old);
    b.replay(filmLook(old));
    expect(a.mass()).toBe(b.mass());
    const { look, stroke } = fixture();
    expect(() => parseLook(JSON.stringify({ ...look, simulation: { model: 'surface-film-v1', tick: 0 } }))).toThrow(
      'Chronologie',
    );
    expect(() =>
      parseLook(
        JSON.stringify({
          ...look,
          strokes: [{ ...stroke, samples: stroke.samples.map(({ simulationTick: _, ...p }) => p) }],
        }),
      ),
    ).toThrow('Chronologie');
    expect(() =>
      parseLook(JSON.stringify({ ...look, strokes: [stroke, { ...stroke, id: 'historical', material: undefined }] })),
    ).toThrow();
  });
});
