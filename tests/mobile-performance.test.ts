import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { HairPicker } from '../apps/web-studio/src/hair-picking';
import { closestSurfaceHit } from '../apps/web-studio/src/closest-surface-hit';
import { AutoGraphics, AUTO_PROFILES } from '../apps/web-studio/src/auto-graphics';
import { FrameStats } from '../apps/web-studio/src/frame-stats';
import { GRAPHICS } from '../apps/web-studio/src/graphics-quality';

it('cadence 30 Hz sur écrans 60, 90 et 120 Hz, sans rafale après un gel', () => {
  for (const hz of [60, 90, 120]) {
    const budget = new AutoGraphics();
    let frames = 0;
    for (let i = 0; i < hz * 10; i++) if (budget.due((i * 1000) / hz)) frames++;
    expect(frames).toBe(300);
    expect(budget.due(15000)).toBe(true);
    expect(budget.due(15001)).toBe(false);
  }
});
it('réduit sous charge durable, reste stable pendant le geste, remonte avec hystérésis', () => {
  const b = new AutoGraphics();
  b.reset();
  expect(b.profile).toEqual(GRAPHICS.high);
  for (let t = 0; t < 1800; t += 100) b.sample(t, 80, false);
  expect(b.level).toBe(4);
  for (let t = 1800; t < 2400; t += 100) b.sample(t, 80, false);
  expect(b.level).toBe(3);
  for (let t = 2400; t < 6000; t += 100) b.sample(t, 100, true);
  expect(b.level).toBe(3);
  b.sample(6000, 8, false);
  expect(b.level).toBe(2);
  for (let t = 6000; t < 14000; t += 100) b.sample(t, 8, false);
  expect(b.level).toBe(2);
  for (let t = 14000; t < 17000; t += 100) b.sample(t, 8, false);
  expect(b.level).toBe(3);
  expect(AUTO_PROFILES.every(p => p.skinShading)).toBe(true);
  // auto-graphics-v2 : même le cran le plus bas garde des fibres de cheveux.
  expect(AUTO_PROFILES.every(p => p.fibres > 0)).toBe(true);
});
it('les pauses visibles restent dans le p95, le retour d’arrière-plan est exclu', () => {
  const stats = new FrameStats();
  stats.record(10, false);
  for (let i = 1; i <= 12; i++) stats.record(10 + i * 16, false);
  expect(stats.record(2000, false)?.p95FrameMs).toBeGreaterThan(1000);
  stats.record(2100, true);
  const count = stats.times.length;
  stats.record(10000, false);
  expect(stats.times.length).toBe(count);
});

it('picking exact : morphs signés, poids > 1, versions, échelles non uniformes, near/far et UV', () => {
  const geometry = new THREE.SphereGeometry(2, 48, 32);
  const p = geometry.getAttribute('position');
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [
    new THREE.Float32BufferAttribute(
      Array.from({ length: p.count * 3 }, (_, i) => Math.sin(i * 0.23) * 0.15),
      3,
    ),
  ];
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.scale.set(1.2, 0.7, 1.6);
  mesh.rotation.y = 0.3;
  mesh.updateMatrixWorld(true);
  const picker = new HairPicker(geometry);
  let discrepancies = 0;
  for (const weight of [0, -1, 1.8, 0.3]) {
    mesh.morphTargetInfluences![0] = weight;
    // Native mesh bounds encompass every pose in this test.
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-4, -4, -4), new THREE.Vector3(4, 4, 4));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 7);
    for (let k = 0; k < 48; k++) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(Math.sin(k * 1.7) * 2, Math.cos(k * 2.3), k % 3 ? 8 : 0),
        new THREE.Vector3(0.03, 0, -1).normalize(),
        k % 4 ? 0 : 1,
        k % 5 ? 20 : 7,
      );
      const native: THREE.Intersection[] = [],
        fast: THREE.Intersection[] = [];
      THREE.Mesh.prototype.raycast.call(mesh, ray, native);
      picker.raycast(mesh, ray, fast);
      const pack = (hits: THREE.Intersection[]) =>
        hits
          .sort((a, b) => a.distance - b.distance)
          .map(h => [h.distance, h.faceIndex, h.uv?.x, h.uv?.y, ...h.point.toArray()]);
      if (JSON.stringify(pack(native)) !== JSON.stringify(pack(fast))) discrepancies++;
    }
    p.setZ(20, p.getZ(20) + 0.1);
    p.needsUpdate = true;
  }
  expect(discrepancies).toBe(0);
  expect(geometry.drawRange.count).toBe(Infinity);
});
it('peau prioritaire sans traverser les cheveux opaques ni boucher leurs trous', () => {
  const root = new THREE.Group();
  const skin = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const hair = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), skin.material);
  hair.position.z = 1;
  hair.raycast = (ray, hits) => {
    const h: THREE.Intersection[] = [];
    THREE.Mesh.prototype.raycast.call(hair, ray, h);
    hits.push(...h.filter(hit => hit.uv!.x > 0.5));
  };
  const rear = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), skin.material);
  rear.position.z = -2;
  root.add(hair, skin, rear);
  root.updateMatrixWorld(true);
  for (const x of [-1, 1]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 0, 5), new THREE.Vector3(0, 0, -1));
    const reference = ray.intersectObject(root, true)[0]!;
    const found = closestSurfaceHit(ray, root, skin)!;
    expect(found.object).toBe(reference.object);
    expect(found.distance).toBe(reference.distance);
    expect(found.object).toBe(x < 0 ? skin : hair);
    expect(ray.far).toBe(Infinity);
  }
});

it('invalide les bornes des attributs entrelacés après une édition de forme', () => {
  const geometry = new THREE.PlaneGeometry(2, 2, 12, 12),
    source = geometry.getAttribute('position');
  const data = new THREE.InterleavedBuffer(new Float32Array(source.count * 4), 4);
  const position = new THREE.InterleavedBufferAttribute(data, 3, 0);
  for (let i = 0; i < source.count; i++) position.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
  geometry.setAttribute('position', position);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const picker = new HairPicker(geometry);
  for (const x of [0, 10]) {
    if (x) {
      for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) + 10);
      position.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const hits: THREE.Intersection[] = [];
    picker.raycast(mesh, new THREE.Raycaster(new THREE.Vector3(x + 0.11, 0.12, 3), new THREE.Vector3(0, 0, -1)), hits);
    expect(hits.length).toBe(1);
    expect(hits[0]!.distance).toBe(3);
  }
});
