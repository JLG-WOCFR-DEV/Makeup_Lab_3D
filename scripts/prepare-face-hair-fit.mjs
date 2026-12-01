import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// node scripts/prepare-face-hair-fit.mjs <face-id>
// Local fit only: the hair cards stay fitted to MakeupNeutral. A preset face gets a
// similarity transform (neutral → face, from its cranium vertices; same topology) and
// the residual radial gap between both scalps in the neutral hair space. No network call.
const faceId = process.argv[2];
if (!/^[a-z][a-z0-9-]*$/.test(faceId ?? '') || faceId === 'makeup-neutral')
  throw new Error('Identifiant de visage preset attendu.');
const avatars = new URL('../apps/web-studio/public/assets/avatars/', import.meta.url);
const profile = JSON.parse(
  await readFile(new URL('../apps/web-studio/src/hair-profile.json', import.meta.url), 'utf8'),
);

async function skinOf(id) {
  const directory = new URL(id + '/', avatars);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'));
  const file = await readFile(new URL(manifest.geometry, directory));
  if (createHash('sha256').update(file).digest('hex') !== manifest.sha256) throw new Error(`GLB modifié : ${id}`);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
  scene.updateMatrixWorld(true);
  let skin;
  scene.traverse(object => {
    if (object.isMesh && object.material.userData.makeupSurface === 'skin') skin = object;
  });
  if (!skin) throw new Error(`Peau absente : ${id}`);
  const position = skin.geometry.getAttribute('position'),
    points = [];
  for (let i = 0; i < position.count; i++)
    points.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.matrixWorld));
  return { manifest, skin, points, uv: skin.geometry.getAttribute('uv') };
}

const neutral = await skinOf('makeup-neutral'),
  face = await skinOf(faceId);
if (neutral.manifest.sha256 !== profile.sha256) throw new Error('Profil de crâne calculé pour un autre GLB neutre.');
// Vertices are paired by UV0, not by index: glTF export may split, order or triangulate the
// same head differently. A UV0 point shared by several vertices (overlapping islands) is skipped.
const byUv = ({ uv }) => {
  const map = new Map();
  for (let i = 0; i < uv.count; i++) {
    const key = `${uv.getX(i)},${uv.getY(i)}`;
    map.set(key, map.has(key) ? -1 : i);
  }
  return map;
};
const neutralUv = byUv(neutral),
  faceUv = byUv(face),
  partner = new Map();
let unpaired = 0;
for (const [key, a] of neutralUv) {
  const b = faceUv.get(key);
  if (b === undefined) unpaired++;
  else if (a >= 0 && b >= 0) partner.set(a, b);
}
if (unpaired > neutralUv.size / 1000) throw new Error('UV0 différent : correspondance des sommets impossible.');

// Umeyama similarity on the cranium (above the cheekbones), where the cards rest.
const centre = new THREE.Vector3(0, 1.632, 0.021);
const pairs = [...partner].flatMap(([a, b]) =>
  neutral.points[a].y > 1.6 ? [[neutral.points[a], face.points[b]]] : [],
);
const mean = list => list.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(list.length);
const ma = mean(pairs.map(([a]) => a)),
  mb = mean(pairs.map(([, b]) => b));
const sigma = Array.from({ length: 3 }, () => [0, 0, 0]);
let variance = 0;
for (const [a, b] of pairs) {
  const da = a.clone().sub(ma).toArray(),
    db = b.clone().sub(mb).toArray();
  variance += da.reduce((s, v) => s + v * v, 0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) sigma[r][c] += db[r] * da[c];
}
// Polar decomposition by Newton iteration: rotation of the cross-covariance.
let rotation = sigma.map(row => row.map(v => v / pairs.length));
for (let k = 0; k < 60; k++) {
  const m = new THREE.Matrix3().set(...rotation.flat()),
    inverseT = m.clone().invert().transpose().elements;
  // Matrix3.elements is column-major; convert back to rows.
  const inv = [
    [inverseT[0], inverseT[3], inverseT[6]],
    [inverseT[1], inverseT[4], inverseT[7]],
    [inverseT[2], inverseT[5], inverseT[8]],
  ];
  rotation = rotation.map((row, r) => row.map((v, c) => (v + inv[r][c]) / 2));
}
const R = new THREE.Matrix3().set(...rotation.flat());
if (Math.abs(R.determinant() - 1) > 1e-6) throw new Error('Rotation d’alignement invalide.');
let trace = 0;
const rows = rotation;
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) trace += rows[r][c] * sigma[r][c];
const scale = trace / variance;
const transform = new THREE.Matrix4().setFromMatrix3(R).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
transform.setPosition(mb.clone().sub(ma.clone().applyMatrix3(R).multiplyScalar(scale)));
const inverse = transform.clone().invert();
const residual = pairs.map(([a, b]) => a.clone().applyMatrix4(transform).distanceTo(b));

// The face scalp expressed in the neutral hair space, sampled on the neutral profile grid.
const geometry = face.skin.geometry
  .clone()
  .applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, face.skin.matrixWorld));
const target = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
const ray = new THREE.Raycaster(),
  offsets = [];
for (let row = 0; row <= profile.rows; row++)
  for (let col = 0; col <= profile.columns; col++) {
    const theta = (col / profile.columns) * Math.PI * 2 - Math.PI,
      p = (row / profile.rows) * profile.maxPolar;
    const direction = new THREE.Vector3(
      0.085 * Math.sin(p) * Math.sin(theta),
      0.095 * Math.cos(p),
      0.105 * Math.sin(p) * Math.cos(theta),
    ).normalize();
    ray.set(centre.clone().addScaledVector(direction, 0.35), direction.clone().negate());
    const hit = ray.intersectObject(target, false)[0];
    if (!hit) throw new Error(`Crâne absent : ${row}/${col}`);
    const i = (row * (profile.columns + 1) + col) * 3;
    const before = Math.hypot(
      profile.points[i] - centre.x,
      profile.points[i + 1] - centre.y,
      profile.points[i + 2] - centre.z,
    );
    offsets.push(Math.round((hit.point.distanceTo(centre) - before) * 1e6) / 1e6);
  }
// Ears, jaw and shoulders are not where cards rest: a 3×3 median removes their spikes, the
// last scalp row (polar ≤ 1.85, hair-motion.ts SCALP_POLAR) extends below the skull, and
// the gap is bounded. Long hair then follows the head instead of the ears.
const row = profile.columns + 1,
  scalpRow = Math.floor((1.85 / profile.maxPolar) * profile.rows),
  LIMIT = 0.015;
const raw = offsets.slice(),
  at = (r, c) =>
    raw[Math.max(0, Math.min(profile.rows, r)) * row + (((c % profile.columns) + profile.columns) % profile.columns)];
for (let r = 0; r <= profile.rows; r++)
  for (let c = 0; c <= profile.columns; c++) {
    const source = Math.min(r, scalpRow),
      window = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) window.push(at(source + dr, c + dc));
    window.sort((a, b) => a - b);
    offsets[r * row + c] = Math.round(Math.max(-LIMIT, Math.min(LIMIT, window[4])) * 1e6) / 1e6;
  }
const clamped = raw.filter((v, i) => Math.floor(i / row) <= scalpRow && Math.abs(v) > LIMIT).length;
const rawAbs = raw.map(Math.abs).sort((a, b) => a - b);
const sorted = residual.slice().sort((a, b) => a - b),
  abs = offsets.map(Math.abs).sort((a, b) => a - b);
const quantile = (list, q) => list[Math.min(list.length - 1, Math.floor(q * list.length))];
const fit = {
  model: 'face-hair-fit-v1',
  face: faceId,
  geometry: face.manifest.geometry,
  sha256: face.manifest.sha256,
  reference: {
    geometry: neutral.manifest.geometry,
    sha256: neutral.manifest.sha256,
    profile: 'apps/web-studio/src/hair-profile.json',
  },
  method:
    'cranium similarity (Umeyama, same topology) + residual scalp radial offset in neutral hair space (median 3x3, extended below the scalp, ±15 mm)',
  transform: transform.toArray().map(v => Math.round(v * 1e9) / 1e9),
  scale,
  craniumVertices: pairs.length,
  unpairedCorners: unpaired,
  residualMetres: {
    mean: residual.reduce((s, v) => s + v, 0) / residual.length,
    p95: quantile(sorted, 0.95),
    max: sorted.at(-1),
  },
  columns: profile.columns,
  rows: profile.rows,
  maxPolar: profile.maxPolar,
  clearanceMetres: 0.0015,
  radialOffsetMetres: offsets,
  radialOffsetStats: { p50: quantile(abs, 0.5), p95: quantile(abs, 0.95), max: abs.at(-1) },
  radialOffsetFilter: {
    median: '3x3',
    scalpRow,
    belowScalp: 'last scalp row',
    limitMetres: LIMIT,
    scalpNodesBeyondLimit: clamped,
    raw: { p50: quantile(rawAbs, 0.5), p95: quantile(rawAbs, 0.95), max: rawAbs.at(-1) },
  },
};
await writeFile(new URL(faceId + '/hair-fit.json', avatars), JSON.stringify(fit) + '\n');
console.log(JSON.stringify({ ...fit, radialOffsetMetres: undefined }, null, 2));
