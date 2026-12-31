import type { Carnation } from './carnation-advice';
import type { CanonicalUV } from '../../../packages/domain/src';
import { alongPath, lash, mirrorSide, type GuideStroke, type LinerSide } from './liner-guide';
import { readJSONPreference, writeJSONPreference } from './preference-store';

/**
 * crease-guide-v1 (OP-25) : fondu du creux de paupière tenu par quatre points (début, hauteur, largeur, étirement), en
 * millimètres sur la peau. Il part du vrai repli de chaque visage, mesuré œil ouvert : la ligne de pli du visage canonique
 * passe 7 à 10 mm plus haut. Au-dessus du repli, tout reste visible œil ouvert. Le guide ne dépose rien :
 * `creaseStrokes()` rend des tracés ordinaires. Réglage d'interface, hors MakeupLook et hors projet.
 */
export interface CreaseShape {
  /** Début du fondu le long de l'œil : 0 = coin interne (sans repli), 1 = coin externe. */
  start: number;
  /** Bord bas du fondu au-dessus du repli, en mm. */
  height: number;
  /** Largeur du fondu, en mm. */
  width: number;
  /** Étirement au-delà du coin externe, en mm. */
  reach: number;
  /** Intensité du voile : part du débit de l'estompe. */
  depth: number;
}
export const CREASE_LIMITS: Record<keyof CreaseShape, readonly [number, number]> = {
  // Avant un dixième de l'œil, le coin interne n'a pas de repli.
  start: [0.1, 0.6],
  height: [0, 6],
  width: [4, 10],
  reach: [0, 8],
  depth: [0.3, 1],
};
/**
 * Teintes proposées par le guide, la première en tête. Un taupe grise une peau foncée ; sur une peau très foncée, le
 * chocolat éclaircit (+1 L* mesuré), seul l'espresso ombre encore. Contrôle : `scripts/crease-shade-drive.mjs`.
 */
export const creaseShades = (carnation: Carnation): readonly string[] =>
  carnation === 'tres-foncee'
    ? ['fard-espresso', 'fard-prune']
    : carnation === 'foncee'
      ? ['fard-chocolat', 'fard-prune']
      : ['fard-chocolat', 'fard-taupe', 'fard-prune'];

/** Sources : `knowledge/maquillage/yeux.md`, R2 et R15 (pli couvert), R18 (œil rond), R20 (œil enfoncé). */
export const CREASE_PRESETS = {
  classic: { label: 'Classique', shape: { start: 0.15, height: 1.25, width: 7, reach: 2.5, depth: 0.6 } },
  hooded: { label: 'Pli couvert', shape: { start: 0.15, height: 2.5, width: 7, reach: 3, depth: 0.6 } },
  stretched: { label: 'Étiré', shape: { start: 0.4, height: 1, width: 7, reach: 7, depth: 0.7 } },
  veil: { label: 'Voile', shape: { start: 0.1, height: 1.25, width: 9, reach: 1, depth: 0.35 } },
} as const satisfies Record<string, { label: string; shape: CreaseShape }>;
export type CreasePreset = keyof typeof CREASE_PRESETS;
const DEFAULT: CreaseShape = CREASE_PRESETS.classic.shape;

/** Contact des tracés : l'estompe yeux, en couches fines. */
export const CREASE_TRACE = {
  model: 'crease-guide-v1',
  brush: 'blending',
  pressure: 0.4,
  flow: 0.8,
  brushLoad: 1,
  /** Durée d'un échantillon, en ms : assez pour qu'une passe pose toute son épaisseur. */
  pace: 150,
  /** Écart entre deux échantillons d'un tracé, en mm sur la peau : à pas constant dans l'atlas, la peau étirée pâlit. */
  step: 0.6,
  /** Largeur tenue en mm sur la peau (`brush-contact-v4`) : l'atlas s'étire de un à dix autour du repli. */
  onSkin: true,
  /** Échelle du pinceau, en mm par unité d'atlas (`SKIN_WIDTH_MAP.mmPerUnit`). */
  mmPerUnit: 210,
  /** Taille d'une couche au moins, en part de l'estompe annoncée. */
  least: 0.6,
  /** Rayon de l'estompe, en part de la largeur du fondu : le reste vient du décalage des couches. */
  radius: 0.35,
  /**
   * Couches : décalage vers le sourcil (part de la largeur), longueur depuis la tempe, et sens. Les longues vont et
   * viennent, comme un essuie-glace ; les courtes foncent le coin externe et le bas, le bord haut reste un voile.
   */
  coats: [
    { shift: 0.13, share: 1, back: false },
    { shift: 0, share: 1, back: true },
    { shift: -0.13, share: 1, back: false },
    { shift: 0, share: 1, back: true },
    { shift: -0.13, share: 1, back: false },
    { shift: 0, share: 0.7, back: true },
    { shift: -0.1, share: 0.55, back: false },
    { shift: 0, share: 0.42, back: true },
  ],
} as const;
export const creaseSettings = ({ depth }: CreaseShape) => ({ ...CREASE_TRACE, flow: CREASE_TRACE.flow * depth });

/** Bas de la zone du sourcil droit, de la queue à la tête. */
export const BROW_EDGE: readonly CanonicalUV[] = [
  { u: 0.2, v: 0.6845 },
  { u: 0.2195, v: 0.6805 },
  { u: 0.2578, v: 0.6855 },
  { u: 0.2964, v: 0.7068 },
  { u: 0.3372, v: 0.7171 },
  { u: 0.3859, v: 0.7186 },
  { u: 0.4476, v: 0.6974 },
];
const /** Peau nue gardée sous le sourcil, en mm. */
  CLEAR = 1.5,
  /** Repli cherché entre ces hauteurs au-dessus des cils, en mm. */
  FOLD: readonly [number, number] = [1, 10],
  COLUMNS = 24,
  /** Première colonne : le coin interne même n'a pas de repli. */
  FIRST = CREASE_LIMITS.start[0],
  STEPS = 40,
  /** Passes de lissage de la ligne : le fondu arrondit le coin externe au lieu de suivre sa chute. */
  SMOOTH = 24;
const UP: CanonicalUV = { u: 0, v: 1 },
  DOWN: CanonicalUV = { u: 0, v: -1 },
  /** Vers la tempe, à peine relevé (10°). */
  OUT: CanonicalUV = { u: -0.985, v: 0.174 };

/** Peau d'un côté, dans le repère de l'œil droit : voir `skin-grid.ts`. */
export interface CreaseMeasure {
  climb(from: CanonicalUV, way: CanonicalUV, mm: number): CanonicalUV;
  /** Distance entre deux points voisins, en mm sur la peau. */
  span(a: CanonicalUV, b: CanonicalUV): number;
  /** Hauteur et avancée d'un point, en mm, œil ouvert ; `null` hors de la peau. */
  profile(uv: CanonicalUV): readonly [rise: number, front: number] | null;
}
export interface CreaseSkin extends CreaseMeasure {
  /** Sortie du repli, du coin interne au coin externe : au-dessus, la peau se voit œil ouvert. */
  fold: readonly CanonicalUV[];
}
export type CreaseSkins = Record<LinerSide, CreaseSkin>;

const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));
const mix = (a: CanonicalUV, b: CanonicalUV, t: number): CanonicalUV => ({
  u: a.u + (b.u - a.u) * t,
  v: a.v + (b.v - a.v) * t,
});
/** Hauteur où la peau ressort du repli au-dessus d'un point des cils, en mm. */
function foldAbove(from: CanonicalUV, { profile, span }: CreaseMeasure): number | null {
  const step = 0.0005,
    points: { mm: number; rise: number; front: number }[] = [];
  let uv = from,
    mm = 0;
  for (let i = 0; i <= 80 && mm <= FOLD[1] + 2; i++) {
    const at = profile(uv);
    if (at) points.push({ mm, rise: at[0], front: at[1] });
    const next = { u: from.u, v: from.v + step * (i + 1) };
    mm += span(uv, next);
    uv = next;
  }
  // La peau du haut pend devant la paupière : elle redescend, puis repart vers le sourcil. Sa sortie est ce point bas.
  let top = -Infinity,
    drop = 0.15,
    exit: number | null = null;
  for (const [i, point] of points.entries()) {
    if (point.mm > FOLD[1]) break;
    if (point.rise > top) {
      top = point.rise;
      continue;
    }
    if (top - point.rise <= drop) continue;
    const next = points[i + 1];
    if (!next || next.rise > point.rise) [exit, drop] = [point.mm, top - point.rise];
  }
  if (exit !== null) return clamp(exit, FOLD);
  // Sans peau qui pend, le repli est l'angle rentrant le plus net.
  let sharp = 0.5;
  for (let i = 0; i < points.length; i++) {
    const b = points[i]!,
      a = points.filter(point => b.mm - point.mm >= 1).at(-1),
      c = points.find(point => point.mm - b.mm >= 1);
    if (!a || !c || b.mm < FOLD[0] || b.mm > FOLD[1]) continue;
    const [y1, z1, y2, z2] = [b.rise - a.rise, b.front - a.front, c.rise - b.rise, c.front - b.front],
      bend = Math.atan2(z2 * y1 - y2 * z1, y1 * y2 + z1 * z2);
    if (bend > sharp) [exit, sharp] = [b.mm, bend];
  }
  return exit;
}
/** Valeurs voisines d'une place, `r` de chaque côté ; au bout, la dernière se répète. */
const around = (list: readonly number[], i: number, r: number) =>
  Array.from({ length: 2 * r + 1 }, (_, k) => list[clamp(i + k - r, [0, list.length - 1])]!);
const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;
/** Repli d'un côté, mesuré une fois par visage ; `null` si la paupière n'en montre pas assez. */
export function creaseSkin(measure: CreaseMeasure): CreaseSkin | null {
  const lashes = Array.from({ length: COLUMNS + 1 }, (_, i) => lash(FIRST + ((1 - FIRST) * i) / COLUMNS).point),
    raw = lashes.map(point => foldAbove(point, measure)),
    known = raw.flatMap((mm, i) => (mm === null ? [] : [{ i, mm }]));
  if (known.length < COLUMNS / 2) return null;
  const filled = raw.map((mm, i) => mm ?? known.reduce((a, b) => (Math.abs(b.i - i) < Math.abs(a.i - i) ? b : a)).mm),
    steady = filled.map((_, i) => middle(around(filled, i, 2))),
    heights = steady.map((_, i) => around(steady, i, 2).reduce((sum, mm) => sum + mm, 0) / 5);
  return { ...measure, fold: lashes.map((point, i) => measure.climb(point, UP, heights[i]!)) };
}

const at = (points: readonly CanonicalUV[], share: number) => {
  const x = clamp(share, [0, 1]) * (points.length - 1),
    i = Math.min(points.length - 2, Math.floor(x));
  return mix(points[i]!, points[i + 1]!, x - i);
};
/** Bas du sourcil au-dessus d'un point. */
export function browAbove(u: number): number {
  let i = 1;
  while (i < BROW_EDGE.length - 1 && BROW_EDGE[i]!.u < u) i++;
  const a = BROW_EDGE[i - 1]!,
    b = BROW_EDGE[i]!;
  return mix(a, b, clamp((u - a.u) / (b.u - a.u), [0, 1])).v;
}
/** Longueur de peau entre deux points, par petits pas. */
const stretch = (skin: CreaseSkin, a: CanonicalUV, b: CanonicalUV) => {
  let mm = 0;
  for (let k = 0; k < 12; k++) mm += skin.span(mix(a, b, k / 12), mix(a, b, (k + 1) / 12));
  return mm;
};
/** Points répartis à égale distance sur la peau. */
function even(skin: CreaseSkin, line: readonly CanonicalUV[], steps: number) {
  const runs = [0];
  for (let i = 1; i < line.length; i++) runs.push(runs[i - 1]! + skin.span(line[i - 1]!, line[i]!));
  let i = 1;
  return Array.from({ length: steps + 1 }, (_, k) => {
    const run = (runs.at(-1)! * k) / steps;
    while (i < line.length - 1 && runs[i]! < run) i++;
    return mix(line[i - 1]!, line[i]!, (run - runs[i - 1]!) / Math.max(1e-9, runs[i]! - runs[i - 1]!));
  });
}
/** Place dans le repère du repli : part de l'œil (1 = coin externe), mm au-dessus du repli, mm vers la tempe. */
export type FoldPoint = readonly [share: number, rise: number, out?: number];
export function foldPoint(skin: CreaseSkin, [share, rise, out = 0]: FoldPoint): CanonicalUV {
  const uv = skin.climb(at(skin.fold, (share - FIRST) / (1 - FIRST)), UP, rise);
  return out > 0 ? skin.climb(uv, OUT, out) : uv;
}
/** Ligne lissée d'une bande de `width` mm, tenue sous le sourcil. */
function settled(line: readonly CanonicalUV[], width: number, skin: CreaseSkin): CanonicalUV[] {
  /** Sous le sourcil, la peau manque parfois : le fondu descend plutôt que de le toucher. */
  const settle = (uv: CanonicalUV) => {
    const short = width / 2 + CLEAR - stretch(skin, uv, { u: uv.u, v: browAbove(uv.u) });
    return short > 0 ? skin.climb(uv, DOWN, short) : uv;
  };
  let points = even(skin, line.map(settle), STEPS);
  for (let pass = 0; pass < SMOOTH; pass++)
    points = points.map((point, i) =>
      i === 0 || i === STEPS ? point : mix(point, mix(points[i - 1]!, points[i + 1]!, 0.5), 0.5),
    );
  return even(skin, points.map(settle), STEPS);
}
/** Ligne du milieu du fondu, du coin interne à la tempe (œil droit). */
export function creaseLine(shape: CreaseShape, skin: CreaseSkin): CanonicalUV[] {
  const rise = shape.height + shape.width / 2,
    from = clamp((shape.start - FIRST) / (1 - FIRST), [0, 1]),
    line = Array.from({ length: COLUMNS + 1 }, (_, i) =>
      skin.climb(at(skin.fold, from + ((1 - from) * i) / COLUMNS), UP, rise),
    ),
    corner = line.at(-1)!;
  for (let i = 1; shape.reach > 0 && i <= 8; i++) line.push(skin.climb(corner, OUT, (shape.reach * i) / 8));
  return settled(line, shape.width, skin);
}
/** Contour d'une bande passant par des places du repère du repli (conseils de « Mon profil beauté »). */
export function foldOutline(path: readonly FoldPoint[], width: number, side: LinerSide, skin: CreaseSkin) {
  const line = path.slice(1).flatMap(([share, rise, out = 0], i) => {
    const [share0, rise0, out0 = 0] = path[i]!,
      parts = Array.from({ length: 12 }, (_, k) => (k + (i ? 1 : 0)) / (i ? 12 : 11));
    return parts.map(t =>
      foldPoint(skin, [share0 + (share - share0) * t, rise0 + (rise - rise0) * t, out0 + (out - out0) * t]),
    );
  });
  return closed(edges(settled(line, width, skin), width, skin), side);
}
/** Point du fondu décalé de `mm` vers le sourcil, en travers de la ligne. */
function across(line: readonly CanonicalUV[], i: number, mm: number, skin: CreaseSkin) {
  const point = line[i]!,
    a = line[Math.max(0, i - 1)]!,
    b = line[Math.min(line.length - 1, i + 1)]!,
    size = Math.sign(mm) * Math.hypot(b.u - a.u, b.v - a.v);
  // La ligne va vers la tempe, à gauche dans l'atlas : le haut est à sa droite.
  return mm ? skin.climb(point, { u: (b.v - a.v) / size, v: (a.u - b.u) / size }, Math.abs(mm)) : point;
}
/** Bords d'une bande, appariés point à point ; ses deux bouts sont ronds comme l'estompe. */
function edges(line: readonly CanonicalUV[], width: number, skin: CreaseSkin) {
  const half = width / 2,
    length = line.slice(1).reduce((sum, point, i) => sum + skin.span(line[i]!, point), 0),
    lower: CanonicalUV[] = [],
    upper: CanonicalUV[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const end = Math.min(1, (length * Math.min(i, STEPS - i)) / STEPS / half),
      mm = half * Math.sqrt(1 - (1 - end) ** 2);
    lower.push(across(line, i, -mm, skin));
    upper.push(across(line, i, mm, skin));
  }
  return { lower, upper };
}
export const creaseEdges = (shape: CreaseShape, skin: CreaseSkin) => edges(creaseLine(shape, skin), shape.width, skin);
const place = (uv: CanonicalUV, side: LinerSide) => (side === 'right' ? uv : mirrorSide(uv));
const closed = ({ lower, upper }: ReturnType<typeof edges>, side: LinerSide) =>
  [...upper, ...lower.slice(1, -1).reverse()].map(uv => place(uv, side));
/** Contour fermé affiché par le guide, du côté demandé. */
export const creaseOutline = (shape: CreaseShape, side: LinerSide, skin: CreaseSkin): CanonicalUV[] =>
  closed(creaseEdges(shape, skin), side);

/** Les quatre points tenus par l'utilisateur ; l'intensité se règle dans le panneau. */
export type CreaseHandle = Exclude<keyof CreaseShape, 'depth'>;
export const CREASE_HANDLES: readonly CreaseHandle[] = ['start', 'height', 'width', 'reach'];
/** Place des points « Hauteur » et « Largeur » le long du fondu : écartés, ils se saisissent sur un téléphone. */
const HEIGHT_AT = 14,
  WIDTH_AT = 24;
export function creaseHandle(shape: CreaseShape, name: CreaseHandle, side: LinerSide, skin: CreaseSkin): CanonicalUV {
  const { lower, upper } = creaseEdges(shape, skin);
  return place(
    name === 'start'
      ? lower[0]!
      : name === 'reach'
        ? lower.at(-1)!
        : name === 'height'
          ? lower[HEIGHT_AT]!
          : upper[WIDTH_AT]!,
    side,
  );
}
/** Le même point, 1 mm plus loin dans le sens où son réglage grandit : vers la tempe pour deux d'entre eux, sinon le sourcil. */
export function creaseAhead(shape: CreaseShape, name: CreaseHandle, side: LinerSide, skin: CreaseSkin): CanonicalUV {
  const uv = creaseHandle(shape, name, 'right', skin);
  return place(skin.climb(uv, name === 'reach' || name === 'start' ? OUT : UP, 1), side);
}
/** Ce que le guide sait d'un point tiré, en plus de sa distance au pointeur. */
export interface CreasePull {
  /** Au-dessus de zéro si le pointeur est du côté où le réglage grandit. */
  ahead: number;
  /** Mm de peau entre les places du point pour deux formes. */
  travel(a: CreaseShape, b: CreaseShape): number;
}
/** Un point qui avance moins que cette part de son réglage est arrêté : 1 mm au plus vers la limite, 0,5 mm en revenant. */
const STALLED = 0.35;
/**
 * Valeur dont le point tombe au plus près du pointeur : les quatre points glissent chacun sur leur ligne.
 *
 * Arrivé sous le sourcil, le fondu ne monte plus : dix largeurs, ou dix hauteurs, y mettent le point au même endroit, à un
 * tremblement près. Tirer vers le sourcil pouvait alors rétrécir le fondu. Avec `pull`, la recherche part du réglage en
 * cours, ne va jamais contre le geste et ne change de valeur que si le point avance vraiment.
 */
export function nearestCrease(
  shape: CreaseShape,
  handle: CreaseHandle,
  distance: (shape: CreaseShape) => number,
  pull?: CreasePull,
): Partial<CreaseShape> {
  const [min, max] = CREASE_LIMITS[handle],
    now = shape[handle],
    form = (value: number) => ({ ...shape, [handle]: value }),
    steps = Array.from({ length: 41 }, (_, i) => min + ((max - min) * i) / 40),
    most = pull && pull.ahead > 0 ? 1 : 0.5,
    // « Début » se compte en part de l'œil, pas en mm : il ne rencontre pas le sourcil.
    stalled = (from: number, to: number) =>
      !!pull && handle !== 'start' && pull.travel(form(from), form(to)) < Math.min(most, STALLED * Math.abs(to - from));
  if (pull) steps.sort((a, b) => Math.abs(a - now) - Math.abs(b - now));
  let best = now,
    error = pull ? distance(shape) : Infinity;
  for (const value of steps) {
    if (pull && (value - now) * pull.ahead < 0) continue;
    const d = distance(form(value));
    if (d < error && !stalled(best, value)) [best, error] = [value, d];
  }
  return { [handle]: best };
}
const KEYS = Object.keys(CREASE_LIMITS) as (keyof CreaseShape)[];
export function normalizeCrease(value: unknown, fallback: CreaseShape = DEFAULT): CreaseShape {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(
    KEYS.map(key => {
      const number = input[key];
      return [
        key,
        typeof number === 'number' && Number.isFinite(number) ? clamp(number, CREASE_LIMITS[key]) : fallback[key],
      ];
    }),
  ) as unknown as CreaseShape;
}
export const sameCrease = (a: CreaseShape, b: CreaseShape) => KEYS.every(key => a[key] === b[key]);

/** Demi-hauteur de l'empreinte dans l'atlas, là où elle se pose ; voir `Studio.guideReach()`. */
export type CreaseReach = (uv: CanonicalUV, radius: number) => number;
const EYES: readonly LinerSide[] = ['right', 'left'],
  /** Places en travers du fondu où la matière se compte, en part de sa largeur. */
  RUNGS = Array.from({ length: 13 }, (_, k) => k / 12 - 0.5);
/**
 * Couches fines qui remplissent le fondu des deux yeux, plus nombreuses au coin externe et près du repli.
 *
 * L'empreinte est un ovale, juste en moyenne ; au bord du repli, la peau s'étire de dix fois en trois millimètres :
 * l'ovale déborde vers le pli et n'atteint plus le bord du haut, autrement d'un œil à l'autre. Chaque couche prend donc
 * la taille et la hauteur qui la font tenir, dans l'atlas, entre les deux bords annoncés. Une passe pose toujours la
 * même épaisseur : sa taille seule change la quantité de matière, et s'ajuste pour que les deux yeux en reçoivent autant.
 */
export function creaseStrokes(
  shape: CreaseShape,
  skins: CreaseSkins,
  reach: CreaseReach = (_, radius) => radius,
): GuideStroke[] {
  const { mmPerUnit, step, coats, least } = CREASE_TRACE,
    size = shape.width * CREASE_TRACE.radius,
    full = size / mmPerUnit,
    lines = { right: creaseLine(shape, skins.right), left: creaseLine(shape, skins.left) },
    lanes = new Map<number, Record<LinerSide, GuideStroke>>(),
    // Hauteurs, dans l'atlas, de points espacés régulièrement sur la peau en travers du fondu.
    ladder = (side: LinerSide) =>
      lines[side].flatMap((_, i) =>
        i % 4 ? [] : { i, rungs: RUNGS.map(share => across(lines[side], i, share * shape.width, skins[side]).v) },
      ),
    ladders = { right: ladder('right'), left: ladder('left') };
  const lane = (shift: number) => {
    const known = lanes.get(shift);
    if (known) return known;
    const base = shift * shape.width,
      fit = (side: LinerSide) =>
        lines[side].map((_, i) => {
          const top = across(lines[side], i, base + size, skins[side]),
            low = across(lines[side], i, base - size, skins[side]),
            center = mix(low, top, 0.5);
          return { center, half: reach(place(center, side), full), tall: (top.v - low.v) / 2 };
        }),
      fits = { right: fit('right'), left: fit('left') },
      shares = [...fits.right, ...fits.left].map(({ half, tall }) => tall / half),
      common = shares.reduce((sum, share) => sum + share, 0) / shares.length,
      /** Matière qu'une passe de cette taille laisse en travers du fondu, à un facteur près. */
      laid = (side: LinerSide) =>
        ladders[side].reduce((sum, { i, rungs }) => {
          const { center, half } = fits[side][i]!;
          return sum + rungs.reduce((row, v) => row + Math.max(0, 1 - ((v - center.v) / half / common) ** 2) ** 2, 0);
        }, 0),
      matter = { right: laid('right'), left: laid('left') };
    const stroke = (side: LinerSide): GuideStroke => {
      // La racine : corriger tout l'écart calculé, sur un ovale simplifié, l'inversait sur certains visages.
      const radius = full * clamp(common * Math.sqrt((matter.right + matter.left) / 2 / matter[side]), [least, 1.25]),
        points = even(
          skins[side],
          fits[side].map(({ center }) => center),
          STEPS,
        ),
        length = points.slice(1).reduce((sum, point, i) => sum + skins[side].span(points[i]!, point), 0),
        // Les bouts des pointillés sont ronds : la couche s'arrête avant, sinon l'estompe en sortirait.
        end = Math.min(0.45, (radius * mmPerUnit + shape.width * 0.09) / length),
        count = Math.max(2, Math.round((length * (1 - 2 * end)) / step));
      return {
        radius,
        samples: alongPath(
          Array.from({ length: count + 1 }, (_, k) => at(points, 1 - end - ((1 - 2 * end) * k) / count)),
          side === 'left',
        ),
      };
    };
    const made = { right: stroke('right'), left: stroke('left') };
    lanes.set(shift, made);
    return made;
  };
  return EYES.flatMap(side =>
    coats.map(({ shift, share, back }) => {
      const { radius, samples: whole } = lane(shift)[side],
        samples = whole.slice(0, Math.max(2, Math.ceil(whole.length * share)));
      return { radius, samples: back ? samples.reverse() : samples };
    }),
  );
}

const KEY = 'makeup-lab.crease-guide.v1';
/** Sans réglage enregistré, un pli couvert commence au-dessus du repli. */
export const preferredCrease = (hooded: boolean): CreaseShape => {
  const start = CREASE_PRESETS[hooded ? 'hooded' : 'classic'].shape;
  return readJSONPreference(
    KEY,
    value => normalizeCrease(value, start),
    () => start,
  );
};
export const rememberCrease = (shape: CreaseShape) => writeJSONPreference(KEY, shape);
