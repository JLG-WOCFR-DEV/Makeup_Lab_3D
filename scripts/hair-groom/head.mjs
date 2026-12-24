// Tête neutre vue depuis le centre du crâne : première peau rencontrée (sous l'oreille : le crâne) et dernière (l'oreille).
// Mètres, repère des cartes ; angle 0 vers le visage, positif vers +X.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CENTRE } from '../hair-strands/mts1.mjs';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ASSETS = `${ROOT}apps/web-studio/public/assets/avatars/makeup-neutral/`;
export { CENTRE };
export const COLUMNS = 360,
  ROWS = 200,
  MAX_POLAR = 2.8;

function skin() {
  const { source } = JSON.parse(readFileSync(`${ROOT}apps/web-studio/src/hair-profile.json`, 'utf8')),
    file = readFileSync(ASSETS + source),
    size = file.readUInt32LE(12),
    json = JSON.parse(file.subarray(20, 20 + size).toString()),
    binary = file.subarray(28 + size),
    scale = json.nodes[0].scale[0],
    primitive = json.meshes[0].primitives[0];
  const read = (index, items, get, bytes) => {
    const a = json.accessors[index],
      v = json.bufferViews[a.bufferView],
      from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Float64Array.from({ length: a.count * items }, (_, i) => get(from + i * bytes));
  };
  const wide = json.accessors[primitive.indices].componentType === 5125;
  return {
    positions: read(primitive.attributes.POSITION, 3, o => binary.readFloatLE(o) * scale, 4),
    index: read(primitive.indices, 1, o => (wide ? binary.readUInt32LE(o) : binary.readUInt16LE(o)), wide ? 4 : 2),
  };
}
export const mesh = skin();

/** Rayons du centre vers chaque direction de la grille : premier et dernier impact. */
function radii() {
  const { positions, index } = mesh,
    row = COLUMNS,
    first = new Float64Array(row * (ROWS + 1)).fill(Infinity),
    last = new Float64Array(row * (ROWS + 1));
  const p = [0, 0, 0].map(() => [0, 0, 0]);
  for (let t = 0; t < index.length; t += 3) {
    const az = [],
      polar = [];
    for (let k = 0; k < 3; k++) {
      for (let c = 0; c < 3; c++) p[k][c] = positions[index[t + k] * 3 + c] - CENTRE[c];
      az.push(Math.atan2(p[k][0], p[k][2]));
      polar.push(Math.acos(p[k][1] / Math.hypot(...p[k])));
    }
    const pole = Math.min(...polar) < 0.12;
    for (let k = 1; k < 3; k++) {
      if (az[k] - az[0] > Math.PI) az[k] -= 2 * Math.PI;
      if (az[0] - az[k] > Math.PI) az[k] += 2 * Math.PI;
    }
    const v0 = Math.max(0, Math.floor((Math.min(...polar) / MAX_POLAR) * ROWS) - (pole ? 9 : 0)),
      v1 = Math.min(ROWS, Math.ceil((Math.max(...polar) / MAX_POLAR) * ROWS)),
      turn = COLUMNS / (2 * Math.PI),
      u0 = pole ? 0 : Math.floor((Math.min(...az) + Math.PI) * turn),
      u1 = pole ? COLUMNS - 1 : Math.ceil((Math.max(...az) + Math.PI) * turn);
    const [a, b, c] = p,
      ab = b.map((v, i) => v - a[i]),
      ac = c.map((v, i) => v - a[i]);
    for (let y = v0; y <= v1; y++)
      for (let x = u0; x <= u1; x++) {
        const d = direction((x / COLUMNS) * 2 * Math.PI - Math.PI, (y / ROWS) * MAX_POLAR),
          h = cross(d, ac),
          det = dot(ab, h);
        if (Math.abs(det) < 1e-14) continue;
        const s = a.map(v => -v),
          u = dot(s, h) / det,
          q = cross(s, ab),
          w = dot(d, q) / det,
          r = dot(ac, q) / det;
        if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6 || r < 0.02) continue;
        const at = y * row + ((x + COLUMNS * 2) % COLUMNS);
        first[at] = Math.min(first[at], r);
        last[at] = Math.max(last[at], r);
      }
  }
  // Le sommet est un seul point.
  for (const map of [first, last]) map.fill(map.slice(row, row * 2).reduce((s, v) => s + v, 0) / row, 0, row);
  return { first, last };
}
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const direction = (azimuth, polar) => [
  Math.sin(polar) * Math.sin(azimuth),
  Math.cos(polar),
  Math.sin(polar) * Math.cos(azimuth),
];
const maps = radii();
function read(map, d) {
  const u = ((Math.atan2(d[0], d[2]) + Math.PI) / (2 * Math.PI)) * COLUMNS,
    v = Math.min((Math.acos(Math.max(-1, Math.min(1, d[1]))) / MAX_POLAR) * ROWS, ROWS - 1e-6),
    x = Math.floor(u),
    y = Math.floor(v),
    fx = u - x,
    fy = v - y,
    at = (i, j) => map[j * COLUMNS + (i % COLUMNS)];
  return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy;
}
/** Rayon du crâne (ou du cou) dans une direction unitaire. */
export const scalp = d => read(maps.first, d);
export const outer = d => read(maps.last, d);

/** Dos du buste (cou et épaules, sous 1,56 m) : z le plus en arrière, en fonction de x et y. */
const CELL = 0.004,
  WIDE = 100,
  TALL = 60,
  LOW = 1.33;
const wall = (() => {
  const { positions, index } = mesh,
    map = new Float64Array(WIDE * TALL).fill(Infinity);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => positions.slice(index[t + k] * 3, index[t + k] * 3 + 3));
    if (Math.min(a[1], b[1], c[1]) > 1.57 || Math.max(a[2], b[2], c[2]) > 0.03) continue;
    for (let i = 0; i <= 6; i++)
      for (let j = 0; j <= 6 - i; j++) {
        const [x, y, z] = [0, 1, 2].map(k => a[k] + ((b[k] - a[k]) * i + (c[k] - a[k]) * j) / 6),
          u = Math.round(x / CELL + WIDE / 2),
          v = Math.round((y - LOW) / CELL);
        if (u >= 0 && u < WIDE && v >= 0 && v < TALL) map[v * WIDE + u] = Math.min(map[v * WIDE + u], z);
      }
  }
  // Sous le bord du buste, la dernière ligne connue se prolonge.
  for (let v = TALL - 2; v >= 0; v--)
    for (let u = 0; u < WIDE; u++) if (map[v * WIDE + u] === Infinity) map[v * WIDE + u] = map[(v + 1) * WIDE + u];
  return map;
})();
export function back(x, y) {
  const u = clampTo(x / CELL + WIDE / 2, WIDE - 1.001),
    v = clampTo((y - LOW) / CELL, TALL - 1.001),
    i = Math.floor(u),
    j = Math.floor(v),
    at = (a, b) => Math.min(0.05, wall[b * WIDE + a]);
  if (y > 1.55) return Infinity;
  return (
    (at(i, j) * (1 - u + i) + at(i + 1, j) * (u - i)) * (1 - v + j) +
    (at(i, j + 1) * (1 - u + i) + at(i + 1, j + 1) * (u - i)) * (v - j)
  );
}
function clampTo(x, most) {
  return Math.max(0, Math.min(most, x));
}
/** Cou, vu de son axe : rayon de la peau selon la hauteur et l'azimut, entre `NECK.low` et `NECK.high` ; 0 ailleurs. */
export const NECK = { z: 0.008, low: 1.47, high: 1.575 };
const RING = 120,
  LEVELS = Math.round((NECK.high - NECK.low) / 0.0025);
let collar = null;
function measureNeck() {
  const map = new Float64Array(RING * (LEVELS + 1)),
    { positions, index } = mesh;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => positions.subarray(index[t + k] * 3, index[t + k] * 3 + 3));
    if (Math.max(a[1], b[1], c[1]) < NECK.low - 0.003 || Math.min(a[1], b[1], c[1]) > NECK.high + 0.003) continue;
    const reach = Math.max(...[a, b, c].flatMap((p, k, all) => all.map(q => Math.hypot(...p.map((v, i) => v - q[i]))))),
      steps = Math.max(1, Math.ceil(reach / 0.0012));
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps,
          v = j / steps,
          [x, y, z] = a.map((p, k) => p * (1 - u - v) + b[k] * u + c[k] * v),
          level = Math.round((y - NECK.low) / 0.0025);
        if (level < 0 || level > LEVELS) continue;
        const at = level * RING + (Math.round((Math.atan2(x, z - NECK.z) / (2 * Math.PI)) * RING + RING) % RING);
        map[at] = Math.max(map[at], Math.hypot(x, z - NECK.z));
      }
  }
  return map;
}
export function neck(x, y, z) {
  if (y < NECK.low || y > NECK.high) return 0;
  collar ??= measureNeck();
  const u = (Math.atan2(x, z - NECK.z) / (2 * Math.PI)) * RING + RING,
    level = Math.round((y - NECK.low) / 0.0025) * RING,
    i = Math.floor(u);
  return Math.max(collar[level + (i % RING)], collar[level + ((i + 1) % RING)]);
}
