import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CATALOG, createStudyLook, kitFrom } from '../packages/domain/src';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { BROW_COSMETICS, browGelCoverage } from '../packages/paint-engine/src/brow-cosmetics';
import { sameBits } from './same-bits';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

it('conserve la peau au bit près, lit le liant et compose les gels sans dépendre du véhicule ou du registre', () => {
  const look = createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent'])),
    size = 64;
  const atlas = new PaintAtlas(size, buildMask(face, size, 'p1-regions-v3'), (region, resolution) =>
    regionGrid(face, 'p1-regions-v3', region, resolution),
  );
  atlas.configureSimulation(look);
  const empty = atlas.compose(look, undefined, undefined, true);
  const base = { color: empty.color.slice(), surface: empty.surface.slice(), transmit: empty.transmit.slice() };
  const layer = look.layers[0]!,
    g = atlas.gridOf(layer.id),
    count = g.width * g.height;
  const film = new Float32Array(count * 4);
  let i = g.mask.findIndex(code => code !== 0);
  if (i < 0) throw new Error('Région sourcil vide.');
  for (let j = 0; j < count; j++)
    if (g.mask[j]) {
      film[j * 4 + 1] = 0.2;
      film[j * 4 + 2] = 0.9;
      film[j * 4 + 3] = 400;
    }
  atlas.materialFields.set(layer.id, film);
  const composed = atlas.compose(look, undefined, undefined, true),
    gel = composed.brows.slice();
  expect(sameBits(composed.color, base.color)).toBe(true);
  expect(sameBits(composed.surface, base.surface)).toBe(true);
  expect(sameBits(composed.transmit, base.transmit)).toBe(true);
  expect(gel.some((value, j) => j % 4 === 0 && value > 0)).toBe(true);
  for (let j = 0; j < count; j++) {
    film[j * 4 + 2] = 0;
    film[j * 4 + 3] = 0;
  }
  expect(sameBits(atlas.compose(look).brows, gel)).toBe(true);
  layer.opacity = 0.5;
  const half = atlas.compose(look).brows.slice();
  expect(Math.max(...half.filter((_, j) => j % 4 === 0))).toBe(Math.round(browGelCoverage(0, 0.2, 0.5) * 255));
  layer.visible = false;
  expect(atlas.compose(look).brows.every((value, j) => j % 4 === 3 || value === 0)).toBe(true);
  expect(BROW_COSMETICS.model).toBe('brow-cosmetics-v1');
});
