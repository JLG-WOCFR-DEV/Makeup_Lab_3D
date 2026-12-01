// Relevés visuels du lobe gauche sur MakeupNeutral, miroir géométrique vers le lobe droit.
// N'écrit ni le GLB ni ses UV. Les UV0 résultants doivent être qualifiés sur les cinq visages.
import { readFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
const { scene } = await new GLTFLoader().parseAsync(
  new Uint8Array(await readFile(directory + manifest.geometry)).buffer,
  '',
);
scene.updateMatrixWorld(true);
let skin;
scene.traverse(mesh => {
  if (mesh.isMesh && mesh.material.userData.makeupSurface === 'skin') skin = mesh;
});
const geometry = skin.geometry,
  positions = geometry.getAttribute('position'),
  coords = geometry.getAttribute('uv'),
  index = geometry.index;
for (const point of [
  [-0.0765453472, 1.5605809573, 0.0224030518],
  [-0.0794967518, 1.5635789327, 0.0172942679],
  [-0.0810321943, 1.5675762221, 0.0112297875],
]) {
  const target = new THREE.Vector3(...point),
    t = new THREE.Triangle(),
    closest = new THREE.Vector3(),
    bary = new THREE.Vector3();
  let distance = Infinity,
    uv;
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    [t.a, t.b, t.c].forEach((v, k) => v.fromBufferAttribute(positions, ids[k]).applyMatrix4(skin.matrixWorld));
    t.closestPointToPoint(target, closest);
    const d = closest.distanceToSquared(target);
    if (d >= distance) continue;
    if (!t.getBarycoord(closest, bary)) continue;
    distance = d;
    uv = [0, 0];
    ids.forEach((id, k) => {
      uv[0] += coords.getX(id) * bary.getComponent(k);
      uv[1] += coords.getY(id) * bary.getComponent(k);
    });
  }
  console.log(JSON.stringify({ point, uv, distance: Math.sqrt(distance) }));
}
