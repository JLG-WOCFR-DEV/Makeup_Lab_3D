import type { CanonicalUV } from '../../../packages/domain/src';
import { readJSONPreference, writeJSONPreference } from './preference-store';

/**
 * liner-guide-v1 (OP-15, idée E08) : forme d'un trait d'eye-liner tenue par trois points (début, épaisseur, pointe),
 * en millimètres sur la peau du visage ouvert : l'atlas étire la paupière de 0,4 à 3 mm par millième, une épaisseur
 * fixe en UV y donnait un trait de 1 à 14 mm. `LinerSkin` traduit ces millimètres en UV. Le guide ne dépose rien : `linerStrokes()` rend des tracés
 * ordinaires, que le studio pose comme un appui. Réglage d'interface, hors MakeupLook et hors projet.
 */
export type LinerSide = 'right' | 'left';
export interface LinerShape {
  /** Début du trait le long des cils : 0 = coin interne, 1 = coin externe. */
  start: number;
  /** Épaisseur au plus fort du trait, en mm. */
  thickness: number;
  /** Longueur de l'aile au-delà du coin externe, en mm ; 0 = sans aile. */
  length: number;
  /** Relevé de l'aile en degrés, vers la queue du sourcil. */
  lift: number;
}
export type LinerShapes = Record<LinerSide, LinerShape>;
export const LINER_LIMITS: Record<keyof LinerShape, readonly [number, number]> = {
  start: [0, 0.8],
  thickness: [0.8, 4],
  length: [0, 14],
  lift: [0, 50],
};
export const LINER_PRESETS = {
  natural: { label: 'Naturel', shape: { start: 0.35, thickness: 1, length: 4, lift: 22 } },
  classic: { label: 'Classique', shape: { start: 0.12, thickness: 1.8, length: 7, lift: 28 } },
  cat: { label: 'Félin', shape: { start: 0, thickness: 2.8, length: 10, lift: 34 } },
} as const satisfies Record<string, { label: string; shape: LinerShape }>;
export type LinerPreset = keyof typeof LINER_PRESETS;
const DEFAULT = LINER_PRESETS.classic.shape;

/** Contact des tracés : la pointe fine de l'eye-liner, posée en long. */
export const LINER_TRACE = {
  model: 'liner-guide-v1',
  brush: 'liner',
  radius: 0.0024,
  pressure: 0.85,
  flow: 0.95,
  brushLoad: 0.72,
  /** Fin de l'aile, plus fine qu'une cellule de la peau du visage (512²) : une mine qui en touche toujours une. */
  tipRadius: 0.0045,
  /** Durée d'un échantillon, en ms : le débit est temporel, ce rythme donne un trait plein en une passe. */
  pace: 70,
  /** Écart entre deux échantillons d'un tracé, en UV. */
  step: 0.0016,
} as const;
/** Hauteur de l'empreinte `liner` (losange d'aspect 0,26) rapportée à son rayon. */
const NIB = 0.52;

/** Millimètres de la peau affichée d'un côté, lus au repos (yeux ouverts, sans expression). Voir `liner-skin.ts`. */
export interface LinerSkin {
  /** Point (repère de l'œil droit) atteint en montant de `mm` sur la peau depuis `from`, dans la direction UV `way`. */
  climb(from: CanonicalUV, way: CanonicalUV, mm: number): CanonicalUV;
  /** Point à `out` mm vers la tempe et `rise` mm au-dessus du coin externe ; et l'inverse. */
  at(out: number, rise: number): CanonicalUV;
  from(uv: CanonicalUV): readonly [out: number, rise: number];
}
export type LinerSkins = Record<LinerSide, LinerSkin>;

/** Bord de la paupière supérieure droite, du coin interne au coin externe (repères 173 à 33). */
const LASH_LINE: readonly CanonicalUV[] = [
  { u: 0.4088, v: 0.6279 },
  { u: 0.3887, v: 0.6395 },
  { u: 0.366, v: 0.6458 },
  { u: 0.3434, v: 0.6464 },
  { u: 0.3188, v: 0.6435 },
  { u: 0.3014, v: 0.6386 },
  { u: 0.2897, v: 0.6335 },
  { u: 0.2801, v: 0.6262 },
];
export const LINER_CORNER = LASH_LINE.at(-1)!;
const CORNER = LINER_CORNER;
const LENGTHS = LASH_LINE.reduce<number[]>((sums, point, i) => {
  const from = LASH_LINE[i - 1];
  sums.push(from ? sums[i - 1]! + Math.hypot(point.u - from.u, point.v - from.v) : 0);
  return sums;
}, []);
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));
const smooth = (t: number) => {
  const x = clamp(t, [0, 1]);
  return x * x * (3 - 2 * x);
};
const mix = (a: CanonicalUV, b: CanonicalUV, t: number): CanonicalUV => ({
  u: a.u + (b.u - a.u) * t,
  v: a.v + (b.v - a.v) * t,
});
export const mirrorSide = (point: CanonicalUV): CanonicalUV => ({ u: 1 - point.u, v: point.v });

/** Point du bord des cils et direction vers le haut de la paupière (œil droit). */
export function lash(t: number) {
  const at = clamp(t, [0, 1]) * LENGTHS.at(-1)!;
  let i = 1;
  while (i < LENGTHS.length - 1 && LENGTHS[i]! < at) i++;
  const a = LASH_LINE[i - 1]!,
    b = LASH_LINE[i]!,
    span = LENGTHS[i]! - LENGTHS[i - 1]!,
    // Direction lissée sur les segments voisins : la paupière est une courbe, pas une ligne brisée.
    from = LASH_LINE[Math.max(0, i - 2)]!,
    to = LASH_LINE[Math.min(LASH_LINE.length - 1, i + 1)]!,
    du = to.u - from.u,
    dv = to.v - from.v,
    size = Math.hypot(du, dv);
  return { point: mix(a, b, (at - LENGTHS[i - 1]!) / span), up: { u: dv / size, v: -du / size } };
}
/** Part du trait où il atteint son épaisseur ; le haut de l'aile s'en détache juste après. */
const FULL = 0.72,
  LEAVE = 0.84;
const CORNER_FILL = 0.35,
  WING_TAPER = 1.15,
  /** Comblement du coin au plus, en mm. */
  FILL_MAX = 5,
  /** Largeur d'aile, en mm, sous laquelle une seule mine suffit. */
  FINE_WING = 1.1;
const UP: CanonicalUV = { u: 0, v: 1 };
const toward = (a: CanonicalUV, b: CanonicalUV, t: number) => {
  const { u, v } = mix(a, b, t),
    size = Math.hypot(u, v);
  return { u: u / size, v: v / size };
};
const LID_STEPS = 24,
  WING_STEPS = 16;
/** Sous 1,5 mm, l'aile ne se distingue plus du coin : le trait s'y affine simplement. */
export const hasWing = (shape: LinerShape) => shape.length >= 1.5;
const tipAt = ({ length, lift }: LinerShape) => {
  const angle = (lift * Math.PI) / 180;
  return [length * Math.cos(angle), length * Math.sin(angle)] as const;
};
export const linerTip = (shape: LinerShape, skin: LinerSkin) => (shape.length ? skin.at(...tipAt(shape)) : CORNER);
/** Bords du trait, appariés point à point du début à la pointe (œil droit). */
export function linerEdges(shape: LinerShape, skin: LinerSkin) {
  const lower: CanonicalUV[] = [],
    ways: CanonicalUV[] = [],
    sizes: number[] = [],
    wing = hasWing(shape),
    { start, thickness } = shape,
    full = bellyAt(shape),
    leave = Math.max(LEAVE, full + 0.02),
    push = (from: CanonicalUV, way: CanonicalUV, mm: number) => {
      lower.push(from);
      ways.push(way);
      sizes.push(mm);
    },
    raise = () => lower.map((from, i) => (sizes[i]! > 0 ? skin.climb(from, ways[i]!, sizes[i]!) : from));
  let arch = 0;
  for (let i = 0; i <= LID_STEPS; i++) {
    const t = start + ((1 - start) * i) / LID_STEPS,
      { point, up } = lash(t),
      rise = 0.3 + 0.7 * smooth((t - start) / (full - start)),
      end = smooth((t - leave) / (1 - leave)),
      // Avec une aile, le trait remplit un peu le coin et se tourne vers le haut ; sans aile, il s'y affine.
      way = wing ? toward(up, UP, end) : up;
    if (t <= leave) arch = i;
    push(point, way, thickness * rise * (wing ? 1 + CORNER_FILL * end : 1 - 0.7 * end));
  }
  if (!wing) return { lower, upper: raise() };
  const tip = linerTip(shape, skin);
  for (let i = 1; i <= WING_STEPS; i++) {
    const s = i / WING_STEPS;
    push(mix(CORNER, tip, s), UP, thickness * (1 + CORNER_FILL) * (1 - s) ** WING_TAPER);
  }
  // Creux du coin comblé vers la droite tendue entre l'arrondi de la paupière et la pointe : à peine sur un trait fin,
  // tout à fait sur un trait épais.
  const upper = raise(),
    share = clamp((thickness - 0.6) / 1.4, [0.25, 1]),
    [x0, y0] = skin.from(upper[arch]!),
    [x1, y1] = skin.from(tip);
  for (let i = arch + 1; i < lower.length - 1; i++) {
    const [x, y] = skin.from(upper[i]!),
      gap = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) - y;
    if (!(gap > 0)) continue;
    sizes[i]! += Math.min(FILL_MAX, gap * share);
    upper[i] = skin.climb(lower[i]!, ways[i]!, sizes[i]!);
  }
  return { lower, upper };
}

/** Contour fermé affiché par le guide, du côté demandé. */
export function linerOutline(shape: LinerShape, side: LinerSide, skin: LinerSkin): CanonicalUV[] {
  const { lower, upper } = linerEdges(shape, skin),
    outline = [...upper, ...lower.slice(0, -1).reverse()];
  return side === 'right' ? outline : outline.map(mirrorSide);
}

/** Les trois points tenus par l'utilisateur, du côté demandé. */
export type LinerHandle = 'start' | 'thickness' | 'tip';
export const LINER_HANDLES: readonly LinerHandle[] = ['start', 'thickness', 'tip'];
const bellyAt = (shape: LinerShape) => Math.max(FULL, shape.start + 0.08);
export function linerHandles(shape: LinerShape, side: LinerSide, skin: LinerSkin): Record<LinerHandle, CanonicalUV> {
  const belly = bellyAt(shape),
    points = {
      start: lash(shape.start).point,
      thickness: skin.climb(lash(belly).point, lash(belly).up, shape.thickness),
      tip: linerTip(shape, skin),
    };
  return side === 'right'
    ? points
    : { start: mirrorSide(points.start), thickness: mirrorSide(points.thickness), tip: mirrorSide(points.tip) };
}
/** Pointe portée à `uv` : longueur et relevé de l'aile. Ramenée sur le coin, elle efface l'aile sans changer le relevé. */
export function dragTip(side: LinerSide, uv: CanonicalUV, skin: LinerSkin): Partial<LinerShape> {
  const [out, rise] = skin.from(side === 'right' ? uv : mirrorSide(uv)),
    length = Math.hypot(out, rise);
  if (!(out > 0) || length < 1.5) return { length: 0 };
  return {
    length: clamp(length, LINER_LIMITS.length),
    lift: clamp((Math.atan2(rise, out) * 180) / Math.PI, LINER_LIMITS.lift),
  };
}
/**
 * Début ou épaisseur dont le point tombe au plus près du pointeur. Cherché parmi les positions possibles : ces deux
 * points longent l'œil, où un rayon passerait sur le globe.
 */
export function nearestShape(
  shape: LinerShape,
  handle: 'start' | 'thickness',
  distance: (shape: LinerShape) => number,
): Partial<LinerShape> {
  const [min, max] = LINER_LIMITS[handle];
  let best = shape[handle],
    error = Infinity;
  for (let i = 0; i <= 40; i++) {
    const value = min + ((max - min) * i) / 40,
      d = distance({ ...shape, [handle]: value });
    if (d < error) [best, error] = [value, d];
  }
  return { [handle]: best };
}
export function normalizeShape(value: unknown): LinerShape {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(
    (Object.keys(LINER_LIMITS) as (keyof LinerShape)[]).map(key => {
      const number = input[key];
      return [
        key,
        typeof number === 'number' && Number.isFinite(number) ? clamp(number, LINER_LIMITS[key]) : DEFAULT[key],
      ];
    }),
  ) as unknown as LinerShape;
}
export const sameShape = (a: LinerShape, b: LinerShape) =>
  (Object.keys(LINER_LIMITS) as (keyof LinerShape)[]).every(key => a[key] === b[key]);

export interface GuideSample {
  uv: CanonicalUV;
  angleRad: number;
}
export interface GuideStroke {
  radius: number;
  samples: GuideSample[];
}
/** Échantillons d'un tracé : l'applicateur suit la direction du chemin. `flip` pose le miroir. */
export const alongPath = (line: readonly CanonicalUV[], flip = false) =>
  line.map((uv, i): GuideSample => {
    const a = line[Math.max(0, i - 1)]!,
      b = line[Math.min(line.length - 1, i + 1)]!;
    // Un losange est le même à un demi-tour près : garder l'angle entre −90° et 90°.
    let angleRad = Math.atan2(b.v - a.v, flip ? a.u - b.u : b.u - a.u);
    if (angleRad > Math.PI / 2) angleRad -= Math.PI;
    else if (angleRad <= -Math.PI / 2) angleRad += Math.PI;
    return { uv: flip ? mirrorSide(uv) : uv, angleRad };
  });
/** Tracés parallèles qui remplissent la forme, du début à la pointe ; l'applicateur suit la direction du trait. */
export function linerStrokes(shape: LinerShape, side: LinerSide, skin: LinerSkin): GuideStroke[] {
  const { lower, upper } = linerEdges(shape, skin),
    { radius, tipRadius, step } = LINER_TRACE,
    width = Math.max(...lower.map((point, i) => Math.hypot(point.u - upper[i]!.u, point.v - upper[i]!.v))),
    passes = Math.max(1, Math.ceil(width / (NIB * radius * 0.7))),
    strokes: GuideStroke[] = [];
  const lay = (path: CanonicalUV[], radius: number, cut = [0.6, 0.6], least = 1) => {
    const line = trim(path, radius * cut[0]!, radius * cut[1]!, step, least);
    if (line.length < 2) return;
    strokes.push({ radius, samples: alongPath(line, side === 'left') });
  };
  const between = (share: number) => lower.map((point, i) => mix(point, upper[i]!, share));
  for (let pass = 0; pass < passes; pass++) lay(between((pass + 0.5) / passes), radius);
  if (hasWing(shape)) {
    const fine = 1 - Math.min(1, FINE_WING / (shape.thickness * (1 + CORNER_FILL))) ** (1 / WING_TAPER);
    // Une aile courte ne fait que deux ou trois cellules : ce passage part d'un peu plus tôt et va presque au bout.
    lay(between(0.5).slice(LID_STEPS + Math.max(0, Math.floor(fine * WING_STEPS) - 2)), tipRadius, [0, 0.25], 8);
  }
  return strokes;
}
/** Rééchantillonne à pas constant et retire aux deux bouts la demi-longueur de l'empreinte, qui dépasserait la pointe. */
export function trim(
  line: readonly CanonicalUV[],
  head: number,
  tail: number,
  step: number,
  least: number,
): CanonicalUV[] {
  const sums = [0];
  for (let i = 1; i < line.length; i++)
    sums.push(sums[i - 1]! + Math.hypot(line[i]!.u - line[i - 1]!.u, line[i]!.v - line[i - 1]!.v));
  const length = sums.at(-1)! - head - tail;
  if (length <= 0) return [];
  const count = Math.max(least, Math.round(length / step)),
    out: CanonicalUV[] = [];
  for (let k = 0, i = 1; k <= count; k++) {
    const at = head + (length * k) / count;
    while (i < sums.length - 1 && sums[i]! < at) i++;
    out.push(mix(line[i - 1]!, line[i]!, (at - sums[i - 1]!) / Math.max(1e-9, sums[i]! - sums[i - 1]!)));
  }
  return out;
}

const KEY = 'makeup-lab.liner-guide.v1';
export function preferredLiner(): LinerShapes {
  return readJSONPreference(
    KEY,
    value => {
      const saved = (value ?? {}) as Partial<Record<LinerSide, unknown>>;
      return { right: normalizeShape(saved.right), left: normalizeShape(saved.left) };
    },
    () => ({ right: DEFAULT, left: DEFAULT }),
  );
}
export const rememberLiner = (shapes: LinerShapes) => writeJSONPreference(KEY, shapes);
