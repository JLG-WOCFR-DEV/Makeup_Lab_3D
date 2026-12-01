import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { sameBits } from './same-bits';
import { DEFAULT_EYELASHES, EYELASH_STYLES } from '../apps/web-studio/src/eyelash-styles';

function turns(geometry: THREE.BufferGeometry, sections: number, sides: number) {
  const p = geometry.getAttribute('position'),
    stride = (sections + 1) * sides;
  const worst: { strand: number; ring: number; angle: number }[] = [];
  for (let start = 0; start < p.count; start += stride) {
    const centres = Array.from({ length: sections + 1 }, (_, ring) => {
      const sum = new THREE.Vector3();
      for (let side = 0; side < sides; side++)
        sum.add(new THREE.Vector3().fromBufferAttribute(p, start + ring * sides + side));
      return sum.divideScalar(sides);
    });
    for (let ring = 1; ring < sections; ring++) {
      const a = centres[ring]!.clone().sub(centres[ring - 1]!),
        b = centres[ring + 1]!.clone().sub(centres[ring]!);
      if (a.lengthSq() < 1e-16 || b.lengthSq() < 1e-16) continue;
      const angle = (a.angleTo(b) * 180) / Math.PI;
      if (angle > 70) worst.push({ strand: start / stride, ring, angle });
    }
  }
  return worst.sort((a, b) => b.angle - a.angle);
}
it.each(METAHUMAN_FACES)('$id : les cils restent continus aux trois courbures', async ({ id }) => {
  const directory = `apps/web-studio/public/assets/avatars/${id}/`;
  const meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  scene.traverse(object => {
    if (object instanceof THREE.Mesh) meshes.push(object);
  });
  const issues: unknown[] = [];
  for (const mesh of meshes) {
    bindLashMakeupUV(mesh);
    for (const style of EYELASH_STYLES)
      for (const curl of [0, 1, 2]) {
        const geometry = buildEyelashFibres(mesh, undefined, { ...DEFAULT_EYELASHES, style: style.id, curl });
        const folds = turns(geometry, EYELASH_FIBRES.sections, EYELASH_FIBRES.sides);
        if (folds.length) issues.push({ style: style.id, curl, count: folds.length, worst: folds.slice(0, 4) });
        geometry.dispose();
      }
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  expect(issues).toEqual([]);
});

it('courbure seule : cils droits à zéro, racines et UV préservés', async () => {
  const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
  const meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  let mesh!: THREE.Mesh;
  scene.traverse(object => {
    if (object instanceof THREE.Mesh) mesh = object;
  });
  bindLashMakeupUV(mesh);
  const baseline = buildEyelashFibres(mesh),
    stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
  const centres = (geometry: THREE.BufferGeometry) => {
    const p = geometry.getAttribute('position');
    return Array.from({ length: p.count / stride }, (_, f) =>
      Array.from({ length: EYELASH_FIBRES.sections + 1 }, (_, r) => {
        const point = new THREE.Vector3();
        for (let side = 0; side < 3; side++)
          point.add(new THREE.Vector3().fromBufferAttribute(p, f * stride + r * 3 + side));
        return point.divideScalar(3);
      }),
    );
  };
  const neutral = centres(baseline),
    scale = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x;
  let rootError = 0,
    straightError = 0,
    difference = 0,
    lengthError = 0;
  for (const curl of [0, 2]) {
    const geometry = buildEyelashFibres(mesh, undefined, { ...DEFAULT_EYELASHES, curl }),
      curved = centres(geometry);
    for (let f = 0; f < curved.length; f++) {
      const points = curved[f]!,
        original = neutral[f]!;
      rootError = Math.max(rootError, points[0]!.distanceTo(original[0]!) * scale);
      difference = Math.max(difference, points.at(-1)!.distanceTo(original.at(-1)!) * scale);
      for (let j = 1; j < points.length; j++)
        lengthError = Math.max(
          lengthError,
          Math.abs(points[j]!.distanceTo(points[j - 1]!) / original[j]!.distanceTo(original[j - 1]!) - 1),
        );
      if (curl === 0) {
        const axis = points.at(-1)!.clone().sub(points[0]!).normalize();
        for (const point of points)
          straightError = Math.max(straightError, point.clone().sub(points[0]!).cross(axis).length() * scale);
      }
    }
    expect(sameBits(geometry.getAttribute('makeupUV').array, baseline.getAttribute('makeupUV').array)).toBe(true);
    geometry.dispose();
  }
  expect(rootError).toBeLessThan(2e-7);
  expect(straightError).toBeLessThan(2e-7);
  expect(difference).toBeGreaterThan(0.001);
  expect(lengthError).toBeLessThan(0.001);
  baseline.dispose();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});
