import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CATALOG, createFlowLook, createStudyLook, kitFrom } from '../packages/domain/src';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

it.each([false, true])('conserve les six textures de référence après modification des champs (dense = %s)', dense => {
  const size = 128;
  const version = 'p1-regions-v5';
  const study = createStudyLook(
    kitFrom(CATALOG, [
      'fond-teint-clair',
      'blush-rose',
      'lipstick-carmin',
      'gloss-clear',
      'gel-sourcils-transparent',
      'voile-duvet',
    ]),
  );
  const look = dense ? study : { ...createFlowLook(study.products), layers: study.layers };
  const atlas = new PaintAtlas(size, buildMask(face, size, version), (region, resolution) =>
    regionGrid(face, version, region, resolution),
  );
  atlas.configureSimulation(look);

  // Inclut la première et la dernière cellule de chaque région, les deux extrêmes du raccord de tuile.
  for (const [layerIndex, layer] of look.layers.entries()) {
    const grid = atlas.gridOf(layer.id);
    const field = atlas.field(layer.id);
    const film = new Float32Array(field.length * 4);
    atlas.materialFields.set(layer.id, film);
    const region = regionGrid(face, version, layer.region, grid.resolution);
    const first = region.mask.findIndex(code => code > 0);
    let last = region.mask.length - 1;
    while (last > first && !region.mask[last]) last--;
    if (first < 0) continue;
    for (const cell of [first, last, (first + last) >> 1]) {
      const x = region.x0 + (cell % region.width) - grid.x0;
      const y = region.y0 + Math.floor(cell / region.width) - grid.y0;
      const index = y * grid.width + x;
      field[index] = (layerIndex % 4) * 0.13;
      film.set([0.23, 0.14, 0.04, 0.08], index * 4);
    }
    layer.opacity = layerIndex % 2 ? 0.71 : 1;
  }
  const digest = () => {
    const hash = createHash('sha256');
    for (const overlay of [false, true])
      for (const model of ['alpha', 'pigment-km-v1'] as const) {
        const textures = atlas.compose(look, [0.61, 0.28, 0.49], [0.53, 0.16, 0.43], overlay, model);
        for (const data of Object.values(textures)) hash.update(data);
      }
    return hash.digest('hex');
  };
  const initial = digest();
  look.layers[0]!.visible = false;
  atlas.fields.get(look.layers[1]!.id)!.fill(0);
  atlas.materialFields.get(look.layers[1]!.id)!.fill(0);
  const updated = digest();
  atlas.reset();
  const cleared = digest();
  expect({ initial, updated, cleared }).toMatchSnapshot();
});
