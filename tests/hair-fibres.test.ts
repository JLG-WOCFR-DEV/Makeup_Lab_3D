import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildHairFibres, HAIR_FIBRES } from '../apps/web-studio/src/hair-fibres';
import { HAIR_STYLES, AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { animateHairMotion, prepareHairMotion } from '../apps/web-studio/src/hair-motion';
import { sameBits } from './same-bits';

// Le nom du GLB vient du manifeste : une coupe dérivée ou un lot récent porte un nom haché.
const geometry = (id: string) => (JSON.parse(readFileSync('apps/web-studio/public/assets/avatars/makeup-neutral/hair/manifest.json', 'utf8')) as { styles: Record<string, { geometry: string }> }).styles[id]!.geometry;
it.each(HAIR_STYLES.filter(s => s.id !== 'none'))('$id : fibres finies, guidées, effilées et animées dans leurs bornes', async ({ id }) => {
  const data = await readFile(`apps/web-studio/public/assets/avatars/makeup-neutral/hair/${geometry(id)}`);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, ''); scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = []; scene.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  let count = 0, hairline = 0, bad = 0, escaped = 0, movement = 0, maxMove = 0, largestTipRatio = 0;
  for (const mesh of meshes) {
    prepareHairMotion(mesh, id);
    const source = mesh.geometry.getAttribute('position').array.slice();
    const result = buildHairFibres(mesh, Math.floor(HAIR_FIBRES.maxPerStyle / meshes.length));
    count += result.count; hairline += result.hairline;
    const g = result.geometry, p = g.getAttribute('position'), strand = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    for (const name of ['position', 'normal', 'tangent', 'uv']) for (const value of g.getAttribute(name).array) if (!Number.isFinite(value)) bad++;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const side = (i: number) => a.fromBufferAttribute(p, i).distanceTo(b.fromBufferAttribute(p, i + 1));
    for (let n = 0; n < result.count; n++) {
      const base = n * HAIR_FIBRES.samples * HAIR_FIBRES.sides;
      largestTipRatio = Math.max(largestTipRatio, side(base + (HAIR_FIBRES.samples - 1) * 3) / side(base + 6 * 3));
    }
    for (const time of [0, 1.5, 3, 7]) {
      animateHairMotion([strand], time);
      for (let i = 0; i < p.count; i++) {
        strand.getVertexPosition(i, a); if (!g.boundingBox!.containsPoint(a)) escaped++;
        const displacement = a.distanceTo(b.fromBufferAttribute(p, i)) * mesh.matrixWorld.getMaxScaleOnAxis();
        if (displacement > .00001) movement++;
        maxMove = Math.max(maxMove, displacement);
      }
    }
    expect(sameBits(source, mesh.geometry.getAttribute('position').array)).toBe(true);
    expect(g.index!.count).toBe(result.count * result.trianglesPerFibre * 3);
    g.dispose(); mesh.geometry.dispose();
  }
  expect(count).toBeGreaterThan(100); expect(count).toBeLessThanOrEqual(HAIR_FIBRES.maxPerStyle);
  expect(bad).toBe(0); expect(escaped).toBe(0); expect(movement).toBeGreaterThan(0); expect(maxMove).toBeLessThan(.003);
  expect(largestTipRatio).toBeLessThan(.06);
  console.log(JSON.stringify({ style: id, count, hairline, maxMove }));
});

it('raycast des vrais tubes, quantité, comparaison historique et libération', async () => {
  const data = await readFile('apps/web-studio/public/assets/avatars/makeup-neutral/hair/bob.glb');
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '');
  const hair = new AvatarHair('bob', scene, new THREE.Texture(), new THREE.Texture(), { width: 1, height: 1, red: new Uint8Array([0]) });
  hair.root.updateMatrixWorld(true); const total = hair.fibreCount;
  expect(total).toBeGreaterThan(100);
  const mesh = hair.fibreMeshes[0]!, index = mesh.geometry.index!;
  hair.animate(3);
  const a = mesh.getVertexPosition(index.getX(30), new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
  const b = mesh.getVertexPosition(index.getX(31), new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
  const c = mesh.getVertexPosition(index.getX(32), new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
  const centre = a.clone().add(b).add(c).divideScalar(3), normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  const ray = new THREE.Raycaster(centre.clone().addScaledVector(normal, .0005), normal.negate(), 0, .001);
  const accelerated = ray.intersectObject(mesh), native: THREE.Intersection[] = [];
  THREE.Mesh.prototype.raycast.call(mesh, ray, native);
  expect(accelerated.length).toBeGreaterThan(0);
  expect(accelerated.map(hit => hit.distance).sort()).toEqual(native.map(hit => hit.distance).sort());
  expect(mesh.geometry.drawRange.count).toBe(Infinity);
  hair.setFibres(0); expect(hair.fibreCount).toBe(0); expect(ray.intersectObject(mesh).length).toBe(0);
  hair.setFibres(.5); expect(hair.fibreCount).toBeLessThanOrEqual(total / 2);
  hair.setShading('hair-shading-v1'); expect(hair.fibreCount).toBe(0);
  hair.setShading('hair-shading-v3'); hair.setFibres(1); expect(hair.fibreCount).toBe(total);
  let released = 0; hair.fibreMeshes.forEach(m => m.geometry.addEventListener('dispose', () => released++));
  hair.dispose(); expect(released).toBe(hair.fibreMeshes.length);
});
