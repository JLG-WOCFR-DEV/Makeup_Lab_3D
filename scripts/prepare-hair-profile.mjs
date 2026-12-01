import { readFile, writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Local fit only: the existing licensed GLB remains unchanged. No network or Epic call.
const directory = new URL('../apps/web-studio/public/assets/avatars/makeup-neutral/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'));
const file = await readFile(new URL(manifest.geometry, directory));
const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
scene.updateMatrixWorld(true);
let skin;
scene.traverse(object => {
  if (object.isMesh && object.material.userData.makeupSurface === 'skin') skin = object;
});
if (!skin) throw new Error('Peau MetaHuman absente');
const columns = 64,
  rows = 32,
  maxPolar = 2.4,
  points = [];
const centre = new THREE.Vector3(0, 1.632, 0.021),
  ray = new THREE.Raycaster();
for (let row = 0; row <= rows; row++)
  for (let col = 0; col <= columns; col++) {
    const theta = (col / columns) * Math.PI * 2 - Math.PI,
      p = (row / rows) * maxPolar;
    const direction = new THREE.Vector3(
      0.085 * Math.sin(p) * Math.sin(theta),
      0.095 * Math.cos(p),
      0.105 * Math.sin(p) * Math.cos(theta),
    ).normalize();
    ray.set(centre.clone().addScaledVector(direction, 0.35), direction.clone().negate());
    const hit = ray.intersectObject(skin, false)[0];
    if (!hit) throw new Error(`Crâne absent : ${row}/${col}`);
    points.push(...hit.point.toArray().map(value => Math.round(value * 1e6) / 1e6));
  }
await writeFile(
  new URL('../apps/web-studio/src/hair-profile.json', import.meta.url),
  JSON.stringify({
    source: manifest.geometry,
    sha256: manifest.sha256,
    license: manifest.license,
    columns,
    rows,
    maxPolar,
    points,
  }),
);
console.log(JSON.stringify({ source: manifest.geometry, vertices: points.length / 3, columns, rows, maxPolar }));
