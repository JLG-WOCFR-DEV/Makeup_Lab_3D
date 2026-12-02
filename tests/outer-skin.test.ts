import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { loadNeckMapping } from '../apps/web-studio/src/neck-mapping';
import { surfacePaintPoint, surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import {
  createStudyLook,
  deferredLayersLook,
  cosmeticSurfaceLook,
  withProductLayers,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { OUTER_SKIN, outerSkinUV, outerSkinLook, allowsPaintRegion } from '../packages/domain/src/outer-skin';
import { applicationKit } from '../apps/web-studio/src/kit';
import { parseCanonicalOBJ, regionCode, buildMask, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';
import { WIDE_REGION_CELLS } from '../packages/domain/src/layer-allocation';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
it('réserve seulement des cellules libres et conserve les tuiles des régions existantes', () => {
  const before = buildMask(face, 1024, 'p1-regions-v5'),
    after = buildMask(face, 1024, 'p1-regions-v6');
  let added = 0,
    changed = 0;
  for (let i = 0; i < after.length; i++)
    if (before[i] !== after[i]) {
      if (before[i] === 0 && after[i] === regionCode('outerSkin')) added++;
      else changed++;
    }
  expect(changed).toBe(0);
  expect(added).toBe(128 * 128);
  const grid = regionGrid(face, 'p1-regions-v6', 'outerSkin', 2048);
  expect(grid.width * grid.height).toBe(WIDE_REGION_CELLS.outerSkin);
});

it('archive et rejoue un véritable dépôt sur la peau périphérique, avec un produit de peau uniquement', async () => {
  const [skin, lip] = applicationKit(['blush-rose', 'rouge-nude']);
  const old = cosmeticSurfaceLook(deferredLayersLook(createStudyLook([skin!, lip!])));
  const look = withProductLayers(outerSkinLook(old), skin!, ['outerSkin']);
  expect(old.atlas.regionMaskVersion).toBe('p1-regions-v5');
  expect(look.products).toEqual(old.products);
  expect(allowsPaintRegion(lip!, 'outerSkin')).toBe(false);
  const layer = look.layers[0]!;
  const stroke: BrushStroke = {
    id: 'peripherie',
    mode: 'deposit',
    layerId: layer.id,
    applicator: 'soft-brush',
    radiusUV: 0.007,
    load: 0.65,
    seed: 321,
    samples: [
      {
        uv: { u: OUTER_SKIN.u0 + 0.1, v: OUTER_SKIN.v0 + 0.08 },
        pressure: 0.8,
        angleRad: 0,
        tMs: 0,
        simulationTick: 0,
      },
    ],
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
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.18.0' }))).toThrow();
  expect(() => parseLook(JSON.stringify({ ...look, atlas: old.atlas }))).toThrow();
  expect(() => parseLook(JSON.stringify({ ...look, atlasDensity: { model: 'atlas-density-v3' } }))).toThrow();
  expect(() =>
    parseLook(JSON.stringify({ ...look, products: [{ ...skin, allowedRegions: ['outerSkin'] }, lip] })),
  ).toThrow();
  const imported = parseLook(JSON.stringify(look));
  expect(look.atlas.regionMaskVersion).toBe('p1-regions-v7');
  const version = look.atlas.regionMaskVersion as 'p1-regions-v7';
  const size = 1024,
    atlas = new PaintAtlas(size, buildMask(face, size, version), (region, res) =>
      regionGrid(face, version, region, res),
    );
  atlas.configureSimulation(imported);
  atlas.applyStroke(stroke, skin!, layer);
  const checkpoint = atlas.checkpoint(imported);
  expect(checkpoint.material.some(value => value > 0)).toBe(true);
  const restored = await decodeProject(
    await encodeProject({ look: imported, maskSha256: await sha256(atlas.mask), checkpoint }),
  );
  expect(restored.look).toEqual(imported);
  expect(sameBits(restored.checkpoint.material, checkpoint.material)).toBe(true);
  expect(() => parseLook(JSON.stringify({ ...look, layers: [{ ...layer, productId: lip!.id }] }))).toThrow();
});

// UV0 de référence relevés sur les deux lobes, sous la nuque antérieure et sur la mâchoire du Neutre.
const probes = [
  [0.837, 0.527],
  [0.166, 0.528],
  [0.5, 0.926],
  [0.767, 0.611],
] as const;
it.each(METAHUMAN_FACES)(
  '$label retrouve les mêmes surfaces depuis le look et depuis le triangle touché',
  async ({ id }) => {
    const folder = `apps/web-studio/public/assets/avatars/${id}/`;
    const manifest = JSON.parse(await readFile(folder + 'manifest.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(await readFile(folder + manifest.geometry)).buffer,
      '',
    );
    const meshes: THREE.Mesh[] = [];
    scene.traverse(obj => {
      if (obj instanceof THREE.Mesh && (obj.material as THREE.Material).userData.makeupSurface === 'skin')
        meshes.push(obj);
    });
    const mesh = meshes[0]!;
    vi.stubGlobal('fetch', async (path: string) => new Response(Uint8Array.from(await readFile(path))));
    try {
      await loadNeckMapping(mesh, folder, manifest.sha256);
      scene.updateMatrixWorld(true);
      const index = mesh.geometry.index!,
        native = mesh.geometry.getAttribute('uv');
      for (const [u, v] of probes) {
        const point = outerSkinUV(u, v)!;
        expect(surfacePaintPoint(mesh, point, false)).toBeNull();
        mesh.geometry.userData.outerSkinAccess = true;
        const world = surfacePaintPoint(mesh, point, false);
        expect(world).not.toBeNull();
        // Repérer le triangle du dépliage contenant le point : l’intersection réelle y utilise
        // les sommets du GLB de cet avatar, y compris leurs indices propres aux coutures.
        const a = new THREE.Vector3(),
          b = new THREE.Vector3(),
          c = new THREE.Vector3(),
          sample = new THREE.Vector3(u, v, 0),
          weights = new THREE.Vector3();
        let read = null;
        for (let offset = 0; offset < index.count && !read; offset += 3) {
          const ia = index.getX(offset),
            ib = index.getX(offset + 1),
            ic = index.getX(offset + 2);
          a.set(native.getX(ia), native.getY(ia), 0);
          b.set(native.getX(ib), native.getY(ib), 0);
          c.set(native.getX(ic), native.getY(ic), 0);
          if (!THREE.Triangle.getBarycoord(sample, a, b, c, weights) || Math.min(weights.x, weights.y, weights.z) < 0)
            continue;
          read = surfacePaintUV(
            {
              object: mesh,
              distance: 0,
              point: world!,
              uv: new THREE.Vector2(u, v),
              face: { a: ia, b: ib, c: ic, normal: new THREE.Vector3(), materialIndex: 0 },
            },
            false,
          );
        }
        expect(read?.u).toBeCloseTo(point.u, 5);
        expect(read?.v).toBeCloseTo(point.v, 5);
        mesh.geometry.userData.outerSkinAccess = false;
      }
    } finally {
      vi.unstubAllGlobals();
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
  },
);
