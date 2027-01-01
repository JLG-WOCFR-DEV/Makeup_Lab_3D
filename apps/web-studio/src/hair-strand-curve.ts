import { HEAD_CENTRE } from './hair-scalp-geometry';
import type { StrandSet } from './hair-strands';

/**
 * strand-curve-v1 : arrondit les mèches d'une coupe au chargement. Les fichiers ne gardent que les points utiles de chaque
 * courbe (1 mm d'écart toléré) ; reliés par des segments droits, les grands crans montraient leurs angles. Une courbe passe
 * ici par les mêmes points, qui ne bougent pas, et n'en ajoute que là où la mèche tourne et se voit : arrondir aussi les
 * mèches cachées coûtait 4 ms par image. Le fichier ne grossit pas.
 * Changer une constante exige un nouveau modèle.
 */
export const STRAND_CURVE = {
  model: 'strand-curve-v1',
  /** Virage le plus fort laissé entre deux segments, en radians. */
  turn: (12 * Math.PI) / 180,
  /** Morceaux d'un segment au plus, et longueur sous laquelle un angle ne se voit pas, en mètres. */
  most: 4,
  short: 0.004,
  /** Couches de cheveux au-dessus d'un point, à partir desquelles il est caché. */
  hidden: 1,
  /** Cases du relevé : angle autour de la tête (radians), hauteur et épaisseur (mètres). */
  around: Math.PI / 30,
  rise: 0.01,
  thick: 0.003,
} as const;
/** Coupes à grandes ondulations ; les autres gardent exactement leurs points. */
export const ROUNDED: ReadonlySet<string> = new Set(['atelier-hollywood', 'atelier-ponytail']);

type CurveSettings = { [K in keyof typeof STRAND_CURVE]: K extends 'model' ? string : number };
/**
 * 1 pour chaque point visible de l'extérieur : la surface des mèches plus éloignées que lui, dans sa case autour de la
 * tête, n'atteint pas une couche. Au-dessus du centre du crâne, l'éloignement se mesure depuis ce centre ; en dessous,
 * depuis l'axe du cou.
 */
export function shownPoints(
  { count, starts, points, width, widths }: StrandSet,
  settings: CurveSettings = STRAND_CURVE,
) {
  const { hidden, around, rise, thick } = settings,
    total = starts[count]!,
    place = new Int32Array(total),
    shelf = new Uint8Array(total),
    shown = new Uint8Array(total),
    columns = Math.ceil((2 * Math.PI) / around),
    rows = 128,
    shelves = 128,
    cover = new Float32Array(columns * rows * shelves);
  for (let s = 0; s < count; s++) {
    const wide = width * ((widths?.[s] ?? 255) / 255);
    for (let i = starts[s]!; i < starts[s + 1]!; i++) {
      const x = points[i * 3]! - HEAD_CENTRE.x,
        y = points[i * 3 + 1]! - HEAD_CENTRE.y,
        z = points[i * 3 + 2]! - HEAD_CENTRE.z,
        flat = Math.sqrt(x * x + z * z),
        far = y > 0 ? Math.sqrt(flat * flat + y * y) : flat,
        // Rangées : du sommet vers le bas, en longueur d'arc sur un crâne de 10 cm puis en hauteur.
        down = y > 0 ? 0.1 * Math.atan2(flat, y) : 0.05 * Math.PI - y,
        column = Math.min(columns - 1, Math.floor((Math.atan2(x, z) + Math.PI) / around)),
        row = Math.min(rows - 1, Math.floor(down / rise)),
        next = i + 1 < starts[s + 1]! ? i + 1 : i - 1,
        long = Math.hypot(
          points[next * 3]! - points[i * 3]!,
          points[next * 3 + 1]! - points[i * 3 + 1]!,
          points[next * 3 + 2]! - points[i * 3 + 2]!,
        );
      place[i] = (row * columns + column) * shelves;
      shelf[i] = Math.min(shelves - 1, Math.floor(far / thick));
      cover[place[i]! + shelf[i]!]! += (wide * long) / (Math.max(flat, 0.02) * around * rise);
    }
  }
  // Couches au-dessus de chaque étage, de l'extérieur vers la tête.
  for (let cell = 0; cell < cover.length; cell += shelves)
    for (let k = shelves - 1, above = 0; k >= 0; k--) {
      const here = cover[cell + k]!;
      cover[cell + k] = above;
      above += here;
    }
  for (let i = 0; i < total; i++) shown[i] = cover[place[i]! + shelf[i]!]! < hidden ? 1 : 0;
  return shown;
}

/** La même coupe, mèches arrondies ; l'ordre, les largeurs, les racines et les pointes restent les mêmes. */
export function roundStrands(set: StrandSet, settings: CurveSettings = STRAND_CURVE): StrandSet {
  const { turn, most, short } = settings,
    { count, points } = set,
    shown = shownPoints(set, settings),
    total = set.starts[count]!,
    starts = new Uint32Array(count + 1),
    out = new Float32Array(total * most * 3),
    length = new Float64Array(total),
    chord = new Float64Array(total * 3),
    tangent = new Float64Array(total * 3),
    /** Angle entre la tangente au point `t` et le segment `k`. */
    between = (t: number, k: number) => {
      const [x, y, z] = [tangent[t]!, tangent[t + 1]!, tangent[t + 2]!],
        dot = x * chord[k]! + y * chord[k + 1]! + z * chord[k + 2]!;
      return Math.acos(Math.max(-1, Math.min(1, dot / (Math.sqrt(x * x + y * y + z * z) || 1))));
    };
  let at = 0;
  for (let s = 0; s < count; s++) {
    const from = set.starts[s]!,
      last = set.starts[s + 1]! - 1,
      curved = last - from > 1;
    for (let i = from; i < last; i++) {
      const p = i * 3,
        x = points[p + 3]! - points[p]!,
        y = points[p + 4]! - points[p + 1]!,
        z = points[p + 5]! - points[p + 2]!,
        long = Math.sqrt(x * x + y * y + z * z),
        scale = 1 / (long || 1);
      length[i] = long;
      chord[p] = x * scale;
      chord[p + 1] = y * scale;
      chord[p + 2] = z * scale;
    }
    // Tangente de la parabole qui passe par trois points voisins : juste même quand leur espacement varie.
    if (curved) {
      for (let i = from + 1; i < last; i++) {
        const before = length[i - 1]!,
          after = length[i]!,
          scale = 1 / (before + after || 1);
        for (let p = i * 3; p < i * 3 + 3; p++) tangent[p] = (chord[p - 3]! * after + chord[p]! * before) * scale;
      }
      for (let c = 0; c < 3; c++) {
        const first = from * 3 + c,
          end = last * 3 + c;
        tangent[first] = 2 * chord[first]! - tangent[first + 3]!;
        tangent[end] = 2 * chord[end - 3]! - tangent[end - 3]!;
      }
    }
    for (let i = from; i < last; i++) {
      const p = i * 3,
        long = length[i]!;
      out[at++] = points[p]!;
      out[at++] = points[p + 1]!;
      out[at++] = points[p + 2]!;
      if (!curved || long < short || !(shown[i]! | shown[i + 1]!)) continue;
      const parts = Math.min(
        most,
        Math.ceil((between(p, p) + between(p + 3, p)) / turn),
        Math.ceil((2 * long) / short),
      );
      for (let k = 1; k < parts; k++) {
        const t = k / parts,
          a = t * t,
          b = a * t,
          near = 2 * b - 3 * a + 1,
          leave = (b - 2 * a + t) * long,
          arrive = (b - a) * long;
        for (let c = p; c < p + 3; c++)
          out[at++] = near * points[c]! + (1 - near) * points[c + 3]! + leave * tangent[c]! + arrive * tangent[c + 3]!;
      }
    }
    for (let c = last * 3; c < last * 3 + 3; c++) out[at++] = points[c]!;
    starts[s + 1] = at / 3;
  }
  return { ...set, starts, points: out.slice(0, at) };
}
