import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { loadFace, type FaceId } from './anatomy-metrics';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { FaceMotionRig } from '../apps/web-studio/src/face-motion-rig';
import { prepareSkinBoundary, setSkinBoundary } from '../apps/web-studio/src/skin-boundary';
import { inOuterSkinDomain } from '../packages/domain/src/outer-skin';
import { sameBits } from './same-bits';
const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const key = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
  [a.getX(i), a.getY(i), a.getZ(i)].map(v => Math.round(v * 1e7)).join('/');
it('permet de fignoler sur le premier triangle de peau au-delà du bord frontal historique', async () => {
  const loaded = await loadFace('makeup-neutral', canonical);
  try {
    loaded.surface.setBoundaryAccess(true);
    const g = loaded.skin.geometry,
      p = g.getAttribute('position'),
      uv = g.getAttribute('uv1'),
      idx = g.index!;
    const known = new Map<string, { u: number; v: number }>();
    for (let i = 0; i < p.count; i++)
      if (uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)
        known.set(key(p, i), { u: uv.getX(i), v: 1 - uv.getY(i) });
    let candidate: number[] | undefined;
    for (let k = 0; k < idx.count; k += 3) {
      const ids = [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)];
      if (
        ids.every(i => uv.getX(i) < 0) &&
        ids.some(i => {
          const v = known.get(key(p, i));
          return v && v.v > 0.78 && v.u > 0.25 && v.u < 0.75;
        })
      ) {
        candidate = ids;
        break;
      }
    }
    expect(candidate).toBeDefined();
    const ids = candidate!,
      point = new THREE.Vector3();
    for (const i of ids) point.addScaledVector(loaded.skin.getVertexPosition(i, new THREE.Vector3()), 1 / 3);
    point.applyMatrix4(loaded.skin.matrixWorld);
    const hit = {
      object: loaded.skin,
      point,
      face: { a: ids[0]!, b: ids[1]!, c: ids[2]!, materialIndex: 0, normal: new THREE.Vector3(0, 0, 1) },
      distance: 0,
    } as THREE.Intersection;
    const picked = surfacePaintUV(hit, false);
    console.log('Frontier probe', { ids, point: point.toArray(), picked });
    expect(picked, 'Le pinceau ne doit plus s’arrêter sur la frontière polygonale du mapping').not.toBeNull();
    loaded.surface.setBoundaryAccess(false);
    expect(surfacePaintUV(hit, false)).toBeNull();
  } finally {
    loaded.surface.dispose();
  }
});

it.each(['makeup-neutral', 'ada', 'aera', 'aoi', 'asha', 'lani', 'tuya', 'vivian', 'zuri'])(
  '%s : préserve le mapping, les triangles mixtes de paupière et le crâne arrière',
  async id => {
    const loaded = await loadFace(id as FaceId, canonical);
    try {
      const directory = `apps/web-studio/public/assets/avatars/${id}/`;
      const meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8'));
      const rig = new FaceMotionRig(meta, Uint8Array.from(readFileSync(directory + meta.file)).buffer);
      rig.bind(loaded.skin, 'skin');
      rig.bindLidUV(loaded.skin);
      const g = loaded.skin.geometry,
        lid = g.getAttribute('lidUV'),
        original = Float32Array.from(lid.array);
      const uv = Float32Array.from(g.getAttribute('uv1').array);
      const mapping = prepareSkinBoundary(g);
      // skin-boundary-fade-v2 : seul le collier rendu du front change de validité et de coordonnées.
      const collar = new Set(mapping.foreheadCollar.ids);
      setSkinBoundary(g, true);
      let mixed = 0,
        validityChanged = 0,
        nonBoundaryChanged = 0,
        openedBack = 0;
      for (let t = 0; t < g.index!.count; t += 3) {
        const ids = [g.index!.getX(t), g.index!.getX(t + 1), g.index!.getX(t + 2)];
        const validity = ids.map(i => original[i * 4 + 2]!);
        if (Math.min(...validity) !== Math.max(...validity)) mixed++;
        if (ids.some(i => collar.has(i))) continue;
        // Le varying TSL binaire est calculé au sommet, puis interpolé comme l'ancien z.
        const barycentric = [0.2, 0.3, 0.5];
        const before = ids.reduce((v, i, n) => v + original[i * 4 + 2]! * barycentric[n]!, 0);
        const after = ids.reduce((v, i, n) => v + (lid.getZ(i) > 0.99999 ? 1 : 0) * barycentric[n]!, 0);
        if (before !== after) validityChanged++;
        const p = g.getAttribute('position');
        if (ids.every(i => p.getZ(i) < 0 && original[i * 4] === -2) && ids.every(i => mapping.coordinates.getX(i) >= 0))
          openedBack++;
      }
      const native = g.getAttribute('uv'),
        position = g.getAttribute('position');
      let collarFaults = 0;
      for (const i of collar) {
        const edge = [lid.getX(i), lid.getY(i)];
        const fromFace = mapping.source!.some(
          (_, k) =>
            k % 4 === 0 &&
            mapping.source![k + 2]! > 0.99999 &&
            mapping.source![k] === edge[0] &&
            mapping.source![k + 1] === edge[1],
        );
        if (
          original[i * 4 + 2] !== 0 ||
          lid.getZ(i) < 1 ||
          lid.getZ(i) > 2 ||
          position.getZ(i) < 0 ||
          inOuterSkinDomain(native.getX(i), native.getY(i)) ||
          !fromFace
        )
          collarFaults++;
      }
      expect(collar.size).toBeGreaterThan(100);
      expect(collarFaults).toBe(0);
      for (let i = 0; i < lid.count; i++) {
        if (collar.has(i)) continue;
        if (
          lid.getX(i) !== original[i * 4] ||
          lid.getY(i) !== original[i * 4 + 1] ||
          lid.getW(i) !== original[i * 4 + 3]
        )
          nonBoundaryChanged++;
      }
      expect(mixed).toBeGreaterThan(0);
      expect({ validityChanged, nonBoundaryChanged, openedBack }).toEqual({
        validityChanged: 0,
        nonBoundaryChanged: 0,
        openedBack: 0,
      });
      setSkinBoundary(g, false);
      expect(sameBits(Float32Array.from(lid.array), original)).toBe(true);
      expect(sameBits(Float32Array.from(g.getAttribute('uv1').array), uv)).toBe(true);
    } finally {
      loaded.surface.dispose();
    }
  },
);
