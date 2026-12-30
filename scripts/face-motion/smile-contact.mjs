// Dents et lèvres vues de face, sans navigateur : ce qui se découvre, et ce qui passerait à travers une lèvre.
import { join } from 'node:path';
import { readPNG } from '../makeup-edges.mjs';
import { readGLB } from './glb-reader.mjs';

/** Fenêtre de la bouche (cm) et pas de la grille (0,2 mm). */
const HALF = 4,
  TALL = 3.2,
  STEP = 0.02,
  /** Rangées de dents en UV0, comme `tooth-enamel.ts`. */
  UPPER = 0.2,
  LOWER = 0.39,
  /** Vert sur rouge, en lumière linéaire : l'émail est à 0,77, la gencive à 0,25 ; milieu des bornes de `tooth-enamel.ts`. */
  WHITE = 0.59;
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Vrai là où la carte de couleur des dents montre de l'émail. La rangée du haut de l'atlas porte aussi de la gencive. */
function enamelMap(file) {
  const { width, height, data } = readPNG(file),
    bytes = data.length / (width * height),
    white = new Uint8Array(width * height);
  for (let i = 0; i < white.length; i++)
    white[i] = linear(data[i * bytes + 1] / 255) > WHITE * linear(data[i * bytes] / 255) ? 1 : 0;
  return (u, v) =>
    white[
      Math.min(height - 1, Math.max(0, Math.floor(v * height))) * width +
        Math.min(width - 1, Math.max(0, Math.floor(u * width)))
    ] === 1;
}

/** Triangles et UV0 des surfaces `skin` et `teeth`, relus une fois par visage. */
export function mouthOf({ directory, manifest, surfaces, meshes }) {
  const skin = surfaces.find(surface => surface.id === 'skin'),
    teeth = surfaces.find(surface => surface.id === 'teeth');
  const { json, acc } = readGLB(join(directory, manifest.geometry));
  for (const mesh of json.meshes)
    for (const p of mesh.primitives)
      if (json.materials[p.material].name.includes('teeth')) teeth.uv0 = acc(p.attributes.TEXCOORD_0);
  const rest = {
    skin: meshes.get(skin.dna).rest,
    teeth: meshes.get(teeth.dna).rest,
  };
  // Centre des couronnes, au repos : milieu de la rangée du haut, devant.
  let y = 0,
    n = 0;
  for (let i = 0; i < teeth.match.length; i++) {
    const k = teeth.match[i] * 3;
    if (teeth.uv0[i * 2 + 1] < UPPER && Math.abs(rest.teeth[k]) < 0.6) {
      y += rest.teeth[k + 1];
      n++;
    }
  }
  const mouth = {
    skin,
    teeth,
    rest,
    centre: y / n,
    enamel: enamelMap(join(directory, manifest.textures.teethColor.file)),
  };
  mouth.still = raster(mouth, rest);
  // Peau vue de face au repos : ces triangles-là ne doivent jamais passer derrière une dent.
  mouth.outer = new Uint8Array(skin.indices.length / 3);
  for (const id of mouth.still.skinId) if (id >= 0) mouth.outer[id] = 1;
  return mouth;
}

function fill(surface, positions, centre, only = null) {
  const width = Math.round((2 * HALF) / STEP),
    height = Math.round((2 * TALL) / STEP),
    depth = new Float32Array(width * height).fill(-Infinity),
    ids = new Int32Array(width * height).fill(-1),
    // Place du point dans son triangle : poids des deuxième et troisième sommets.
    second = new Float32Array(width * height),
    third = new Float32Array(width * height);
  const { indices, match } = surface;
  for (let t = 0; t < indices.length; t += 3) {
    if (only && !only[t / 3]) continue;
    const [a, b, c] = [match[indices[t]] * 3, match[indices[t + 1]] * 3, match[indices[t + 2]] * 3];
    const at = k => [(positions[k] + HALF) / STEP, (positions[k + 1] - centre + TALL) / STEP, positions[k + 2]];
    const [ax, ay, az] = at(a),
      [bx, by, bz] = at(b),
      [cx, cy, cz] = at(c);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!(area > 1e-9)) continue; // de dos
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx))),
      y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area,
          v = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area,
          w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const z = u * az + v * bz + w * cz,
          p = y * width + x;
        if (z > depth[p]) {
          depth[p] = z;
          ids[p] = t / 3;
          second[p] = v;
          third[p] = w;
        }
      }
  }
  return { width, height, depth, ids, second, third };
}

function raster(mouth, positions, only = null) {
  const skin = fill(mouth.skin, positions.skin, mouth.centre, only),
    teeth = fill(mouth.teeth, positions.teeth, mouth.centre);
  return {
    ...skin,
    skinId: skin.ids,
    teethDepth: teeth.depth,
    teethId: teeth.ids,
    second: teeth.second,
    third: teeth.third,
  };
}

/** Pose linéaire, comme un morph au poids `share`. */
export const blended = (rest, target, share) => target.map((value, i) => rest[i] + (value - rest[i]) * share);

/**
 * Mesure d'une pose, en mm et mm² : émail découvert en haut et en bas, gencive (reconnue à sa couleur), hauteur d'émail
 * découverte sur les incisives, gencive au-dessus d'elles (médiane et plus haute colonne sur dix),
 * et `pierce` : dents devant une peau qui était visible au repos.
 */
export function measureMouth(mouth, positions) {
  const view = raster(mouth, positions),
    outer = raster(mouth, positions, mouth.outer),
    { uv0, indices } = mouth.teeth,
    cell = (STEP * 10) ** 2;
  const out = { upper: 0, lower: 0, gum: 0, pierce: 0, pierceMm: 0 };
  const columns = new Map(),
    gums = new Map();
  for (let p = 0; p < view.depth.length; p++) {
    const id = view.teethId[p];
    if (id < 0) continue;
    if (outer.skinId[p] >= 0 && view.teethDepth[p] > outer.depth[p]) {
      out.pierce += cell;
      out.pierceMm = Math.max(out.pierceMm, (view.teethDepth[p] - outer.depth[p]) * 10);
    }
    if (view.teethDepth[p] <= view.depth[p]) continue;
    const [a, b, c] = [0, 1, 2].map(k => indices[id * 3 + k] * 2),
      [y, z] = [view.second[p], view.third[p]],
      at = k => uv0[a + k] * (1 - y - z) + uv0[b + k] * y + uv0[c + k] * z,
      v = at(1),
      x = p % view.width,
      front = Math.abs((x * STEP - HALF) * 10) < 7;
    if (!mouth.enamel(at(0), v)) {
      out.gum += cell;
      if (front && v < UPPER) gums.set(x, (gums.get(x) ?? 0) + STEP * 10);
    } else if (v < UPPER) {
      out.upper += cell;
      if (front) columns.set(x, (columns.get(x) ?? 0) + STEP * 10);
    } else if (v < LOWER) out.lower += cell;
  }
  const heights = [...columns.values()].sort((a, b) => a - b);
  out.incisors = heights[heights.length >> 1] ?? 0;
  const above = [...columns.keys()].map(x => gums.get(x) ?? 0).sort((a, b) => a - b);
  out.gumMm = above[above.length >> 1] ?? 0;
  out.gumHigh = above[Math.floor(above.length * 0.9)] ?? 0;
  // Largeur du sourire où une dent se voit.
  let left = Infinity,
    right = -Infinity;
  for (let p = 0; p < view.depth.length; p++)
    if (view.teethId[p] >= 0 && view.teethDepth[p] > view.depth[p]) {
      left = Math.min(left, p % view.width);
      right = Math.max(right, p % view.width);
    }
  out.width = right > left ? (right - left) * STEP * 10 : 0;
  return Object.fromEntries(Object.entries(out).map(([key, value]) => [key, +value.toFixed(2)]));
}
