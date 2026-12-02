import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFlowLook, createFilmLook, setLookFlow, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { flowLayer, flowProfile } from '../packages/paint-engine/src/flow';
import { replayFilmTimelineAsync, sumMaterial } from '../packages/paint-engine/src/film';
const size = 128,
  mask = buildMask(
    parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
    size,
  );
function fixture(family: 'gloss' | 'cream' | 'powder' = 'gloss', viscosity?: number) {
  const look = createFlowLook(),
    product = look.products.find(p => p.family === family)!,
    layer = look.layers.find(l => l.productId === product.id)!;
  if (viscosity !== undefined) product.parameters.viscosity = viscosity;
  const u = family === 'powder' ? 0.73 : 0.5,
    v = family === 'powder' ? 0.48 : 0.335;
  const stroke: BrushStroke = {
    id: 'flow-fixture',
    layerId: layer.id,
    mode: 'deposit',
    radiusUV: 0.025,
    load: 0.65,
    seed: 41,
    applicator: 'precision-tip',
    transfer: { model: 'finite-brush-v1', flow: 1 },
    material: { model: 'surface-film-v1' },
    samples: [{ uv: { u, v }, pressure: 0.7, angleRad: 0, tMs: 0, simulationTick: 0 }],
  };
  look.strokes.push(stroke);
  const atlas = new PaintAtlas(size, mask);
  atlas.replay(look);
  return { look, atlas, product, layer, u, v };
}
const total = (t: ReturnType<PaintAtlas['materialTotals']>) => t.pigment + t.binder + t.vehicle + t.released;
function binderMoment(atlas: PaintAtlas, id: string, u: number, v: number) {
  let mass = 0,
    moment = 0;
  const data = atlas.materialFields.get(id)!;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const b = data[(y * size + x) * 4 + 1]!;
      mass += b;
      moment += b * ((x + 0.5 - u * size) ** 2 + (y + 0.5 - (1 - v) * size) ** 2);
    }
  return moment / mass;
}
const bytesEqual = (a: Float32Array, b: Float32Array) =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
describe('surface-flow-v1 : nivellement conservatif des films', () => {
  it('fige les coefficients normalisés distincts des trois produits', () => {
    expect(flowProfile(fixture('powder').product).diffusivity).toBe(0);
    expect(flowProfile(fixture('cream').product).diffusivity).toBeCloseTo(2.16e-7, 15);
    expect(flowProfile(fixture('gloss').product).diffusivity).toBeCloseTo(2.72e-6, 15);
  });
  it('étale le liant humide et conserve les composants et le bilan pendant trente secondes', () => {
    const { look, atlas, layer, u, v } = fixture(),
      before = atlas.materialTotals(),
      moment = binderMoment(atlas, layer.id, u, v);
    atlas.advanceToTick(900);
    look.simulation.tick = 900;
    const after = atlas.materialTotals();
    expect(binderMoment(atlas, layer.id, u, v)).toBeGreaterThan(moment * 1.1);
    expect(after.binder).toBeCloseTo(before.binder, 9);
    expect(after.pigment).toBeCloseTo(before.pigment, 9);
    expect(total(after)).toBeCloseTo(total(before), 9);
    expect(after.vehicle).toBeLessThan(before.vehicle);
    expect(() => atlas.checkpoint(look)).not.toThrow();
  });
  it('ralentit le transport quand la viscosité augmente', () => {
    const mobile = fixture('gloss', 0),
      viscous = fixture('gloss', 0.95);
    mobile.atlas.advanceToTick(900);
    viscous.atlas.advanceToTick(900);
    expect(binderMoment(mobile.atlas, mobile.layer.id, mobile.u, mobile.v)).toBeGreaterThan(
      binderMoment(viscous.atlas, viscous.layer.id, viscous.u, viscous.v) * 1.1,
    );
  });
  it('ne déplace ni une poudre sèche ni un film sans véhicule', () => {
    for (const family of ['powder', 'gloss'] as const) {
      const { atlas, layer } = fixture(family),
        field = atlas.materialFields.get(layer.id)!;
      if (family === 'gloss') for (let i = 2; i < field.length; i += 4) field[i] = 0;
      const before = field.slice();
      atlas.advanceToTick(900);
      expect(bytesEqual(field, before)).toBe(true);
    }
  });
  it('reste positif à la borne de stabilité et conserve le bilan aux quatre faces', () => {
    const resolution = 1024,
      data = new Float32Array(resolution * resolution * 4),
      scratch = new Float32Array(data.length),
      localMask = new Uint8Array(resolution ** 2);
    const { product } = fixture();
    product.parameters.spread = 1;
    product.parameters.viscosity = 0;
    for (let y = 511; y < 514; y++) for (let x = 511; x < 514; x++) localMask[y * resolution + x] = 4;
    const center = (512 * resolution + 512) * 4;
    data[center + 1] = 0.415;
    data[center + 2] = data[center + 3] = 0.585;
    const before = sumMaterial(data, resolution);
    flowLayer(
      data,
      scratch,
      { id: 'test', x: 511, y: 511, width: 3, height: 3, offset: 0, regionCode: 4 },
      resolution,
      localMask,
      product,
    );
    expect(data[center + 1]).toBeGreaterThan(0);
    expect(data[center + 1]).toBeLessThan(0.02);
    const after = sumMaterial(data, resolution);
    expect(total(after)).toBeCloseTo(total(before), 12);
  });
  it('ne franchit pas les frontières des régions et ne touche pas le champ historique', () => {
    const { atlas, layer } = fixture(),
      legacy = atlas.field(layer.id);
    legacy[10] = 1;
    atlas.advanceToTick(900);
    expect(legacy[10]).toBe(1);
    const data = atlas.materialFields.get(layer.id)!;
    for (let i = 0; i < mask.length; i++)
      if (mask[i] !== 3) for (let c = 0; c < 4; c++) expect(data[i * 4 + c]).toBe(0);
  });
  it('produit les mêmes bits par pas unitaires ou par avance groupée', () => {
    const a = fixture(),
      b = new PaintAtlas(size, mask);
    b.replay(a.look);
    a.atlas.advanceToTick(900);
    for (let tick = 1; tick <= 900; tick++) b.advanceToTick(tick, 'reference');
    expect(bytesEqual(a.atlas.materialFields.get(a.layer.id)!, b.materialFields.get(a.layer.id)!)).toBe(true);
  });
  it('rejoue l’arrêt et la reprise de l’étalement aux instants enregistrés', () => {
    let { look, atlas, layer } = fixture();
    atlas.advanceToTick(300);
    look.simulation.tick = 300;
    look = setLookFlow(look, false);
    atlas.configureSimulation(look);
    const frozen = atlas.materialFields.get(layer.id)!.slice();
    atlas.advanceToTick(600);
    look.simulation.tick = 600;
    for (let i = 1; i < frozen.length; i += 4) expect(atlas.materialFields.get(layer.id)![i]).toBe(frozen[i]);
    look = setLookFlow(look, true);
    atlas.configureSimulation(look);
    atlas.advanceToTick(900);
    look.simulation.tick = 900;
    const replay = new PaintAtlas(size, mask);
    replay.replay(parseLook(JSON.stringify(look)));
    expect(bytesEqual(atlas.materialFields.get(layer.id)!, replay.materialFields.get(layer.id)!)).toBe(true);
  });
  it('active une ancienne étude au temps présent sans réinterpréter son passé', () => {
    const source = fixture('cream'),
      old = createFilmLook();
    old.strokes = source.look.strokes;
    old.simulation.tick = 300;
    const original = JSON.stringify(old),
      atlas = new PaintAtlas(size, mask);
    atlas.replay(old);
    const upgraded = setLookFlow(old, true);
    expect(JSON.stringify(old)).toBe(original);
    expect(upgraded.simulation.flowEvents).toEqual([{ tick: 300, enabled: true }]);
    atlas.configureSimulation(upgraded);
    atlas.advanceToTick(600);
    upgraded.simulation.tick = 600;
    const replay = new PaintAtlas(size, mask);
    replay.replay(parseLook(JSON.stringify(upgraded)));
    expect(bytesEqual(atlas.materialFields.get(source.layer.id)!, replay.materialFields.get(source.layer.id)!)).toBe(
      true,
    );
  });
  it('rejoue en tranches asynchrones avec le même résultat', async () => {
    const source = fixture();
    source.look.simulation.tick = 900;
    source.atlas.replay(source.look);
    const asyncAtlas = new PaintAtlas(size, mask);
    asyncAtlas.configureSimulation(source.look);
    let yields = 0;
    await replayFilmTimelineAsync(source.look, asyncAtlas, async () => {
      yields++;
    });
    expect(yields).toBeGreaterThan(0);
    expect(
      bytesEqual(source.atlas.materialFields.get(source.layer.id)!, asyncAtlas.materialFields.get(source.layer.id)!),
    ).toBe(true);
  });
  it('refuse les événements futurs, désordonnés et les modèles inconnus', () => {
    const look = createFlowLook();
    look.simulation.flowEvents.push({ tick: 10, enabled: false });
    expect(() => parseLook(JSON.stringify(look))).toThrow();
    look.simulation.tick = 20;
    look.simulation.flowEvents.push({ tick: 5, enabled: true });
    expect(() => parseLook(JSON.stringify(look))).toThrow();
    const unknown = JSON.stringify(createFlowLook()).replace('surface-flow-v1', 'unknown');
    expect(() => parseLook(unknown)).toThrow();
  });
  it('regroupe les commutations au même tick et borne le journal sans modifier sa source', () => {
    const original = createFlowLook(),
      frozen = JSON.stringify(original);
    let look = setLookFlow(original, false);
    look = setLookFlow(look, true);
    expect(look.simulation.flowEvents).toEqual([{ tick: 0, enabled: true }]);
    expect(JSON.stringify(original)).toBe(frozen);
    for (let tick = 1; tick < 100; tick++) {
      look.simulation.tick = tick;
      look = setLookFlow(look, tick % 2 === 0);
    }
    const saved = JSON.stringify(look);
    look.simulation.tick = 100;
    expect(() => setLookFlow(look, true)).toThrow('cent');
    look.simulation.tick = 99;
    expect(JSON.stringify(look)).toBe(saved);
    expect(() => parseLook(saved)).not.toThrow();
  });
});
