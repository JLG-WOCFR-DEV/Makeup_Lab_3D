import { expect, it } from 'vitest';
import {
  catalogEntry,
  skinApplicationProduct,
  createStudyLook,
  cosmeticSurfaceLook,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

function activate(look: MakeupLook) {
  const next = cosmeticSurfaceLook(look),
    primary = look.layers[0]!;
  next.strokes = [
    ...next.strokes,
    {
      id: 'surface-response',
      layerId: primary.id,
      mode: 'erase',
      applicator: 'soft-brush',
      radiusUV: 0.01,
      load: 0,
      seed: 42,
      material: { model: 'surface-film-v1' },
      surface: { model: 'continuous-skin-v1', layerIds: [primary.id], response: 'cosmetic-surface-v1' },
      samples: [{ uv: { u: 0.5, v: 0.5 }, tMs: 0, pressure: 0.5, angleRad: 0, simulationTick: 0 }],
    } satisfies BrushStroke,
  ];
  return next;
}
function powderStudy() {
  const product = skinApplicationProduct(catalogEntry('fard-taupe')!.product);
  const historical = createStudyLook([product]);
  historical.layers = historical.layers.filter(l => l.region === 'rightEyelid');
  const look = activate(historical);
  const atlas = new PaintAtlas(8, new Uint8Array(64).fill(5));
  atlas.fields.set(look.layers[0]!.id, new Float32Array(64).fill(1));
  return { historical, look, atlas };
}
it('une poudre mate et brillante de même couleur/épaisseur produisent des réponses spéculaires distinctes', () => {
  const { look, atlas } = powderStudy();
  look.products[0]!.parameters.specular = 0;
  const matte = atlas.compose(look).finish.slice();
  look.products[0]!.parameters.specular = 1;
  const shiny = atlas.compose(look).finish.slice();
  expect(matte[0]).toBeLessThan(shiny[0]!);
  expect(shiny[0]).toBe(255);
  expect(matte[0]! / 255).toBeCloseTo(Math.exp(-2.3), 2);
});
it('conserve le rendu historique et exige le nouveau marqueur versionné', () => {
  const { historical, look, atlas } = powderStudy();
  expect(atlas.compose(historical).finish[0]).toBe(255);
  parseLook(JSON.stringify(look));
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.17.0' }))).toThrow();
  expect(() =>
    parseLook(JSON.stringify({ ...look, strokes: [{ ...look.strokes[0], surface: undefined }] })),
  ).not.toThrow();
});
it('une poudre posée par-dessus atténue le vernis précédent sans modifier les densités', () => {
  const gloss = structuredClone(catalogEntry('gloss-clear')!.product),
    powder = skinApplicationProduct(catalogEntry('fard-taupe')!.product);
  gloss.allowedRegions = ['rightEyelid'];
  const old = createStudyLook([gloss, powder]);
  old.layers = old.layers.filter(l => l.region === 'rightEyelid');
  const modern = activate(old);
  const atlas = new PaintAtlas(8, new Uint8Array(64).fill(5));
  old.layers.forEach(layer => atlas.fields.set(layer.id, new Float32Array(64).fill(1)));
  const oldCoat = atlas.compose(old).surface[0]!;
  const newCoat = atlas.compose(modern).surface[0]!;
  expect(newCoat).toBeLessThan(oldCoat / 5);
  for (const field of atlas.fields.values()) expect(field.every(value => value === 1)).toBe(true);
  const upperGloss = { ...modern, layers: modern.layers.map(l => ({ ...l, order: 1 - l.order })) };
  expect(atlas.compose(upperGloss).surface[0]).toBe(oldCoat);
});
