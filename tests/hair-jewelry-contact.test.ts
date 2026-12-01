import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { HairJewelryContact } from '../apps/web-studio/src/hair-jewelry-contact';
import { sameBits } from './same-bits';

it('dévie une mèche, amortit la réaction, garde les racines et restaure les bits après retrait', () => {
  const root = new THREE.Group(),
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.04, 4, 8));
  root.add(mesh);
  root.updateMatrixWorld(true);
  const g = mesh.geometry,
    p = g.getAttribute('position'),
    original = new Float32Array(p.array),
    normals = new Float32Array(g.getAttribute('normal').array);
  const free = Array.from({ length: p.count }, (_, i) => p.getY(i) < 0.012);
  g.morphAttributes.position = [
    new THREE.Float32BufferAttribute(
      free.flatMap(moving => [moving ? 0.0001 : 0, 0, 0]),
      3,
    ),
  ];
  g.morphTargetsRelative = true;
  mesh.updateMorphTargets();
  let revision = 0;
  const contact = new HairJewelryContact(
    () => 1,
    () => revision++,
  );
  contact.solve(root, [mesh], [], [{ centre: new THREE.Vector3(0, -0.006, 0.0004), radius: 0.002 }]);
  expect(contact.stats.energyAfter).toBeLessThan(contact.stats.energyBefore * 0.8);
  const resting = new Float32Array(p.array);
  for (let i = 0; i < 30; i++) contact.advance(1 / 60, 1);
  expect(sameBits(p.array, resting)).toBe(false);
  let maximum = 0,
    pinned = 0;
  for (let i = 0; i < p.count; i++) {
    const movement = new THREE.Vector3()
      .fromBufferAttribute(p, i)
      .distanceTo(new THREE.Vector3().fromArray(original, i * 3));
    maximum = Math.max(maximum, movement);
    if (!free[i]) pinned = Math.max(pinned, movement);
  }
  expect(maximum).toBeLessThan(0.002971);
  expect(pinned).toBe(0);
  expect(revision).toBeGreaterThan(1);
  const paused = new Float32Array(p.array);
  contact.advance(0, 10);
  expect(sameBits(p.array, paused)).toBe(true);
  for (let i = 0; i < 180; i++) contact.advance(1 / 60, 0);
  let recovered = 0;
  for (let i = 0; i < p.array.length; i++) recovered = Math.max(recovered, Math.abs(p.array[i]! - resting[i]!));
  expect(recovered).toBeLessThan(1e-8);
  contact.clear();
  expect(sameBits(p.array, original)).toBe(true);
  expect(sameBits(g.getAttribute('normal').array, normals)).toBe(true);
  g.dispose();
  (mesh.material as THREE.Material).dispose();
});

it('ne déplace pas une carte transparente ni une mèche entièrement ancrée', () => {
  for (const transparent of [true, false]) {
    const root = new THREE.Group(),
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.04, 2, 4));
    root.add(mesh);
    root.updateMatrixWorld(true);
    const g = mesh.geometry,
      p = g.getAttribute('position'),
      rest = new Float32Array(p.array);
    g.morphAttributes.position = [
      new THREE.Float32BufferAttribute(
        Array.from({ length: p.count }, () => [transparent ? 0.0001 : 0, 0, 0]).flat(),
        3,
      ),
    ];
    const contact = new HairJewelryContact(
      () => (transparent ? 0 : 1),
      () => {},
    );
    contact.solve(root, [mesh], [], [{ centre: new THREE.Vector3(0, -0.006, 0.0004), radius: 0.002 }]);
    expect(contact.stats.movedVertices).toBe(0);
    expect(sameBits(p.array, rest)).toBe(true);
    contact.clear();
    g.dispose();
    (mesh.material as THREE.Material).dispose();
  }
});

it('le mouvement d’un bijou ne déclenche pas le ressort des mèches d’un autre bijou', () => {
  const root = new THREE.Group(),
    cards = [-0.03, 0.03].map(x => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.04, 4, 8));
      mesh.position.x = x;
      root.add(mesh);
      const g = mesh.geometry;
      g.morphAttributes.position = [
        new THREE.Float32BufferAttribute(
          Array.from({ length: g.getAttribute('position').count }, () => [0.0001, 0, 0]).flat(),
          3,
        ),
      ];
      return mesh;
    });
  root.updateMatrixWorld(true);
  const contact = new HairJewelryContact(
    () => 1,
    () => {},
  );
  contact.solve(
    root,
    cards,
    [],
    [-0.03, 0.03].map((x, i) => ({ centre: new THREE.Vector3(x, -0.006, 0.0004), radius: 0.002, group: String(i) })),
  );
  const rest = cards.map(mesh => new Float32Array(mesh.geometry.getAttribute('position').array));
  for (let i = 0; i < 30; i++)
    contact.advance(
      1 / 60,
      new Map([
        ['0', 1],
        ['1', 0],
      ]),
    );
  expect(sameBits(cards[0]!.geometry.getAttribute('position').array, rest[0]!)).toBe(false);
  expect(sameBits(cards[1]!.geometry.getAttribute('position').array, rest[1]!)).toBe(true);
  contact.clear();
  cards.forEach(mesh => {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
});
