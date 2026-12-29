import type { SkinFootprint } from '../../../packages/domain/src/skin-width';

/**
 * skin-width-v1 (OP-26) : ce que mesure l'atlas autour de chaque point, en mm sur la peau au repos. L'atlas s'étire d'une
 * zone à l'autre et n'a pas la même échelle dans les deux sens ; le geste enregistre donc, à chaque échantillon, l'ovale
 * de l'atlas qui donne un rond de la taille annoncée sur la peau. Lecture seule : rien ici ne touche au solveur.
 */
export const SKIN_WIDTH_MAP = {
  /** Échelle annoncée par l'interface (`formatBrushDiameter`). */
  mmPerUnit: 210,
  /** Nœuds de peau dépliée, puis de la table lue au pinceau. */
  skin: 512,
  nodes: 256,
  /** Demi-distance de mesure, en nœuds de peau : lisse les triangles sans effacer les zones. */
  reach: 2,
  blurs: 1,
  /** Demi-axe le plus fin, en cellules de peinture : au-dessous, la grille ne sait plus dessiner le trait. */
  cells: 2,
} as const;
const { skin: S, nodes: N } = SKIN_WIDTH_MAP;

/** Triangles de peau : trois sommets et leurs coordonnées d'atlas (v vers le haut). */
export interface SkinTriangles {
  ids: ArrayLike<number>;
  coords: ArrayLike<number>;
}
/** `at` : ovale de l'atlas pour un pinceau de rayon `radius`, ou `null` hors de la peau mesurée. */
export interface SkinWidths {
  at(u: number, v: number, radius: number): SkinFootprint | null;
}

/** Racine inverse d'une métrique symétrique, valeurs propres bornées par `scale`. */
function shape(e: number, f: number, g: number, scale: (value: number) => number): [number, number, number] {
  const mean = (e + g) / 2,
    gap = Math.hypot((e - g) / 2, f),
    axis = 0.5 * Math.atan2(2 * f, e - g),
    c = Math.cos(axis),
    s = Math.sin(axis),
    p = scale(mean + gap),
    q = scale(mean - gap);
  return [p * c * c + q * s * s, (p - q) * c * s, p * s * s + q * c * c];
}
function unfold({ ids, coords }: SkinTriangles, position: ArrayLike<number>, mm: number) {
  const grid = new Float32Array(S * S * 3).fill(NaN);
  for (let t = 0; t < ids.length; t += 3) {
    const o = t * 2,
      x0 = coords[o]! * (S - 1),
      y0 = coords[o + 1]! * (S - 1),
      x1 = coords[o + 2]! * (S - 1),
      y1 = coords[o + 3]! * (S - 1),
      x2 = coords[o + 4]! * (S - 1),
      y2 = coords[o + 5]! * (S - 1),
      area = (x0 - x2) * (y1 - y2) - (y0 - y2) * (x1 - x2);
    if (Math.abs(area) < 1e-9) continue;
    const p = ids[t]! * 3,
      q = ids[t + 1]! * 3,
      r = ids[t + 2]! * 3,
      top = Math.min(S - 1, Math.floor(Math.max(y0, y1, y2))),
      right = Math.min(S - 1, Math.floor(Math.max(x0, x1, x2)));
    for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); y <= top; y++)
      for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); x <= right; x++) {
        const a = ((x - x2) * (y1 - y2) - (y - y2) * (x1 - x2)) / area,
          b = ((x0 - x2) * (y - y2) - (y0 - y2) * (x - x2)) / area,
          c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        for (let k = 0; k < 3; k++)
          grid[(y * S + x) * 3 + k] = mm * (position[p + k]! * a + position[q + k]! * b + position[r + k]! * c);
      }
  }
  return grid;
}
/** Logarithme de la métrique, par nœud ; `NaN` sans peau voisine. */
function metrics(grid: Float32Array) {
  const { reach } = SKIN_WIDTH_MAP,
    out = new Float32Array(N * N * 3).fill(NaN),
    known = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && !Number.isNaN(grid[(y * S + x) * 3]!),
    slope = [0, 0, 0, 0, 0, 0];
  /** Pente de la peau dans un sens ; d'un seul côté au bord d'une ouverture. */
  const measure = (x: number, y: number, dx: number, dy: number, into: number) => {
    let ax = x,
      ay = y,
      bx = x,
      by = y;
    for (let k = 1; k <= reach && known(x + dx * k, y + dy * k); k++) [ax, ay] = [x + dx * k, y + dy * k];
    for (let k = 1; k <= reach && known(x - dx * k, y - dy * k); k++) [bx, by] = [x - dx * k, y - dy * k];
    const span = (ax - bx + ay - by) / (S - 1);
    if (!span) return false;
    for (let k = 0; k < 3; k++) slope[into + k] = (grid[(ay * S + ax) * 3 + k]! - grid[(by * S + bx) * 3 + k]!) / span;
    return true;
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = Math.round((i / (N - 1)) * (S - 1)),
        y = Math.round((j / (N - 1)) * (S - 1));
      if (!known(x, y) || !measure(x, y, 1, 0, 0) || !measure(x, y, 0, 1, 3)) continue;
      const dot = (a: number, b: number) =>
        slope[a]! * slope[b]! + slope[a + 1]! * slope[b + 1]! + slope[a + 2]! * slope[b + 2]!;
      out.set(
        shape(dot(0, 0), dot(0, 3), dot(3, 3), value => Math.log(Math.max(1, value))),
        (j * N + i) * 3,
      );
    }
  return out;
}
/** Moyenne des voisins connus : lisse, ou prolonge seulement les nœuds vides. */
function spread(values: Float32Array, channels: number, fill: boolean) {
  const out = values.slice();
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const at = (j * N + i) * channels,
        empty = Number.isNaN(values[at]!);
      if (empty !== fill) continue;
      for (let c = 0; c < channels; c++) {
        let sum = 0,
          weight = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const x = i + dx,
              y = j + dy;
            if (x < 0 || y < 0 || x >= N || y >= N) continue;
            const value = values[(y * N + x) * channels + c]!;
            if (Number.isNaN(value)) continue;
            const w = (2 - Math.abs(dx)) * (2 - Math.abs(dy));
            sum += value * w;
            weight += w;
          }
        if (weight) out[at + c] = sum / weight;
      }
    }
  return out;
}

/**
 * `mm` : millimètres par unité de `position`. `cell(u, v)` : taille d'une cellule de peinture à cet endroit, en unité
 * d'atlas ; 0 hors des zones maquillables.
 */
export function skinWidths(
  triangles: SkinTriangles,
  position: ArrayLike<number>,
  mm: number,
  cell: (u: number, v: number) => number,
  bounds: { min: number; max: number },
): SkinWidths {
  let table = metrics(unfold(triangles, position, mm));
  for (let k = 0; k < SKIN_WIDTH_MAP.blurs; k++) table = spread(table, 3, false);
  for (let k = 0; k < 4; k++) table = spread(table, 3, true);
  let cells = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells[j * N + i] = cell(i / (N - 1), j / (N - 1)) || NaN;
  // Une paupière est peinte quatre fois plus fin que la peau voisine : passer de l'une à l'autre sans marche.
  for (let k = 0; k < 3; k++) cells = spread(cells, 1, true);
  for (let k = 0; k < 3; k++) cells = spread(cells, 1, false);
  return {
    at(u, v, radius) {
      const x = Math.min(N - 1.001, Math.max(0, u * (N - 1))),
        y = Math.min(N - 1.001, Math.max(0, v * (N - 1))),
        i = Math.floor(x),
        j = Math.floor(y),
        sum = [0, 0, 0, 0];
      let weight = 0;
      for (let corner = 0; corner < 4; corner++) {
        const right = corner & 1,
          up = corner >> 1,
          node = (j + up) * N + i + right,
          w = (right ? x - i : 1 - x + i) * (up ? y - j : 1 - y + j);
        if (!w || Number.isNaN(table[node * 3]!) || Number.isNaN(cells[node]!)) continue;
        weight += w;
        for (let c = 0; c < 3; c++) sum[c]! += table[node * 3 + c]! * w;
        sum[3]! += cells[node]! * w;
      }
      if (weight < 1e-3) return null;
      const finest = Math.min(1, (SKIN_WIDTH_MAP.cells * sum[3]!) / weight / radius),
        low = Math.max(bounds.min, finest),
        ovale = shape(sum[0]! / weight, sum[1]! / weight, sum[2]! / weight, value =>
          Math.min(bounds.max, Math.max(low, SKIN_WIDTH_MAP.mmPerUnit * Math.exp(-value / 2))),
        );
      return ovale.map(value => Math.round(value * 1e4) / 1e4) as unknown as SkinFootprint;
    },
  };
}

/** Attributs lus : `lidUV` porte l'UV de peinture corrigé, `alarUV` les ailes du nez. */
type Attribute = { array: ArrayLike<number>; itemSize: number; version?: number };
interface SkinGeometry {
  index: { array: ArrayLike<number> } | null;
  userData: Record<string, unknown>;
  getAttribute(name: string): unknown;
}
/** Garde la table du visage affiché ; refaite quand sa forme ou ses coordonnées de peinture changent. */
export class SkinWidthTable {
  private key = '';
  /** Deux visages partagent leur topologie et leurs numéros de version : seul l'objet les distingue. */
  private geometry: SkinGeometry | null = null;
  private widths: SkinWidths | null = null;
  /** Durée du dernier calcul, en ms. */
  cost = 0;
  of(
    geometry: SkinGeometry,
    mm: number,
    cell: (u: number, v: number) => number,
    bounds: { min: number; max: number },
  ): SkinWidths | null {
    const read = (name: string) => geometry.getAttribute(name) as Attribute | undefined,
      position = read('position'),
      lid = read('lidUV'),
      alar = geometry.userData.boundaryAccess ? read('alarUV') : undefined,
      index = geometry.index?.array;
    if (!position || !lid || !index || position.itemSize !== 3) return null;
    // L'échelle est relue sur la matrice de la tête, qui bouge : sans arrondi, chaque image referait la table.
    mm = Math.round(mm * 1e3) / 1e3;
    const key = [mm, position.version, lid.version, alar?.version, position.array.length].join();
    if (this.widths && geometry === this.geometry && key === this.key) return this.widths;
    const started = performance.now(),
      ids: number[] = [],
      coords: number[] = [];
    const inside = (uv: Attribute, id: number) => {
      const u = uv.array[id * uv.itemSize]!,
        v = uv.array[id * uv.itemSize + 1]!;
      return u >= 0 && u <= 1 && v >= 0 && v <= 1;
    };
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t]!,
        b = index[t + 1]!,
        c = index[t + 2]!,
        uv = [lid, alar].find(entry => entry && inside(entry, a) && inside(entry, b) && inside(entry, c));
      if (!uv) continue;
      ids.push(a, b, c);
      for (const id of [a, b, c]) coords.push(uv.array[id * uv.itemSize]!, 1 - uv.array[id * uv.itemSize + 1]!);
    }
    this.widths = skinWidths({ ids, coords }, position.array, mm, cell, bounds);
    this.key = key;
    this.geometry = geometry;
    this.cost = performance.now() - started;
    return this.widths;
  }
}
