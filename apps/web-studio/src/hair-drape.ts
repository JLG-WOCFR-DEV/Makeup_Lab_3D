/**
 * hair-drape-fit-v1 : longueurs lâchées posées sur le buste ouvert, devant comme derrière. Une mèche garde sa longueur ;
 * elle glisse sur une épaule plus haute au lieu d'y entrer, et retombe d'aplomb quand l'épaule de MakeupNeutral, où la
 * coupe est dessinée, se dérobe. Sans contact ni vide, elle ne bouge pas. Mètres, repère des mèches ; sans Three, lu
 * aussi par scripts/hair-groom/falls.mjs.
 */
import { SkinField, measureSkin, shirtThickness } from './hair-salon-skin.ts';

export const HAIR_DRAPE = {
  model: 'hair-drape-fit-v1',
  /** Hauteur sous laquelle le buste compte ; au-dessus, hair-skull-fit-v3 garde déjà le crâne. */
  below: 1.56,
  /** Peau mesurée jusqu'à cette hauteur. */
  top: 1.62,
  /** Garde au-dessus de la peau ou du tissu, et épaisseur de la nappe : les mèches s'y rangent au lieu de s'écraser. */
  clearance: 0.003,
  pile: 0.013,
  /** Au-delà de cette distance, une mèche couchée n'a plus rien sous elle : elle retombe. */
  hang: [0.022, 0.045],
  /** Pente (cosinus vers le haut) à partir de laquelle elle compte comme couchée. */
  slope: [-0.85, -0.4],
  /** Part gardée vers l'avant ou l'arrière de l'épaule. */
  steer: 0.35,
  /** Cosinus entre deux pas : au-dessous, la mèche garde une part de sa direction. */
  bend: [0.75, 0.1],
  cell: 0.006,
  margin: 6,
} as const;
/**
 * hair-drape-fit-v2 : même pose pour de grandes ondulations. Un cran s'écarte du buste et file presque à plat sans
 * être couché : la pente se juge sur la corde de `chord` mètres de part et d'autre, plus longue qu'un cran, au lieu
 * du seul pas. v1 redresserait chaque cran sous l'épaule.
 */
export const HAIR_DRAPE_WAVES = { ...HAIR_DRAPE, model: 'hair-drape-fit-v2', chord: 0.055 } as const;
type Point = [number, number, number];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const G = [0, 0, 0];

/** Distance au buste seul : cou, épaules, poitrine et dos, tissu compris. */
export function bustField(positions: ArrayLike<number>, index: ArrayLike<number>) {
  const { top, cell, margin } = HAIR_DRAPE,
    kept = new Map<number, number>(),
    out: number[] = [],
    faces: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    if (Math.min(...[0, 1, 2].map(k => positions[index[t + k]! * 3 + 1]!)) > top) continue;
    for (let k = 0; k < 3; k++) {
      const i = index[t + k]!;
      let at = kept.get(i);
      if (at === undefined) {
        kept.set(i, (at = out.length / 3));
        out.push(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
      }
      faces.push(at);
    }
  }
  return new SkinField(measureSkin(out, faces, shirtThickness, cell, margin));
}

/** Rang d'une mèche dans la nappe, 0 à 1, tiré de sa racine : le même au dessin et sur chaque visage. */
export function layerOf([x, y, z]: ArrayLike<number> & Iterable<number>) {
  const wave = Math.sin(x! * 1931 + 1.7) + Math.sin(y! * 2417 + 0.4) + Math.sin(z! * 2113 + 4.1);
  return 0.5 + 0.5 * Math.sin(wave * 2.6);
}

/** Point ramené au-dessus du buste ; rendu tel quel s'il est libre. */
export function onBust(field: SkinField, q: Point, layer: number): Point {
  let p = q;
  for (let pass = 0; pass < 3; pass++) {
    const lack = HAIR_DRAPE.clearance + HAIR_DRAPE.pile * layer - field.distance(...p);
    if (lack < 1e-4) break;
    field.outward(...p, G);
    p = [p[0] + G[0]! * lack, p[1] + G[1]! * lack, p[2] + G[2]! * lack];
  }
  return p;
}

/**
 * Pente (cosinus vers le haut) de la corde longue de 2 × `reach` mètres autour de chaque point ; près d'un bout, elle
 * s'allonge de l'autre côté, sinon la pointe d'un cran passerait pour couchée.
 */
function chordSlopes(points: Float32Array, from: number, to: number, reach: number) {
  const n = (to - from) / 3,
    at = new Float64Array(n),
    slopes = new Float64Array(n),
    gap = (a: number, b: number) =>
      Math.hypot(...[0, 1, 2].map(c => points[from + b * 3 + c]! - points[from + a * 3 + c]!));
  for (let i = 1; i < n; i++) at[i] = at[i - 1]! + gap(i - 1, i);
  const long = at[n - 1]!;
  for (let i = 0, a = 0, b = 0; i < n; i++) {
    const low = Math.min(at[i]! - reach, long - 2 * reach),
      high = Math.max(at[i]! + reach, 2 * reach);
    while (a < n - 1 && at[a + 1]! <= low) a++;
    while (b < n - 1 && at[b]! < high) b++;
    slopes[i] = (points[from + b * 3 + 1]! - points[from + a * 3 + 1]!) / (gap(a, b) || 1e-9);
  }
  return slopes;
}

/** Pose en place les mèches sur ce buste ; rend le plus grand déplacement, en mètres. */
export function drapeStrands(
  { count, starts }: { count: number; starts: ArrayLike<number> },
  points: Float32Array,
  field: SkinField,
  only?: ArrayLike<number>,
  model: typeof HAIR_DRAPE | typeof HAIR_DRAPE_WAVES = HAIR_DRAPE,
) {
  const chord = 'chord' in model ? model.chord : 0;
  const { below, clearance, pile, hang, slope, steer, bend } = HAIR_DRAPE;
  let most = 0;
  for (let n = 0; n < (only?.length ?? count); n++) {
    const s = only ? only[n]! : n,
      from = starts[s]! * 3,
      to = starts[s + 1]! * 3;
    let i = from + 3;
    while (i < to && points[i + 1]! >= below) i += 3;
    if (i >= to) continue;
    const layer = layerOf(points.subarray(from, from + 3)),
      floor = clearance + pile * layer,
      way = Math.sign(points[to - 1]! + 0.012),
      trend = chord ? chordSlopes(points, from, to, chord) : null;
    // Position d'origine et position posée du point précédent.
    let [ox, oy, oz] = [points[i - 3]!, points[i - 2]!, points[i - 1]!],
      p: Point = [ox, oy, oz],
      r: Point = i > from + 3 ? [points[i - 6]!, points[i - 5]!, points[i - 4]!] : [ox, oy + 1e-3, oz],
      moved = false;
    for (; i < to; i += 3) {
      let dx = points[i]! - ox,
        dy = points[i + 1]! - oy,
        dz = points[i + 2]! - oz;
      const step = Math.hypot(dx, dy, dz) || 1e-9;
      [ox, oy, oz] = [points[i]!, points[i + 1]!, points[i + 2]!];
      // Plus rien sous elle : elle retombe, qu'elle ait touché ou non.
      const loose =
        smooth(...hang, field.distance(...p)) * smooth(...slope, trend ? trend[(i - from) / 3]! : dy / step);
      if (loose > 0.01) {
        moved = true;
        dy -= 2 * loose * step;
      }
      let l = Math.hypot(dx, dy, dz) || 1e-9,
        q: Point = moved ? [p[0] + (dx / l) * step, p[1] + (dy / l) * step, p[2] + (dz / l) * step] : [ox, oy, oz];
      // Glisse le long de la peau, à longueur constante.
      for (let pass = 0; pass < 3; pass++) {
        const lack = floor - field.distance(...q);
        if (lack < 4e-4) break;
        moved = true;
        field.outward(...q, G);
        const into = Math.min(0, (dx * G[0]! + dy * G[1]! + dz * G[2]!) / l);
        dx = q[0] + G[0]! * lack - p[0];
        dy = q[1] + G[1]! * lack - p[1];
        dz = q[2] + G[2]! * lack - p[2] + way * steer * step * smooth(0, -0.6, into);
        l = Math.hypot(dx, dy, dz) || 1e-9;
        q = [p[0] + (dx / l) * step, p[1] + (dy / l) * step, p[2] + (dz / l) * step];
      }
      if (moved) {
        q = onBust(field, q, layer * 0.9);
        // Un cheveu ne se plie pas : il tourne d'un pas sur l'autre, même au bord du buste.
        const [ax, ay, az] = [p[0] - r[0], p[1] - r[1], p[2] - r[2]],
          [bx, by, bz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
          [la, lb] = [Math.hypot(ax, ay, az) || 1e-9, Math.hypot(bx, by, bz) || 1e-9],
          stiff = 1.6 * smooth(...bend, (ax * bx + ay * by + az * bz) / la / lb);
        if (stiff > 0) {
          const [cx, cy, cz] = [bx / lb + (stiff * ax) / la, by / lb + (stiff * ay) / la, bz / lb + (stiff * az) / la],
            lc = Math.hypot(cx, cy, cz) || 1e-9;
          q = onBust(field, [p[0] + (cx / lc) * step, p[1] + (cy / lc) * step, p[2] + (cz / lc) * step], 0);
        }
        most = Math.max(most, Math.hypot(q[0] - ox, q[1] - oy, q[2] - oz));
        points[i] = q[0];
        points[i + 1] = q[1];
        points[i + 2] = q[2];
      }
      r = p;
      p = q;
    }
  }
  return most;
}
