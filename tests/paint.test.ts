import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas, strokeStamps } from '../packages/paint-engine/src/atlas';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 128,
  mask = buildMask(face, size);
const sample = (u: number, v = 0.47, tMs = 0) => ({ uv: { u, v }, pressure: 0.6, angleRad: 0, tMs });
function fixture() {
  const look = createLook(),
    layer = look.layers.find(l => l.region === 'leftCheek')!,
    product = look.products[0]!;
  const stroke: BrushStroke = {
    id: 'stroke-1',
    layerId: layer.id,
    mode: 'deposit',
    applicator: 'soft-brush',
    radiusUV: 0.06,
    load: 0.8,
    seed: 41,
    samples: [sample(0.74)],
  };
  const atlas = new PaintAtlas(size, mask);
  return { look, layer, product, stroke, atlas };
}

describe('Dépôt surfacique et conservation', () => {
  it('accumule du pigment exclusivement dans la joue autorisée', () => {
    const { atlas, layer, product, stroke } = fixture();
    atlas.applyStroke(stroke, product, layer);
    const first = atlas.mass();
    expect(first).toBeGreaterThan(0);
    atlas.applyStroke(stroke, product, layer);
    expect(atlas.mass()).toBeCloseTo(first * 2, 8);
    atlas.fields.get(layer.id)!.forEach((value, i) => {
      if (mask[i] !== 2) expect(value).toBe(0);
    });
  });
  it('ne dépose rien sur l’autre joue ni sur le nez même sous une grande empreinte', () => {
    const { atlas, layer, product, stroke } = fixture();
    atlas.applyStroke({ ...stroke, samples: [sample(0.26), sample(0.5)] }, product, layer);
    expect(atlas.mass()).toBe(0);
  });
  it('conserve la quantité de pigment pendant une estompe et modifie sa distribution', () => {
    const { atlas, layer, product, stroke } = fixture();
    atlas.applyStroke(stroke, product, layer);
    const initial = atlas.mass(),
      before = atlas.field(layer.id).slice();
    atlas.applyStroke({ ...stroke, mode: 'smudge' }, product, layer);
    expect(atlas.mass()).toBeCloseTo(initial, 8);
    expect(atlas.field(layer.id)).not.toEqual(before);
    expect(Math.min(...atlas.field(layer.id))).toBeGreaterThanOrEqual(0);
  });
  it('rejoue un look exporté avec les mêmes champs et restaure 20 gestes sans dérive', () => {
    const { atlas, layer, look, stroke } = fixture();
    look.strokes = Array.from({ length: 20 }, (_, i) => ({
      ...stroke,
      id: `stroke-${i}`,
      samples: [sample(0.7 + i * 0.002)],
    }));
    atlas.replay(look);
    const before = atlas.field(layer.id).slice();
    const imported = parseLook(JSON.stringify(look));
    const other = new PaintAtlas(size, mask);
    other.replay(imported);
    expect(other.field(layer.id)).toEqual(before);
    const undone = look.strokes.splice(15);
    atlas.replay(look);
    expect(atlas.mass()).toBeLessThan(other.mass());
    look.strokes.push(...undone);
    atlas.replay(look);
    expect(atlas.field(layer.id)).toEqual(before);
  });
  it('rééchantillonne la même trajectoire sans dépendre de la fréquence des événements', () => {
    const sparse = strokeStamps([sample(0.69), sample(0.79, 0.47, 100)], 0.02);
    const dense = strokeStamps(
      [sample(0.69), sample(0.71, 0.47, 20), sample(0.74, 0.47, 50), sample(0.79, 0.47, 100)],
      0.02,
    );
    expect(dense.length).toBe(sparse.length);
    sparse.forEach((stamp, i) => expect(dense[i]!.uv.u).toBeCloseTo(stamp.uv.u, 9));
  });
});

describe('Import et format portable', () => {
  it('valide un look réel selon le schéma v0.1 conservé dans l’archive', () => {
    const look = createLook();
    expect(parseLook(JSON.stringify(look))).toEqual(look);
  });
  it('refuse un atlas non pris en charge, des UV invalides et des références cassées', () => {
    const { look, stroke } = fixture();
    expect(() => parseLook(JSON.stringify({ ...look, atlas: { ...look.atlas, width: 8192 } }))).toThrow('atlas');
    expect(() => parseLook(JSON.stringify({ ...look, strokes: [{ ...stroke, samples: [sample(-0.1)] }] }))).toThrow();
    expect(() => parseLook(JSON.stringify({ ...look, strokes: [{ ...stroke, layerId: 'missing' }] }))).toThrow(
      'absent',
    );
  });
  it('refuse les doublons et les temps inversés', () => {
    const { look, stroke } = fixture();
    expect(() => parseLook(JSON.stringify({ ...look, products: [look.products[0], look.products[0]] }))).toThrow(
      'dupliqués',
    );
    expect(() =>
      parseLook(
        JSON.stringify({ ...look, strokes: [{ ...stroke, samples: [sample(0.7, 0.47, 20), sample(0.72, 0.47, 10)] }] }),
      ),
    ).toThrow('ordonnés');
  });
  it('refuse un calque dont la région n’est pas encore prise en charge avant de modifier le studio', () => {
    const look = createLook();
    look.products[0]!.allowedRegions = ['leftEyelid'];
    look.layers = [{ ...look.layers[0]!, region: 'leftEyelid' }];
    expect(() => parseLook(JSON.stringify(look))).toThrow('paupières');
  });
});

describe('Composition au-dessus des textures natives', () => {
  it('laisse la couleur et la rugosité de peau intactes sans matière, y compris hors masque', () => {
    const { atlas, look } = fixture();
    const { color, surface } = atlas.compose(look, undefined, undefined, true);
    for (let i = 0; i < size * size; i++) {
      expect(Array.from(color.subarray(i * 4, i * 4 + 4))).toEqual([0, 0, 0, 0]);
      // Alpha carries the pores filled by makeup (skin-shading-v1): none without material.
      expect(Array.from(surface.subarray(i * 4, i * 4 + 4))).toEqual([0, 0, 255, 0]);
    }
  });
  it('recompose deux pigments dans l’ordre sur plusieurs teintes et rugosités de peau', () => {
    const { atlas, look, layer, product } = fixture();
    const second = { ...layer, id: 'second-pigment', order: 10, opacity: 0.7 };
    const secondProduct = {
      ...product,
      id: 'other',
      parameters: {
        ...product.parameters,
        opticalTintLinear: [0.1, 0.2, 0.8] as [number, number, number],
        roughness: 0.21,
      },
    };
    second.productId = secondProduct.id;
    look.products.push(secondProduct);
    look.layers.push(second);
    const index = mask.findIndex(value => value === 2);
    atlas.field(layer.id)[index] = 0.6;
    atlas.field(second.id)[index] = 0.4;
    const { color, surface } = atlas.compose(look, undefined, undefined, true);
    for (const [base, nativeRoughness] of [
      [[0.15, 0.3, 0.7], 0.23],
      [[0.72, 0.45, 0.2], 0.81],
    ] as const) {
      const expected = [...base] as number[];
      let rough = nativeRoughness as number;
      for (const [l, p, amount] of [
        [layer, product, 0.6],
        [second, secondProduct, 0.4],
      ] as const) {
        const alpha = (1 - Math.exp(-amount * 2.3)) * l.opacity;
        for (let c = 0; c < 3; c++)
          expected[c] = expected[c]! * (1 - alpha) + p.parameters.opticalTintLinear[c]! * alpha;
        rough += (p.parameters.roughness - rough) * alpha;
      }
      for (let c = 0; c < 3; c++)
        expect(
          Math.abs(color[index * 4 + c]! / 255 + base[c]! * (1 - color[index * 4 + 3]! / 255) - expected[c]!),
        ).toBeLessThan(1 / 255);
      expect(
        Math.abs(surface[index * 4 + 1]! / 255 + (nativeRoughness * surface[index * 4 + 2]!) / 255 - rough),
      ).toBeLessThan(1 / 255);
    }
  });
  it('garde la teinte native sous un gloss tout en changeant sa rugosité et son clearcoat', () => {
    const { atlas, look } = fixture();
    const product = look.products.find(p => p.family === 'gloss')!;
    const layer = look.layers.find(l => l.productId === product.id && l.region === 'lowerLip')!;
    const index = mask.findIndex(value => value === 4);
    atlas.field(layer.id)[index] = 0.8;
    const { color, surface } = atlas.compose(look, undefined, undefined, true);
    expect(Array.from(color.subarray(index * 4, index * 4 + 4))).toEqual([0, 0, 0, 0]);
    expect(surface[index * 4]).toBeGreaterThan(0);
    expect(surface[index * 4 + 2]).toBeLessThan(255);
  });
});
