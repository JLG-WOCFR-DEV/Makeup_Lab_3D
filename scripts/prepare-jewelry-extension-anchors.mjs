// Extension : relevés visuels du 2 novembre, centrage et miroir anatomique.
// N'écrit ni le GLB ni ses UV. Les UV0 résultants doivent être qualifiés sur les cinq visages.
import { readFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(await readFile(directory + manifest.geometry)).buffer, '');
scene.updateMatrixWorld(true);
let skin; scene.traverse(mesh => { if (mesh.isMesh && mesh.material.userData.makeupSurface === 'skin') skin = mesh; });
const geometry = skin.geometry, positions = geometry.getAttribute('position'), coords = geometry.getAttribute('uv'), index = geometry.index;
const points = {
  rightHelix: [-.0885789544726, 1.6037918637084, -.0021335818003],
  rightTragus: [-.0766969471758, 1.5826762068814, .0239159870182],
  // Centre remonté de 4 mm après contrôle avec les cartes de sourcils Naturels.
  leftEyebrow: [.0362613375441, 1.6297152307548, .1119498312222],
  rightEyebrow: [-.0362613375441, 1.6297152307548, .1119498312222],
  labret: [0, 1.5238966915061, .1221942170928],
  rightLip: [-.0184073265290, 1.5287563566398, .1186030744138],
  medusa: [0, 1.5496333592132, .1261929193892],
};
for (const [slot, point] of Object.entries(points)) {
  const target = new THREE.Vector3(...point), t = new THREE.Triangle(), closest = new THREE.Vector3(), bary = new THREE.Vector3();
  let distance = Infinity, uv;
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    [t.a, t.b, t.c].forEach((v, k) => v.fromBufferAttribute(positions, ids[k]).applyMatrix4(skin.matrixWorld));
    t.closestPointToPoint(target, closest); const d = closest.distanceToSquared(target);
    if (d >= distance) continue;
    if (!t.getBarycoord(closest, bary)) continue;
    distance = d; uv = [0, 0];
    ids.forEach((id, k) => { uv[0] += coords.getX(id) * bary.getComponent(k); uv[1] += coords.getY(id) * bary.getComponent(k); });
  }
  console.log(JSON.stringify({ slot, point, uv, distance: Math.sqrt(distance) }));
}
