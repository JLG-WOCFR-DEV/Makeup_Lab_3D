// Lecture locale des grooms Epic extraits par scripts/run-groom-strand-export.py, en mètres, Y en haut, repère des cartes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { CENTRE } from './mts1.mjs';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const SOURCES = `${ROOT}assets-source/metahuman/hair-strands-20261219/`;
export const HAIR = `${ROOT}apps/web-studio/public/assets/avatars/makeup-neutral/hair/`;
export const manifest = JSON.parse(readFileSync(`${HAIR}manifest.json`, 'utf8'));
const profile = JSON.parse(readFileSync(`${ROOT}apps/web-studio/src/hair-profile.json`, 'utf8'));
export { CENTRE };
const { columns, rows, maxPolar } = profile,
  row = columns + 1;
export const GRID = { columns, rows, maxPolar, row };
export const scalpRadii = Float64Array.from({ length: row * (rows + 1) }, (_, i) =>
  Math.hypot(...[0, 1, 2].map(c => profile.points[i * 3 + c] - CENTRE[c])),
);
/** Direction depuis le centre du crâne : rayon, angle polaire et position dans la grille. */
export function locate(x, y, z) {
  const dx = x - CENTRE[0],
    dy = y - CENTRE[1],
    dz = z - CENTRE[2],
    radius = Math.hypot(dx, dy, dz),
    polar = Math.acos(Math.max(-1, Math.min(1, dy / radius)));
  return {
    radius,
    polar,
    u: (((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) % 1) * columns,
    v: Math.min((polar / maxPolar) * rows, rows - 1e-5),
  };
}
export function sample(grid, { u, v }) {
  const x = Math.floor(u),
    y = Math.floor(v),
    fx = u - x,
    fy = v - y,
    at = y * row + x,
    next = Math.min(x + 1, columns) - x;
  return (
    (grid[at] * (1 - fx) + grid[at + next] * fx) * (1 - fy) +
    (grid[at + row] * (1 - fx) + grid[at + row + next] * fx) * fy
  );
}
export function loadGroom(style) {
  const file = readFileSync(`${SOURCES}${style}.strands`),
    buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
    [magic, strands, count] = new Uint32Array(buffer, 0, 4);
  if (magic !== 0x314d5247) throw Error(`En-tête inattendu : ${style}`);
  const raw = new Float32Array(buffer, 16, count * 3),
    points = new Float64Array(count * 3),
    height = manifest.styles[style].fit.heightOffsetMetres;
  // Unreal : centimètres, Z en haut. Même passage que le FBX des cartes.
  for (let i = 0; i < count; i++) {
    points[i * 3] = raw[i * 3] * 0.01;
    points[i * 3 + 1] = raw[i * 3 + 2] * 0.01 + height;
    points[i * 3 + 2] = raw[i * 3 + 1] * 0.01;
  }
  let at = 16 + count * 16 + strands * 20;
  const counts = new Uint16Array(buffer, at, strands),
    groups = new Uint8Array(buffer, at + strands * 2, strands),
    radii = new Float32Array(buffer, 16 + count * 12, count),
    starts = new Uint32Array(strands + 1);
  for (let s = 0; s < strands; s++) starts[s + 1] = starts[s] + counts[s];
  if (starts[strands] !== count) throw Error(`Points incohérents : ${style}`);
  return { strands, starts, points, groups, radii };
}
/** Positions des cartes livrées, pour contrôler le repère. */
export function cardPositions(style) {
  let file = readFileSync(`${HAIR}${manifest.styles[style].geometry}`);
  if (file[0] === 0x1f) file = gunzipSync(file);
  const size = file.readUInt32LE(12),
    json = JSON.parse(file.subarray(20, 20 + size).toString()),
    binary = file.subarray(28 + size),
    // Le nœud de chaque maillage porte l'échelle des centimètres.
    scale = json.nodes[0].scale?.[0] ?? 1,
    out = [];
  for (const mesh of json.meshes)
    for (const primitive of mesh.primitives) {
      const a = json.accessors[primitive.attributes.POSITION],
        view = json.bufferViews[a.bufferView],
        from = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
      for (let i = 0; i < a.count * 3; i++) out.push(binary.readFloatLE(from + i * 4) * scale);
    }
  return out;
}
