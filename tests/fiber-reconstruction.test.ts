import * as THREE from 'three/webgpu';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { FiberReconstruction, loadFiberReconstructionKernel } from '../apps/web-studio/src/fiber-reconstruction';
import { sameBits } from './same-bits';

// Le noyau est chargé à la demande (hors du JS initial) : l'attendre avant de comparer les backends.
beforeAll(() => loadFiberReconstructionKernel());

function fixture(count = 96, tangent = true) {
  const position = Float32Array.from({ length: count * 3 }, (_, i) => Math.sin(i * 0.37) * 0.03);
  const normal = Float32Array.from({ length: count * 3 }, (_, i) => Math.cos(i * 0.23));
  const source = {
    position,
    normal,
    ...(tangent
      ? {
          tangent: Float32Array.from({ length: count * 4 }, (_, i) =>
            i % 4 === 3 ? (Math.floor(i / 4) % 2 ? -1 : 1) : Math.sin(i * 0.13),
          ),
        }
      : {}),
  };
  const clone = () => ({
    position: position.slice(),
    normal: normal.slice(),
    ...(source.tangent ? { tangent: source.tangent.slice() } : {}),
  });
  const target = clone(),
    reference = clone(),
    geometry = new THREE.BufferGeometry(),
    expectedGeometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(target.position, 3));
  expectedGeometry.setAttribute('position', new THREE.BufferAttribute(reference.position, 3));
  const toRoot = new THREE.Matrix4().compose(
      new THREE.Vector3(0.12, -0.07, 0.31),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, -0.3, 0.7)),
      new THREE.Vector3(1.1, 0.8, 1.3),
    ),
    toLocal = toRoot.clone().invert();
  const transform = {
    toRoot,
    toLocal,
    normalToRoot: new THREE.Matrix3().getNormalMatrix(toRoot),
    normalToLocal: new THREE.Matrix3().getNormalMatrix(toLocal),
  };
  const sections = Array.from({ length: Math.floor(count / 4) }, (_, j) =>
    Array.from({ length: 4 }, (_, k) => j * 4 + k),
  );
  return { source, target, reference, geometry, expectedGeometry, transform, sections };
}
const bounds = (geometry: THREE.BufferGeometry) =>
  new Float64Array([
    ...geometry.boundingBox!.min.toArray(),
    ...geometry.boundingBox!.max.toArray(),
    ...geometry.boundingSphere!.center.toArray(),
    geometry.boundingSphere!.radius,
  ]);
afterEach(() => vi.unstubAllGlobals());

it.each([false, true])('reconstruction exacte des sommets et bornes, tangentes=%s', tangent => {
  // Plusieurs tailles successives contrôlent aussi l'agrandissement de l'arène WASM.
  for (const count of [12, 16384, 96]) {
    const f = fixture(count, tangent),
      reconstruction = new FiberReconstruction(f.sections);
    const point = new THREE.Vector3(),
      normal = new THREE.Vector3();
    for (let j = 1; j < f.sections.length; j += 2) {
      const original = new THREE.Vector3(0.02, 0.03, -0.01),
        current = original.clone().add(new THREE.Vector3(j * 0.00001, -0.002, 0.001));
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 2, 3).normalize(), j * 0.017);
      reconstruction.section(j, original, current, q);
      for (const id of f.sections[j]!) {
        point
          .fromArray(f.source.position, id * 3)
          .applyMatrix4(f.transform.toRoot)
          .sub(original)
          .applyQuaternion(q)
          .add(current)
          .applyMatrix4(f.transform.toLocal)
          .toArray(f.reference.position, id * 3);
        normal
          .fromArray(f.source.normal, id * 3)
          .applyMatrix3(f.transform.normalToRoot)
          .applyQuaternion(q)
          .applyMatrix3(f.transform.normalToLocal)
          .normalize()
          .toArray(f.reference.normal, id * 3);
        if (f.source.tangent && f.reference.tangent) {
          normal
            .fromArray(f.source.tangent, id * 4)
            .transformDirection(f.transform.toRoot)
            .applyQuaternion(q)
            .transformDirection(f.transform.toLocal)
            .toArray(f.reference.tangent, id * 4);
          f.target.tangent![id * 4 + 3] = 123;
        }
      }
    }
    f.expectedGeometry.computeBoundingBox();
    f.expectedGeometry.computeBoundingSphere();
    expect(reconstruction.apply(f.source, f.target, f.transform, 'auto', f.geometry)).toBe('wasm');
    expect(sameBits(f.target.position, f.reference.position)).toBe(true);
    expect(sameBits(f.target.normal, f.reference.normal)).toBe(true);
    if (f.target.tangent && f.reference.tangent) expect(sameBits(f.target.tangent, f.reference.tangent)).toBe(true);
    expect(sameBits(bounds(f.geometry), bounds(f.expectedGeometry))).toBe(true);
    // Aucun ancien transform ne doit contaminer une pose sans section active.
    reconstruction.begin();
    f.target.position.set(f.source.position);
    f.target.normal.set(f.source.normal);
    reconstruction.apply(f.source, f.target, f.transform, 'auto', f.geometry);
    expect(sameBits(f.target.position, f.source.position)).toBe(true);
    expect(sameBits(f.target.normal, f.source.normal)).toBe(true);
    f.geometry.dispose();
    f.expectedGeometry.dispose();
  }
});

it('une géométrie vide conserve les bornes vides Three.js', () => {
  const f = fixture(0),
    reconstruction = new FiberReconstruction([]);
  f.expectedGeometry.computeBoundingBox();
  f.expectedGeometry.computeBoundingSphere();
  reconstruction.apply(f.source, f.target, f.transform, 'auto', f.geometry);
  expect(sameBits(bounds(f.geometry), bounds(f.expectedGeometry))).toBe(true);
});

it('les bornes avec morph targets gardent le calcul complet Three.js', () => {
  const f = fixture(),
    reconstruction = new FiberReconstruction(f.sections);
  const morph = Float32Array.from(f.source.position, value => value + 0.2);
  for (const geometry of [f.geometry, f.expectedGeometry])
    geometry.morphAttributes.position = [new THREE.BufferAttribute(morph, 3)];
  f.expectedGeometry.computeBoundingBox();
  f.expectedGeometry.computeBoundingSphere();
  expect(reconstruction.apply(f.source, f.target, f.transform, 'auto', f.geometry)).toBe('js');
  expect(sameBits(bounds(f.geometry), bounds(f.expectedGeometry))).toBe(true);
  expect(sameBits(f.target.position, f.source.position)).toBe(true);
});

it('le repli JS reste exact si WebAssembly est refusé', async () => {
  const f = fixture(),
    reconstruction = new FiberReconstruction(f.sections),
    original = new THREE.Vector3(),
    current = new THREE.Vector3(0.02, -0.01, 0.03),
    q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.2);
  reconstruction.section(1, original, current, q);
  reconstruction.apply(f.source, f.reference, f.transform, 'reference', f.expectedGeometry);
  vi.resetModules();
  vi.stubGlobal('WebAssembly', undefined);
  const { FiberReconstruction: Fallback } = await import('../apps/web-studio/src/fiber-reconstruction');
  const fallback = new Fallback(f.sections);
  fallback.section(1, original, current, q);
  expect(fallback.apply(f.source, f.target, f.transform, 'auto', f.geometry)).toBe('js');
  expect(sameBits(f.target.position, f.reference.position)).toBe(true);
  expect(sameBits(f.target.normal, f.reference.normal)).toBe(true);
  expect(sameBits(f.target.tangent!, f.reference.tangent!)).toBe(true);
  expect(sameBits(bounds(f.geometry), bounds(f.expectedGeometry))).toBe(true);
});
