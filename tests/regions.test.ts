import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ATLAS,
  ATLAS_V2,
  CATALOG,
  PRODUCTS,
  createPickupLook,
  createStudyLook,
  kitFrom,
  type BrushStroke,
  type DensityLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import {
  MASK_VERSIONS,
  REGION_IDS,
  buildMask,
  landmarkUV,
  parseCanonicalOBJ,
  regionAt,
  regionClassifier,
  regionCode,
  regionGrid,
} from '../packages/face-canonical/src/model';
import { buildPaintLayout } from '../packages/paint-engine/src/layout';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 1024,
  v1 = buildMask(face, size),
  v2 = buildMask(face, size, 'p1-regions-v2');
const count = (mask: Uint8Array, code: number) => mask.reduce((n, value) => n + (value === code ? 1 : 0), 0);
const centroid = (ids: number[]) =>
  ids
    .map(id => landmarkUV(face, id))
    .reduce((a, p) => ({ u: a.u + p.u / ids.length, v: a.v + p.v / ids.length }), { u: 0, v: 0 });

describe('p1-regions-v2 : paupières et teint', () => {
  it('garde les quatre régions historiques à l’identique et n’ajoute qu’ailleurs', () => {
    expect(REGION_IDS.slice(0, 4)).toEqual(MASK_VERSIONS['p0-polygons-v1'].regions);
    let changed = 0,
      invalid = 0;
    for (let i = 0; i < v1.length; i++) {
      if (v1[i] && v2[i] !== v1[i]) changed++;
      if (!v1[i] && ![0, 5, 6, 7].includes(v2[i]!)) invalid++;
    }
    expect({ changed, invalid }).toEqual({ changed: 0, invalid: 0 });
    expect(buildPaintLayout(size, v2, createPickupLook().layers)).toEqual(
      buildPaintLayout(size, v1, createPickupLook().layers),
    );
  });

  it('classe par lignes exactement comme le test point par point', () => {
    for (const version of ['p0-polygons-v1', 'p1-regions-v2'] as const) {
      const fast = buildMask(face, 256, version),
        classify = regionClassifier(face, version),
        slow = new Uint8Array(256 * 256);
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 256; x++) {
          const region = classify({ u: (x + 0.5) / 256, v: 1 - (y + 0.5) / 256 });
          if (region) slow[y * 256 + x] = regionCode(region);
        }
      expect(Buffer.from(fast).equals(Buffer.from(slow)), version).toBe(true);
    }
    const grid = regionGrid(face, 'p1-regions-v2', 'rightEyelid', 512),
      full = buildMask(face, 512, 'p1-regions-v2');
    let mismatch = 0;
    for (let y = 0; y < grid.height; y++)
      for (let x = 0; x < grid.width; x++) {
        const expected =
          full[(grid.y0 + y) * 512 + grid.x0 + x] === regionCode('rightEyelid') ? regionCode('rightEyelid') : 0;
        if (grid.mask[y * grid.width + x] !== expected) mismatch++;
      }
    expect(mismatch).toBe(0);
  });

  it('dessine deux paupières symétriques et un teint percé aux yeux et à la bouche', () => {
    const right = count(v2, regionCode('rightEyelid')),
      left = count(v2, regionCode('leftEyelid'));
    expect(right).toBeGreaterThan(500);
    expect(Math.abs(right - left) / right).toBeLessThan(0.05);
    expect(count(v2, regionCode('faceSkin'))).toBeGreaterThan(size * size * 0.3);
    expect(count(v1, 5) + count(v1, 6) + count(v1, 7)).toBe(0);
    // Pupils and the mouth opening are holes; the forehead is face skin.
    expect(regionAt(face, centroid([33, 133, 159, 145]), 'p1-regions-v2')).toBeNull();
    expect(regionAt(face, centroid([263, 362, 386, 374]), 'p1-regions-v2')).toBeNull();
    expect(regionAt(face, centroid([13, 14, 78, 308]), 'p1-regions-v2')).toBeNull();
    expect(regionAt(face, landmarkUV(face, 151), 'p1-regions-v2')).toBe('faceSkin');
    expect(regionAt(face, centroid([159, 158, 52, 65]), 'p1-regions-v2')).toBe('rightEyelid');
    expect(regionAt(face, centroid([159, 158, 52, 65]))).toBeNull();
  });

  it('versionne les études : v0.7 sur ATLAS_V2 et atlas adaptatif seulement quand la trousse l’exige', async () => {
    const historical = createStudyLook(PRODUCTS);
    expect(historical.schemaVersion).toBe('0.4.0');
    expect(historical.atlas).toEqual(ATLAS);
    const look = createStudyLook(kitFrom(CATALOG, ['fond-teint-clair', 'fard-bronze', 'blush-rose'])) as DensityLook;
    expect(look.schemaVersion).toBe('0.7.0');
    expect(look.atlas).toEqual(ATLAS_V2);
    expect(look.atlasDensity).toEqual({ model: 'atlas-density-v1' });
    expect(look.toolCleanEvents).toEqual([]);
    expect(look.layers.map(layer => layer.region)).toContain('faceSkin');

    // Painting and archive on the eyelids only: face skin is painted in the catalog test, its tile is large.
    const lids = createStudyLook(kitFrom(CATALOG, ['fard-bronze'])) as DensityLook;
    const right = lids.layers.find(layer => layer.region === 'rightEyelid')!,
      left = lids.layers.find(layer => layer.region === 'leftEyelid')!;
    const at = { [right.id]: centroid([159, 158, 52, 65]), [left.id]: centroid([386, 385, 282, 295]) };
    lids.strokes.push(
      ...[right, left].map((layer, n): BrushStroke => ({
        id: `regions-${n}`,
        layerId: layer.id,
        mode: 'deposit',
        radiusUV: 0.015,
        load: 0.65,
        seed: 7 + n,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v1', flow: 1 },
        samples: [0, 1].map(i => ({
          uv: { u: at[layer.id]!.u + i * 0.004, v: at[layer.id]!.v },
          pressure: 0.7,
          angleRad: 0,
          tMs: i * 30,
          simulationTick: 0,
        })),
      })),
    );
    lids.simulation.tick = 90;
    const parsed = parseLook(JSON.stringify(lids)),
      atlas = new PaintAtlas(size, v2, (region, resolution) => regionGrid(face, 'p1-regions-v2', region, resolution));
    atlas.configureSimulation(parsed);
    await replayFilmTimelineAsync(parsed, atlas, async () => {});
    for (const layer of [right, left])
      expect(
        atlas.materialFields.get(layer.id)?.some(value => value > 0),
        layer.id,
      ).toBe(true);

    // A v0.6 project round-trips with the v2 mask hash; the v1 mask is a different anatomy.
    const checkpoint = atlas.checkpoint(parsed),
      maskSha256 = await sha256(v2);
    expect(maskSha256).not.toBe(await sha256(v1));
    const decoded = await decodeProject(await encodeProject({ look: parsed, checkpoint, maskSha256 }));
    expect(decoded.look.schemaVersion).toBe('0.7.0');
    expect(decoded.maskSha256).toBe(maskSha256);
    expect(sameBits(decoded.checkpoint.material, checkpoint.material)).toBe(true);
  });

  it('refuse les nouvelles régions avant v0.6 et un atlas v0.7 sur l’ancien masque', () => {
    const old = createPickupLook(kitFrom(CATALOG, ['fard-taupe']));
    expect(() => parseLook(JSON.stringify(old))).toThrow();
    const wrongAtlas = createStudyLook(kitFrom(CATALOG, ['fard-taupe']));
    wrongAtlas.atlas = { ...ATLAS };
    expect(() => parseLook(JSON.stringify(wrongAtlas))).toThrow();
  });
});
