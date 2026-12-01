import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { deformFaceBuffers } from '../apps/web-studio/src/face-shape-kernel';
import { updateMorphBounds, reserveMorphBounds } from '../apps/web-studio/src/morph-bounds';
import { FaceShape } from '../apps/web-studio/src/face-shape';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { sameBits } from './same-bits';

it('reproduit au bit près le chemin vectoriel des Jacobiennes, y compris les repères transformés', () => {
  let seed = 42;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32 - 0.5;
  };
  const count = 257,
    base = {
      position: Float32Array.from({ length: count * 3 }, random),
      normal: Float32Array.from({ length: count * 3 }, random),
      tangent: Float32Array.from({ length: count * 4 }, random),
      fields: Array.from({ length: 26 }, () => Float32Array.from({ length: count * 12 }, () => random() * 0.04)),
    };
  const active = base.fields.map((_, index) => ({ index, weight: random() * 2 }));
  const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(0.3, -0.7, 0.1),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -0.2, 0.7)),
      new THREE.Vector3(0.7, 1.3, 0.9),
    ),
    nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const p = new Float32Array(count * 3),
    n = p.slice(),
    t = new Float32Array(count * 4);
  deformFaceBuffers(p, n, t, base, active, matrix.elements, nm.elements);
  const expectedP = p.slice(),
    expectedN = n.slice(),
    expectedT = t.slice(),
    point = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    tangent = new THREE.Vector3(),
    jacobian = new THREE.Matrix3(),
    inverse = new THREE.Matrix3();
  for (let i = 0; i < count; i++) {
    point.fromArray(base.position, i * 3);
    jacobian.identity();
    for (const { index, weight } of active) {
      const f = base.fields[index]!,
        o = i * 12;
      point.x += f[o]! * weight;
      point.y += f[o + 1]! * weight;
      point.z += f[o + 2]! * weight;
      for (let j = 0; j < 9; j++) jacobian.elements[j] = jacobian.elements[j]! + f[o + 3 + j]! * weight;
    }
    point.applyMatrix4(matrix).toArray(expectedP, i * 3);
    inverse.copy(jacobian).invert().transpose();
    normal
      .fromArray(base.normal, i * 3)
      .applyMatrix3(inverse)
      .applyMatrix3(nm)
      .normalize()
      .toArray(expectedN, i * 3);
    tangent
      .fromArray(base.tangent, i * 4)
      .applyMatrix3(jacobian)
      .transformDirection(matrix);
    tangent
      .addScaledVector(normal, -tangent.dot(normal))
      .normalize()
      .toArray(expectedT, i * 4);
    expectedT[i * 4 + 3] = base.tangent[i * 4 + 3]!;
  }
  expect(sameBits(p, expectedP)).toBe(true);
  expect(sameBits(n, expectedN)).toBe(true);
  expect(sameBits(t, expectedT)).toBe(true);
});

it('contient toutes les combinaisons de morphs signés et invalide les bornes mises en cache', () => {
  const g = new THREE.BoxGeometry(0.1, 0.2, 0.3),
    p = g.getAttribute('position');
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [0.01, -0.02, 0.03].map(
    value =>
      new THREE.Float32BufferAttribute(
        Float32Array.from({ length: p.count * 3 }, (_, i) => value * ((i % 5) - 2)),
        3,
      ),
  );
  const point = new THREE.Vector3(),
    delta = new THREE.Vector3();
  let misses = 0;
  for (const shift of [0, 1]) {
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + shift);
    updateMorphBounds(g);
    for (const sign of [-1, 1])
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i);
        for (let k = 0; k < 3; k++)
          point.addScaledVector(
            delta.fromBufferAttribute(g.morphAttributes.position![k]!, i),
            sign * (k % 2 ? -0.7 : 1),
          );
        if (!g.boundingBox!.containsPoint(point) || !g.boundingSphere!.containsPoint(point)) misses++;
      }
  }
  expect(misses).toBe(0);
  reserveMorphBounds(g, 3);
  updateMorphBounds(g);
  point.fromBufferAttribute(p, 0);
  for (const a of g.morphAttributes.position!) point.addScaledVector(delta.fromBufferAttribute(a, 0), 3);
  expect(g.boundingBox!.containsPoint(point)).toBe(true);
  expect(g.boundingSphere!.containsPoint(point)).toBe(true);
  const morph = g.morphAttributes.position![0]! as THREE.BufferAttribute;
  morph.setX(0, 0.8);
  morph.needsUpdate = true;
  updateMorphBounds(g);
  expect(g.boundingBox!.max.x).toBeGreaterThan(1.8);
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3)];
  reserveMorphBounds(g, 3);
  expect(g.boundingBox!.max.x).toBeCloseTo(1.05);
  g.dispose();
});

it('prépare la morphologie en tranches sans modifier le neutre et accepte une édition avant la fin', async () => {
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(face.positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(face.indices, 1));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry),
    root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  const shape = new FaceShape(root, [mesh], id => new THREE.Vector3().fromArray(face.positions, id * 3)),
    rest = new Float32Array(geometry.getAttribute('position').array);
  const pending = shape.warmup();
  expect(sameBits(rest, geometry.getAttribute('position').array)).toBe(true);
  shape.apply(withFaceParameter(neutralFaceProfile(), 'templeWidth', 0.7));
  await pending;
  const first = geometry.getAttribute('position').array.slice();
  shape.apply(neutralFaceProfile());
  expect(sameBits(rest, geometry.getAttribute('position').array)).toBe(true);
  shape.apply(withFaceParameter(neutralFaceProfile(), 'templeWidth', 0.7));
  expect(sameBits(first, geometry.getAttribute('position').array)).toBe(true);
  geometry.dispose();
});

it('fige le neutre sans calculer les champs : même déformation qu’une préparation immédiate', async () => {
  const build = () => {
    const geometry = new THREE.SphereGeometry(9, 40, 30),
      mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()),
      root = new THREE.Group();
    mesh.material.userData.makeupSurface = 'skin';
    mesh.position.set(0.3, -0.2, 0.1);
    root.add(mesh);
    root.updateMatrixWorld(true);
    const points: Record<number, [number, number, number]> = {
      10: [0, 9, 2],
      152: [0, -9, 2],
      33: [-4, 2, 7],
      263: [4, 2, 7],
      133: [-1.5, 2, 8],
      362: [1.5, 2, 8],
    };
    const anchor = (id: number) => new THREE.Vector3(...(points[id] ?? [(id % 7) - 3, (id % 11) - 5, 8]));
    return { geometry, shape: new FaceShape(root, [mesh], anchor) };
  };
  const now = build(),
    later = build(),
    idle = build(),
    profile = withFaceParameter(withFaceParameter(neutralFaceProfile(), 'faceWidth', 0.6), 'noseTip', -0.4);
  await now.shape.warmup();
  later.shape.captureNeutral();
  idle.shape.captureNeutral();
  // Un second déformeur touche les sommets après la capture : les champs tardifs ne doivent pas le voir.
  const bent = later.geometry.getAttribute('position');
  for (let i = 0; i < bent.count; i++) bent.setX(i, bent.getX(i) + 1);
  let cancelled = false;
  await idle.shape.warmupIdle(() => cancelled);
  cancelled = true;
  for (const entry of [now, later, idle]) entry.shape.apply(profile);
  for (const name of ['position', 'normal'])
    for (const entry of [later, idle])
      expect(sameBits(now.geometry.getAttribute(name).array, entry.geometry.getAttribute(name).array)).toBe(true);
  later.shape.apply(neutralFaceProfile());
  expect(sameBits(later.geometry.getAttribute('position').array, build().geometry.getAttribute('position').array)).toBe(
    true,
  );
}, 30000);
