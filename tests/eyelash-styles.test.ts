import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import {
  DEFAULT_EYELASHES,
  DEFAULT_EYELASH_ROW,
  EYELASH_STYLES,
  eyelashSettings,
} from '../apps/web-studio/src/eyelash-styles';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { sameBits } from './same-bits';

async function source(id: string) {
  const directory = `apps/web-studio/public/assets/avatars/${id}/`,
    meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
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
  return mesh;
}
it('borne les préférences absentes, corrompues ou hors plage', () => {
  const both = (patch = {}) => ({
    upper: { style: 'natural', color: 'native', colorIntensity: 1, ...DEFAULT_EYELASH_ROW, ...patch },
    lower: { style: 'natural', color: 'native', colorIntensity: 1, ...DEFAULT_EYELASH_ROW, ...patch },
  });
  expect(eyelashSettings()).toEqual(both());
  expect(eyelashSettings({ length: NaN, thickness: Infinity, density: -8 })).toEqual(both({ density: 0.5 }));
  expect(eyelashSettings({ length: 8, thickness: 0.1 })).toEqual(both({ length: 1.5, thickness: 0.6 }));
});
it.each(METAHUMAN_FACES)('$id : six silhouettes finies, densité monotone, sources préservées', async ({ id }) => {
  const mesh = await source(id),
    original = Float32Array.from(mesh.geometry.getAttribute('position').array);
  const counts: Record<string, number> = {};
  let invalid = 0,
    maxCount = 0;
  for (const style of EYELASH_STYLES) {
    const settings = { ...DEFAULT_EYELASHES, style: style.id };
    const normal = buildEyelashFibres(mesh, undefined, settings);
    const sparse = buildEyelashFibres(mesh, undefined, { ...settings, density: 0.5 });
    const dense = buildEyelashFibres(mesh, undefined, { ...settings, density: 1.8, length: 1.5, thickness: 1.6 });
    counts[style.id] = normal.userData.eyelashes.count;
    expect(sparse.userData.eyelashes.count).toBeLessThan(normal.userData.eyelashes.count);
    expect(dense.userData.eyelashes.count).toBeGreaterThan(normal.userData.eyelashes.count);
    maxCount = Math.max(maxCount, dense.userData.eyelashes.count);
    for (const geometry of [normal, sparse, dense]) {
      const p = geometry.getAttribute('position'),
        uv = geometry.getAttribute('makeupUV');
      for (let i = 0; i < p.count; i++)
        if (
          ![p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite) ||
          uv.getX(i) < 0.8 ||
          uv.getX(i) > 0.98 ||
          uv.getY(i) < 0.01 ||
          uv.getY(i) > 0.14
        )
          invalid++;
      geometry.dispose();
    }
  }
  expect(invalid).toBe(0);
  expect(maxCount).toBeLessThan(1000);
  const baseline = buildEyelashFibres(mesh);
  expect(counts.natural).toBe(baseline.userData.eyelashes.count);
  baseline.dispose();
  expect(counts.volume).toBeGreaterThan(counts.wispy!);
  expect(counts.full).toBeGreaterThan(counts.natural!);
  expect(sameBits(original, mesh.geometry.getAttribute('position').array)).toBe(true);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});
it('longueur et épaisseur indépendantes : racines fixes et adresse du mascara identique', async () => {
  const mesh = await source('makeup-neutral'),
    base = buildEyelashFibres(mesh);
  const long = buildEyelashFibres(mesh, undefined, { ...DEFAULT_EYELASHES, length: 1.5 });
  const thick = buildEyelashFibres(mesh, undefined, { ...DEFAULT_EYELASHES, thickness: 1.6 });
  const p = base.getAttribute('position'),
    l = long.getAttribute('position'),
    d = thick.getAttribute('position');
  const stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
  const centre = (a: typeof p, offset: number) =>
    new THREE.Vector3()
      .fromBufferAttribute(a, offset)
      .add(new THREE.Vector3().fromBufferAttribute(a, offset + 1))
      .add(new THREE.Vector3().fromBufferAttribute(a, offset + 2))
      .multiplyScalar(1 / 3);
  let rootError = 0,
    lengthError = 0,
    thicknessError = 0;
  for (let i = 0; i < p.count; i += stride) {
    const root = centre(p, i),
      end = i + stride - 3;
    rootError = Math.max(rootError, root.distanceTo(centre(l, i)), root.distanceTo(centre(d, i)));
    lengthError = Math.max(
      lengthError,
      Math.abs(centre(l, end).distanceTo(centre(l, i)) / centre(p, end).distanceTo(root) - 1.5),
    );
    const width = (a: typeof p) =>
      new THREE.Vector3().fromBufferAttribute(a, i).distanceTo(new THREE.Vector3().fromBufferAttribute(a, i + 1));
    thicknessError = Math.max(thicknessError, Math.abs(width(d) / width(p) - 1.6));
  }
  // Coordonnées sources en cm : erreur du centroïde Float32 inférieure à 0,2 µm dans le monde.
  const scale = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x;
  expect(rootError * scale).toBeLessThan(0.0000002);
  expect(lengthError).toBeLessThan(0.0001);
  expect(thicknessError).toBeLessThan(0.004);
  expect(sameBits(base.getAttribute('makeupUV').array, long.getAttribute('makeupUV').array)).toBe(true);
  expect(sameBits(base.getAttribute('makeupUV').array, thick.getAttribute('makeupUV').array)).toBe(true);
  for (const geometry of [base, long, thick, mesh.geometry]) geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});
