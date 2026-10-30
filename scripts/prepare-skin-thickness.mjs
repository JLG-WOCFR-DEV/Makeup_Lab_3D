import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// node scripts/prepare-skin-thickness.mjs <face-id>
// skin-thickness-v1: thickness of the head under each skin vertex, for the translucency of
// skin-shading-v1. Rays leave each vertex inward (against its normal, plus four rays tilted by
// TILT) and stop where they leave the tissue into air; the median distance is kept, capped at MAX_MM.
// The eyes and teeth count as tissue: a ray leaving the skin into an eye or a tooth less than GAP_MM
// away goes on through it. An eyelid is backed by the eyeball: it is not thin, unlike an ear or an ala.
// Local computation on the prepared GLB; writes skin-thickness.json and its .bin beside it, never the manifest.
const MODEL = 'skin-thickness-v1', MAX_MM = 25.5, STEP_MM = .1, TILT = 20 * Math.PI / 180, START_MM = .05, GAP_MM = 2;
const faceId = process.argv[2];
if (!/^[a-z][a-z0-9-]*$/.test(faceId ?? '')) throw new Error('Identifiant de visage attendu.');
const directory = new URL(`../apps/web-studio/public/assets/avatars/${faceId}/`, import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'));
const file = await readFile(new URL(manifest.geometry, directory));
if (createHash('sha256').update(file).digest('hex') !== manifest.sha256) throw new Error(`GLB modifié : ${faceId}`);
const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
scene.updateMatrixWorld(true);

let skin = null;
const triangles = [];
scene.traverse(object => {
  if (!object.isMesh) return;
  const kind = object.material.userData.makeupSurface;
  if (kind === 'skin') skin = object;
  if (!['skin', 'eyes', 'teeth'].includes(kind)) return;
  const position = object.geometry.getAttribute('position'), index = object.geometry.index;
  const world = i => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
  const count = index ? index.count : position.count;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => world(index ? index.getX(i + k) : i + k));
    triangles.push([a, b, c, kind]);
  }
});
if (!skin) throw new Error('Peau absente.');
const bounds = new THREE.Box3().setFromObject(skin), height = bounds.getSize(new THREE.Vector3()).y;
// The GLB is in metres: a head and neck are a few tenths of a metre high.
if (height < .15 || height > 1) throw new Error(`Unité inattendue (hauteur ${height}).`);
const metresPerMm = .001;

// Bounding volume hierarchy, median split on the longest axis.
const tri = triangles.map(([a, b, c, kind]) => ({ a, b, c, kind, box: new THREE.Box3().setFromPoints([a, b, c]), centre: a.clone().add(b).add(c).divideScalar(3) }));
function build(items) {
  const box = new THREE.Box3();
  for (const item of items) box.union(item.box);
  if (items.length <= 4) return { box, items };
  const size = box.getSize(new THREE.Vector3()), axis = size.x > size.y ? size.x > size.z ? 'x' : 'z' : size.y > size.z ? 'y' : 'z';
  items.sort((p, q) => p.centre[axis] - q.centre[axis]);
  const half = items.length >> 1;
  return { box, left: build(items.slice(0, half)), right: build(items.slice(half)) };
}
const root = build(tri);
const edge1 = new THREE.Vector3(), edge2 = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), s = new THREE.Vector3();
function hit(ray, { a, b, c }) {
  // Möller–Trumbore, both faces.
  edge1.subVectors(b, a); edge2.subVectors(c, a); p.crossVectors(ray.direction, edge2);
  const det = edge1.dot(p);
  if (Math.abs(det) < 1e-14) return Infinity;
  s.subVectors(ray.origin, a);
  const u = s.dot(p) / det;
  if (u < 0 || u > 1) return Infinity;
  q.crossVectors(s, edge1);
  const v = ray.direction.dot(q) / det;
  if (v < 0 || u + v > 1) return Infinity;
  const t = edge2.dot(q) / det;
  return t > 0 ? t : Infinity;
}
const boxHit = new THREE.Vector3();
/** Every surface crossed before `limit`, as [distance, kind]. */
function crossings(ray, node, limit, out) {
  const inside = node.box.containsPoint(ray.origin);
  if (!inside && (!ray.intersectBox(node.box, boxHit) || ray.origin.distanceTo(boxHit) > limit)) return out;
  if (node.items) { for (const item of node.items) { const t = hit(ray, item); if (t < limit) out.push([t, item.kind]); } return out; }
  crossings(ray, node.left, limit, out); return crossings(ray, node.right, limit, out);
}
/** Distance at which the ray leaves the tissue into air: a skin exit not followed closely by an eye or a tooth. */
function exit(ray, limit) {
  const list = crossings(ray, root, limit + GAP_MM * metresPerMm, []).sort((x, y) => x[0] - y[0]);
  for (let i = 0; i < list.length; i++) {
    if (list[i][1] !== 'skin') continue;
    const next = list[i + 1];
    if (next && next[1] !== 'skin' && next[0] - list[i][0] < GAP_MM * metresPerMm) continue;
    return Math.min(limit, list[i][0]);
  }
  return limit;
}

const position = skin.geometry.getAttribute('position'), normal = skin.geometry.getAttribute('normal');
const normalMatrix = new THREE.Matrix3().getNormalMatrix(skin.matrixWorld);
const values = new Uint8Array(position.count), max = MAX_MM * metresPerMm;
const ray = new THREE.Ray(), tangent = new THREE.Vector3(), bitangent = new THREE.Vector3();
let beyond = 0;
for (let i = 0; i < position.count; i++) {
  const origin = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.matrixWorld);
  const inward = new THREE.Vector3().fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize().negate();
  tangent.set(Math.abs(inward.x) < .9 ? 1 : 0, Math.abs(inward.x) < .9 ? 0 : 1, 0).cross(inward).normalize();
  bitangent.crossVectors(inward, tangent);
  const distances = [];
  for (let k = 0; k < 5; k++) {
    const direction = inward.clone();
    if (k) { const angle = (k - 1) * Math.PI / 2; direction.multiplyScalar(Math.cos(TILT)).addScaledVector(tangent, Math.sin(TILT) * Math.cos(angle)).addScaledVector(bitangent, Math.sin(TILT) * Math.sin(angle)).normalize(); }
    ray.origin.copy(origin).addScaledVector(direction, START_MM * metresPerMm); ray.direction.copy(direction);
    distances.push(exit(ray, max));
  }
  if (distances[0] >= max) beyond++;
  distances.sort((x, y) => x - y);
  values[i] = Math.round(Math.min(MAX_MM, distances[2] / metresPerMm) / STEP_MM);
}

const bin = `skin-thickness.${createHash('sha256').update(values).digest('hex').slice(0, 12)}.bin`;
await writeFile(new URL(bin, directory), values);
const histogram = [1, 2, 4, 8, 16, MAX_MM].map(limit => [limit, values.filter(v => v * STEP_MM <= limit).length / values.length]);
const metadata = {
  model: MODEL, geometrySha256: manifest.sha256, vertices: position.count, file: bin,
  sha256: createHash('sha256').update(values).digest('hex'), encoding: 'uint8', unit: 'mm', step: STEP_MM, max: MAX_MM,
  rays: { count: 5, tiltDegrees: 20, statistic: 'median', tissue: ['skin', 'eyes', 'teeth'], gapMm: GAP_MM },
  beyondMaxAlongNormal: beyond, cumulative: Object.fromEntries(histogram.map(([limit, share]) => [`<=${limit}mm`, +share.toFixed(4)])),
  preparedAt: new Date().toISOString(),
};
await writeFile(new URL('skin-thickness.json', directory), JSON.stringify(metadata, null, 2) + '\n');
console.log(JSON.stringify({ faceId, triangles: triangles.length, ...metadata }, null, 1));
