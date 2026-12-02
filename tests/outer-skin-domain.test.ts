import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  createStudyLook,
  cosmeticSurfaceLook,
  deferredLayersLook,
  withProductLayers,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import {
  OUTER_SKIN,
  hasOuterSkin,
  inOuterSkinIsland,
  outerSkinLook,
  outerSkinUV,
} from '../packages/domain/src/outer-skin';
import { OUTER_SKIN_V2_CELLS, cellTable } from '../packages/domain/src/layer-allocation';
import { applicationKit } from '../apps/web-studio/src/kit';
import {
  buildMask,
  parseCanonicalOBJ,
  regionCode,
  regionGrid,
  type RegionMaskVersion,
} from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

/** outer-skin-v2 : l'îlot du masque v7 ne contient que les cellules que le fragment affiche. */
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const OUTER = regionCode('outerSkin');

it('le masque v7 retire seulement les cellules périphériques invisibles et laisse v6 intact', () => {
  const v6 = buildMask(face, 1024, 'p1-regions-v6'),
    v7 = buildMask(face, 1024, 'p1-regions-v7');
  let removed = 0,
    other = 0,
    invisible = 0;
  for (let i = 0; i < v6.length; i++) {
    if (v6[i] !== v7[i]) {
      if (v6[i] === OUTER && v7[i] === 0) removed++;
      else other++;
    }
    if (
      v7[i] === OUTER &&
      !inOuterSkinIsland({ u: ((i % 1024) + 0.5) / 1024, v: 1 - (Math.floor(i / 1024) + 0.5) / 1024 })
    )
      invisible++;
  }
  expect(other).toBe(0);
  expect(invisible).toBe(0);
  expect(removed).toBeGreaterThan(0);
  const grid = regionGrid(face, 'p1-regions-v7', 'outerSkin', 2048);
  expect(grid.width * grid.height).toBe(OUTER_SKIN_V2_CELLS.outerSkin);
  expect(cellTable({ atlas: { regionMaskVersion: 'p1-regions-v7' } } as MakeupLook).outerSkin).toBe(
    OUTER_SKIN_V2_CELLS.outerSkin,
  );
  // Aller-retour natif → îlot → natif sur des points témoins des deux lobes, du cou et de la mâchoire.
  for (const [u, v] of [
    [0.837, 0.527],
    [0.166, 0.528],
    [0.5, 0.926],
    [0.767, 0.611],
  ])
    expect(inOuterSkinIsland(outerSkinUV(u!, v!)!)).toBe(true);
});

/** Part du pigment déposée hors du domaine affiché, pour le dépôt de la revue du 21 novembre. */
function invisibleShare(version: RegionMaskVersion) {
  const [skin, lip] = applicationKit(['blush-rose', 'rouge-nude']);
  const base = cosmeticSurfaceLook(deferredLayersLook(createStudyLook([skin!, lip!])));
  const extended =
    version === 'p1-regions-v7'
      ? outerSkinLook(base)
      : ({
          ...base,
          schemaVersion: '0.19.0',
          atlas: { ...base.atlas, regionMaskVersion: 'p1-regions-v6' },
        } as MakeupLook);
  const look = withProductLayers(extended, skin!, ['outerSkin']),
    layer = look.layers[0]!;
  const stroke: BrushStroke = {
    id: 'bord',
    mode: 'deposit',
    layerId: layer.id,
    applicator: 'soft-brush',
    radiusUV: 0.007,
    load: 0.65,
    seed: 321,
    samples: [{ uv: outerSkinUV(0.299, 0.528)!, pressure: 0.8, angleRad: 0, tMs: 0, simulationTick: 0 }],
    transfer: { model: 'finite-brush-v2', flow: 1 },
    material: { model: 'surface-film-v1' },
    surface: {
      model: 'continuous-skin-v1',
      layerIds: [layer.id],
      boundary: 'skin-boundary-v1',
      response: 'cosmetic-surface-v1',
    },
    contact: { model: 'brush-contact-v2', brush: 'powder', target: 'all' },
  };
  look.strokes.push(stroke);
  const imported = parseLook(JSON.stringify(look));
  const atlas = new PaintAtlas(1024, buildMask(face, 1024, version), (region, res) =>
    regionGrid(face, version, region, res),
  );
  atlas.configureSimulation(imported);
  atlas.applyStroke(stroke, skin!, layer);
  const grid = atlas.gridOf(layer.id),
    film = atlas.materialFields.get(layer.id)!;
  let total = 0,
    hidden = 0;
  for (let i = 0; i < grid.width * grid.height; i++) {
    const pigment = film[i * 4]!;
    if (!pigment) continue;
    total += pigment;
    const x = grid.x0 + (i % grid.width),
      y = grid.y0 + Math.floor(i / grid.width);
    if (!inOuterSkinIsland({ u: (x + 0.5) / grid.resolution, v: 1 - (y + 0.5) / grid.resolution })) hidden += pigment;
  }
  return { total, share: hidden / total, look: imported };
}

it('un dépôt au bord latéral ne met plus de pigment hors du domaine affiché (v0.20), v0.19 rejoue à l’identique', () => {
  const v6 = invisibleShare('p1-regions-v6'),
    v7 = invisibleShare('p1-regions-v7');
  expect(v6.look.schemaVersion).toBe('0.19.0');
  expect(v6.share).toBeGreaterThan(0.3);
  expect(v7.look.schemaVersion).toBe('0.20.0');
  expect(v7.share).toBe(0);
  expect(v7.total).toBeGreaterThan(0);
  expect(hasOuterSkin(v6.look) && hasOuterSkin(v7.look)).toBe(true);
});

it('le format v0.20 exige le masque v7, et v0.19 garde le masque v6', () => {
  const { look } = invisibleShare('p1-regions-v7');
  expect(() =>
    parseLook(JSON.stringify({ ...look, atlas: { ...look.atlas, regionMaskVersion: 'p1-regions-v6' } })),
  ).toThrow();
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.19.0' }))).toThrow();
  // Une étude v0.19 déjà étendue n'est jamais promue implicitement.
  const old = invisibleShare('p1-regions-v6').look;
  expect(outerSkinLook(old)).toBe(old);
  expect(OUTER_SKIN.size).toBe(1 / 8);
});
