import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createPickupLook, setLookFlow, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { brushCapacity } from '../packages/paint-engine/src/brush-transfer';
import { toolAmount } from '../packages/paint-engine/src/pickup';
import { strokeStamps } from '../packages/paint-engine/src/stamps';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
const size = 128,
  mask = buildMask(
    parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
    size,
  );
const same = (a: Float32Array, b: Float32Array) =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
function fixture() {
  const look = setLookFlow(createPickupLook(), false),
    atlas = new PaintAtlas(size, mask),
    layer = look.layers[0]!,
    product = look.products[0]!;
  const base: BrushStroke = {
    id: 'legacy',
    mode: 'deposit',
    layerId: layer.id,
    radiusUV: 0.03,
    load: 0.65,
    seed: 41,
    applicator: 'soft-brush',
    samples: [{ uv: { u: 0.73, v: 0.48 }, pressure: 0.7, tMs: 0, angleRad: 0 }],
  };
  look.strokes.push(base, {
    ...base,
    id: 'film',
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    samples: [{ ...base.samples[0]!, simulationTick: 0 }],
  });
  atlas.replay(look);
  const pickup = (id: string, otherCheek = false, tick = 0): BrushStroke => ({
    ...base,
    id,
    layerId: otherCheek ? 'blush-rose-rightCheek' : layer.id,
    mode: 'smudge',
    material: { model: 'surface-film-v1' },
    pickup: { model: 'brush-pickup-v1' },
    radiusUV: 0.025,
    samples: [
      { uv: { u: otherCheek ? 0.27 : 0.73, v: 0.48 }, pressure: 0.8, tMs: 0, angleRad: 0, simulationTick: tick },
    ],
  });
  const apply = (stroke: BrushStroke) => {
    atlas.advanceToTick(stroke.samples[0]!.simulationTick!);
    const target = look.layers.find(layer => layer.id === stroke.layerId)!;
    atlas.applyStroke(stroke, product, target);
    look.strokes.push(stroke);
    look.simulation.tick = atlas.tick;
  };
  return { look, atlas, layer, product, pickup, apply };
}
function balance(atlas: PaintAtlas) {
  let result = Object.values(atlas.materialTotals()).reduce((a, b) => a + b, 0);
  for (const field of atlas.fields.values()) for (const value of field) result += value / (size * size);
  for (const field of atlas.brushFields.values()) for (const value of field) result += value;
  return result;
}
describe('brush-pickup-v1 : estompeur conservatif et persistant', () => {
  it('prélève les deux familles de champs sans consommer une réserve neuve', () => {
    const f = fixture(),
      original = balance(f.atlas),
      supply = structuredClone(f.look.brushReserves);
    f.apply(f.pickup('lift'));
    const tool = f.atlas.tool(f.product.id);
    expect(tool[0]).toBeGreaterThan(0);
    expect(tool[1]).toBeGreaterThan(0);
    expect(tool[2]).toBeGreaterThan(0);
    expect(toolAmount(tool)).toBeLessThanOrEqual(brushCapacity(f.product));
    expect(balance(f.atlas)).toBeCloseTo(original, 10);
    expect(f.look.brushReserves).toEqual(supply);
  });
  it('redépose lors d’un geste ultérieur sur une autre région autorisée', () => {
    const f = fixture();
    f.apply(f.pickup('lift'));
    const original = balance(f.atlas);
    expect(f.atlas.mass('blush-rose-rightCheek')).toBe(0);
    f.apply(f.pickup('place', true));
    expect(f.atlas.mass('blush-rose-rightCheek')).toBeGreaterThan(0);
    expect(toolAmount(f.atlas.tool(f.product.id))).toBeGreaterThan(0);
    expect(balance(f.atlas)).toBeCloseTo(original, 10);
  });
  it('conserve le bilan après cent transferts puis un nettoyage explicite', () => {
    const f = fixture(),
      original = balance(f.atlas);
    for (let i = 0; i < 100; i++) f.apply(f.pickup('mix-' + i, i % 2 === 1));
    const carry = toolAmount(f.atlas.tool(f.product.id));
    expect(carry).toBeGreaterThan(0);
    f.atlas.cleanTool(f.product.id);
    expect(toolAmount(f.atlas.tool(f.product.id))).toBe(0);
    expect(toolAmount(f.atlas.tool(f.product.id), 4)).toBeCloseTo(carry, 10);
    expect(balance(f.atlas)).toBeCloseTo(original, 9);
  });
  it('ne dépose ni ne prélève hors du masque et conserve la matière portée', () => {
    const f = fixture();
    f.apply(f.pickup('lift'));
    const before = f.atlas.checkpoint(f.look),
      stroke = f.pickup('outside');
    stroke.samples[0]!.uv = { u: 0.03, v: 0.95 };
    f.apply(stroke);
    const after = f.atlas.checkpoint(f.look);
    expect(same(before.scalar, after.scalar)).toBe(true);
    expect(same(before.material, after.material)).toBe(true);
    expect(same(before.brush!.values, after.brush!.values)).toBe(true);
  });
  it('sature à la capacité finie même sur une couche très épaisse', () => {
    const f = fixture(),
      material = f.atlas.materialFields.get(f.layer.id)!;
    material.fill(0);
    for (let i = 0; i < mask.length; i++)
      if (mask[i] === 2) {
        material[i * 4] = 10000;
        material[i * 4 + 1] = 10000;
      }
    f.apply(f.pickup('capacity'));
    expect(toolAmount(f.atlas.tool(f.product.id))).toBeCloseTo(brushCapacity(f.product), 8);
    expect(() => f.atlas.checkpoint(f.look)).not.toThrow();
  });
  it('garde le même ordre de transfert par lots ou par empreintes incrémentales', () => {
    const f = fixture(),
      other = new PaintAtlas(size, mask);
    other.replay(f.look);
    const stroke = f.pickup('path');
    stroke.samples.push({ ...stroke.samples[0]!, uv: { u: 0.78, v: 0.48 }, tMs: 300 });
    const stamps = strokeStamps(stroke.samples, stroke.radiusUV);
    f.atlas.applyStroke(stroke, f.product, f.layer);
    for (let i = 0; i < stamps.length; i++) other.applyBatch(stroke, f.product, f.layer, stamps, i, i + 1);
    expect(same(f.atlas.fields.get(f.layer.id)!, other.fields.get(f.layer.id)!)).toBe(true);
    expect(same(f.atlas.materialFields.get(f.layer.id)!, other.materialFields.get(f.layer.id)!)).toBe(true);
    expect(same(f.atlas.tool(f.product.id), other.tool(f.product.id))).toBe(true);
  });
  it('rejoue le nettoyage à son ancrage et reprend les réserves du checkpoint', () => {
    const f = fixture();
    f.apply(f.pickup('lift'));
    f.atlas.advanceToTick(30);
    f.look.simulation.tick = 30;
    f.atlas.cleanTool(f.product.id);
    f.look.toolCleanEvents.push({ id: 'clean', productId: f.product.id, afterStrokeId: 'lift', tick: 30 });
    f.apply(f.pickup('place', true, 30));
    const replay = new PaintAtlas(size, mask);
    replay.replay(parseLook(JSON.stringify(f.look)));
    const saved = f.atlas.checkpoint(f.look),
      actual = replay.checkpoint(f.look);
    expect(same(saved.material, actual.material)).toBe(true);
    expect(same(saved.brush!.values, actual.brush!.values)).toBe(true);
    const restored = new PaintAtlas(size, mask);
    restored.restoreCheckpoint(f.look, saved);
    expect(same(restored.tool(f.product.id), f.atlas.tool(f.product.id))).toBe(true);
    expect(saved.format).toBe('paint-f32-v2');
  });
  it('refuse un prélèvement incompatible et les nettoyages orphelins ou futurs', () => {
    const f = fixture(),
      stroke = f.pickup('bad');
    stroke.mode = 'deposit';
    f.look.strokes.push(stroke);
    expect(() => parseLook(JSON.stringify(f.look))).toThrow();
    f.look.strokes.pop();
    f.look.toolCleanEvents.push({ id: 'bad-clean', productId: f.product.id, afterStrokeId: 'missing', tick: 0 });
    expect(() => parseLook(JSON.stringify(f.look))).toThrow();
    f.look.toolCleanEvents[0]!.afterStrokeId = 'film';
    f.look.toolCleanEvents[0]!.tick = 1;
    expect(() => parseLook(JSON.stringify(f.look))).toThrow();
  });
  it('cède la main au milieu d’un long geste en pause sans changer ses champs', async () => {
    const f = fixture(),
      stroke = f.pickup('long-paused');
    stroke.samples = Array.from({ length: 40 }, (_, i) => ({
      ...stroke.samples[0]!,
      uv: { u: i % 2 ? 0.78 : 0.7, v: 0.48 },
      tMs: i * 100,
    }));
    f.look.strokes.push(stroke);
    f.atlas.replay(f.look);
    const asynchronous = new PaintAtlas(size, mask);
    asynchronous.configureSimulation(f.look);
    let yields = 0;
    await replayFilmTimelineAsync(f.look, asynchronous, async () => {
      yields++;
    });
    expect(yields).toBeGreaterThan(1);
    const expected = f.atlas.checkpoint(f.look),
      actual = asynchronous.checkpoint(f.look);
    expect(same(expected.scalar, actual.scalar)).toBe(true);
    expect(same(expected.material, actual.material)).toBe(true);
    expect(same(expected.brush!.values, actual.brush!.values)).toBe(true);
  });
});
