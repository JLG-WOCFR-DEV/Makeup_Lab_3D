import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  createStudyLook,
  deferredLayersLook,
  withProductLayers,
  cellTable,
  WIDE_BROW_CELLS,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { hasOuterSkin, outerSkinLook, wideBrowsLook } from '../packages/domain/src/outer-skin';
import { applicationKit } from '../apps/web-studio/src/kit';
import {
  buildMask,
  landmarkUV,
  parseCanonicalOBJ,
  regionAt,
  regionCode,
  regionGrid,
} from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

/** brow-tail-v1 : le crayon prolonge la queue du sourcil à la résolution des sourcils, au-delà du repère 70. */
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

it('le masque v8 ne prend au teint que la queue des sourcils, en miroir, et laisse v7 intact', () => {
  const v7 = buildMask(face, 1024, 'p1-regions-v7'),
    v8 = buildMask(face, 1024, 'p1-regions-v8');
  const skin = regionCode('faceSkin'),
    right = regionCode('rightEyebrow'),
    left = regionCode('leftEyebrow');
  let toRight = 0,
    toLeft = 0,
    other = 0;
  for (let i = 0; i < v7.length; i++)
    if (v7[i] !== v8[i]) {
      if (v7[i] === skin && v8[i] === right) toRight++;
      else if (v7[i] === skin && v8[i] === left) toLeft++;
      else other++;
    }
  expect(other).toBe(0);
  expect(toRight).toBeGreaterThan(500);
  expect(Math.abs(toRight - toLeft)).toBeLessThanOrEqual(2);
  // Au-delà du repère 70 vers la tempe : teint en v7, sourcil en v8.
  const tail = { u: 0.205, v: 0.689 };
  expect(regionAt(face, tail, 'p1-regions-v7')).toBe('faceSkin');
  expect(regionAt(face, tail, 'p1-regions-v8')).toBe('rightEyebrow');
  expect(regionAt(face, { u: 1 - tail.u, v: tail.v }, 'p1-regions-v8')).toBe('leftEyebrow');
  expect(regionAt(face, landmarkUV(face, 71), 'p1-regions-v8')).toBe('faceSkin');
  for (const region of ['rightEyebrow', 'leftEyebrow'] as const) {
    const grid = regionGrid(face, 'p1-regions-v8', region, 2048);
    expect(grid.width * grid.height).toBe(WIDE_BROW_CELLS[region]);
  }
});

it('seule une étude vide passe en v0.21 ; elle porte aussi l’îlot périphérique', () => {
  const [pencil, skin] = applicationKit(['crayon-sourcils-brun-fonce', 'fond-teint-dore']);
  const fresh = deferredLayersLook(createStudyLook([pencil!, skin!]));
  const wide = wideBrowsLook(fresh);
  expect(wide.schemaVersion).toBe('0.21.0');
  expect(wide.atlas.regionMaskVersion).toBe('p1-regions-v8');
  expect(cellTable(wide)).toBe(WIDE_BROW_CELLS);
  expect(hasOuterSkin(wide)).toBe(true);
  expect(outerSkinLook(wide)).toBe(wide);
  expect(parseLook(JSON.stringify(wide)).schemaVersion).toBe('0.21.0');
  expect(() =>
    parseLook(JSON.stringify({ ...wide, atlas: { ...wide.atlas, regionMaskVersion: 'p1-regions-v7' } })),
  ).toThrow();
  const painted = withProductLayers(fresh, pencil!, ['rightEyebrow']);
  painted.strokes.push({
    id: 'g',
    mode: 'deposit',
    layerId: painted.layers[0]!.id,
    applicator: 'precision-tip',
    radiusUV: 0.004,
    load: 0.65,
    seed: 1,
    samples: [{ uv: { u: 0.3, v: 0.72 }, pressure: 0.5, angleRad: 0, tMs: 0, simulationTick: 0 }],
  } as BrushStroke);
  expect(wideBrowsLook(painted)).toBe(painted);
});

it('un trait de crayon prolongé dépose dans la queue sur le calque du sourcil (v0.21), pas sur le teint', () => {
  const [pencil] = applicationKit(['crayon-sourcils-brun-fonce']);
  const look = withProductLayers(wideBrowsLook(deferredLayersLook(createStudyLook([pencil!]))), pencil!, [
    'rightEyebrow',
  ]);
  const layer = look.layers[0]!;
  const stroke: BrushStroke = {
    id: 'queue',
    mode: 'deposit',
    layerId: layer.id,
    applicator: 'precision-tip',
    radiusUV: 0.004,
    load: 0.65,
    seed: 7,
    samples: [
      [0.26, 0.708],
      [0.235, 0.7],
      [0.215, 0.692],
      [0.2, 0.688],
    ].map(([u, v], i) => ({ uv: { u: u!, v: v! }, pressure: 0.7, angleRad: 0, tMs: i * 16, simulationTick: 0 })),
    transfer: { model: 'finite-brush-v1', flow: 1 },
    material: { model: 'surface-film-v1' },
  } as BrushStroke;
  look.strokes.push(stroke);
  const imported = parseLook(JSON.stringify(look));
  const atlas = new PaintAtlas(1024, buildMask(face, 1024, 'p1-regions-v8'), (region, res) =>
    regionGrid(face, 'p1-regions-v8', region, res),
  );
  atlas.configureSimulation(imported);
  atlas.applyStroke(stroke, pencil!, layer);
  const grid = atlas.gridOf(layer.id),
    film = atlas.materialFields.get(layer.id)!;
  let tail = 0;
  for (let i = 0; i < grid.width * grid.height; i++)
    if (film[i * 4]! > 0 && (grid.x0 + (i % grid.width) + 0.5) / grid.resolution < 0.2296) tail += film[i * 4]!;
  expect(grid.resolution).toBe(2048);
  expect(tail).toBeGreaterThan(0);
});
