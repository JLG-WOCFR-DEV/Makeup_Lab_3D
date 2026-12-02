import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  cellTable,
  createStudyLook,
  deferredLayersLook,
  paintMappingLook,
  withProductLayers,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { buildMask, parseCanonicalOBJ, regionAt, regionCode, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { applicationKit } from '../apps/web-studio/src/kit';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const version = 'p1-regions-v9';
it('dépose du carmin sur les deux commissures et préserve l’ouverture centrale', () => {
  const [lipstick, blush] = applicationKit(['lipstick-carmin', 'blush-rose']);
  const fresh = wideBrowsLook(deferredLayersLook(createStudyLook([lipstick!, blush!])));
  const look = parseLook(JSON.stringify(withProductLayers(paintMappingLook(fresh, version), lipstick!, ['upperLip'])));
  expect(look.atlas.regionMaskVersion).toBe(version);
  const old = buildMask(face, 1024, 'p1-regions-v8');
  const mask = buildMask(face, 1024, version);
  const code = regionCode('upperLip');
  let gained = 0,
    unexpected = 0;
  for (let i = 0; i < old.length; i++) {
    if (mask[i] === old[i]) continue;
    if (old[i] === 0 && mask[i] === code) gained++;
    else unexpected++;
  }
  expect(unexpected).toBe(0);
  expect(gained).toBeGreaterThan(100);
  expect(regionAt(face, { u: 0.5, v: 0.306 }, version)).toBeNull();
  const atlas = new PaintAtlas(1024, mask, (region, resolution) => regionGrid(face, version, region, resolution));
  atlas.configureSimulation(look);
  const layer = look.layers.find(l => l.region === 'upperLip')!;
  const grid = atlas.gridOf(layer.id);
  expect(cellTable(look).upperLip).toBe(grid.width * grid.height);
  for (const u of [0.414, 0.435, 0.565, 0.586]) {
    const uv = { u, v: 0.306 };
    expect(regionAt(face, uv, 'p1-regions-v8')).toBeNull();
    expect(regionAt(face, uv, version)).toBe('upperLip');
    const stroke: BrushStroke = {
      id: String(u),
      layerId: layer.id,
      mode: 'deposit',
      applicator: 'precision-tip',
      radiusUV: 0.004,
      load: 0.65,
      seed: 1,
      transfer: { model: 'finite-brush-v1', flow: 1 },
      material: { model: 'surface-film-v1' },
      samples: [{ uv, pressure: 1, angleRad: 0, tMs: 0, simulationTick: 0 }],
    };
    atlas.applyStroke(stroke, lipstick!, layer);
    const x = Math.floor(u * grid.resolution) - grid.x0;
    const y = Math.floor((1 - uv.v) * grid.resolution) - grid.y0;
    expect(atlas.materialFields.get(layer.id)![(y * grid.width + x) * 4]).toBeGreaterThan(0);
  }
});
