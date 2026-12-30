import type { CanonicalUV } from '../../../packages/domain/src';
import { alongPath, mirrorSide, type GuideStroke, type LinerSide } from './liner-guide';
import { readJSONPreference, writeJSONPreference } from './preference-store';

/**
 * blush-guide-v1 (OP-25) : voile de blush sur les deux joues, tenu par quatre points. Tout se compte en millimètres sur la
 * peau, depuis l'aile du nez : vers l'oreille, et vers le haut. Le guide ne dépose rien : `blushStrokes()` rend des tracés
 * ordinaires. Réglage d'interface, hors MakeupLook et hors projet.
 */
export interface BlushShape {
  /** Bout interne du voile, en mm depuis l'aile du nez. */
  start: number;
  /** Hauteur du milieu du voile, côté nez, au-dessus de l'aile du nez, en mm. */
  height: number;
  /** Longueur vers l'oreille, en mm. */
  length: number;
  /** Remontée du bout externe, en mm. */
  lift: number;
  /** Largeur du voile, en mm. */
  width: number;
  /** Intensité : part du débit du pinceau. */
  depth: number;
}
export const BLUSH_LIMITS: Record<keyof BlushShape, readonly [number, number]> = {
  start: [8, 30],
  height: [3, 24],
  length: [26, 54],
  lift: [0, 42],
  width: [14, 30],
  depth: [0.3, 1],
};
/** Sources : `knowledge/maquillage/teint.md`, chapitre 8, « Blush selon la forme du visage » et draping. */
export const BLUSH_PRESETS = {
  classic: { label: 'Classique', shape: { start: 12, height: 8, length: 44, lift: 16, width: 22, depth: 0.5 } },
  lifted: { label: 'Remonté', shape: { start: 20, height: 14, length: 40, lift: 26, width: 20, depth: 0.5 } },
  apple: { label: 'Pomme', shape: { start: 11, height: 9, length: 30, lift: 3, width: 26, depth: 0.5 } },
  straight: { label: 'Droit', shape: { start: 12, height: 10, length: 46, lift: 2, width: 18, depth: 0.5 } },
  low: { label: 'En U', shape: { start: 12, height: 4, length: 50, lift: 20, width: 20, depth: 0.5 } },
  draped: { label: 'Drapé', shape: { start: 14, height: 9, length: 50, lift: 40, width: 20, depth: 0.45 } },
} as const satisfies Record<string, { label: string; shape: BlushShape }>;
export type BlushPreset = keyof typeof BLUSH_PRESETS;
/** Forme conseillée à chaque réponse « Forme du visage » de Mon profil beauté. */
export const FACE_BLUSH: Readonly<Record<string, BlushPreset>> = {
  oval: 'classic',
  round: 'lifted',
  square: 'apple',
  long: 'straight',
  heart: 'low',
  diamond: 'apple',
};
const DEFAULT: BlushShape = BLUSH_PRESETS.classic.shape;

/** Contact des tracés : grand pinceau souple, en couches fines. */
export const BLUSH_TRACE = {
  model: 'blush-guide-v1',
  pressure: 0.35,
  flow: 0.6,
  brushLoad: 1,
  /** Durée d'un échantillon, en ms : assez pour qu'une passe pose toute son épaisseur. */
  pace: 120,
  /** Écart entre deux échantillons, en part du rayon. */
  step: 0.3,
  /** Largeur tenue en mm sur la peau (`brush-contact-v4`). */
  onSkin: true,
  /** Échelle du pinceau, en mm par unité d'atlas (`SKIN_WIDTH_MAP.mmPerUnit`). */
  mmPerUnit: 210,
  /** Rayon du pinceau, en part de la largeur du voile : le reste vient du décalage des couches. */
  radius: 0.32,
  /** Couches : décalage vers le haut (part de la largeur), retrait à chaque bout (part de la longueur), sens. */
  coats: [
    { shift: 0.17, inset: 0.02, back: false },
    { shift: -0.17, inset: 0.02, back: true },
    { shift: 0, inset: 0, back: false },
    { shift: 0.06, inset: 0.09, back: true },
    { shift: -0.06, inset: 0.16, back: false },
  ],
} as const;
export const blushSettings = ({ depth }: BlushShape, powder: boolean) => ({
  ...BLUSH_TRACE,
  brush: powder ? ('powder' as const) : ('kabuki' as const),
  flow: BLUSH_TRACE.flow * depth,
});

/** Aile du nez, côté droit (repère 129 du visage canonique). */
export const ALAR: CanonicalUV = { u: 0.397, v: 0.4512 };
/** Plafond du voile, du nez à la tempe : 6 mm sous les cils du bas, puis sous la queue du sourcil. */
export const CEILING: readonly CanonicalUV[] = [
  { u: 0.42, v: 0.578 },
  { u: 0.34, v: 0.574 },
  { u: 0.3, v: 0.58 },
  { u: 0.27, v: 0.595 },
  { u: 0.25, v: 0.625 },
  { u: 0.23, v: 0.652 },
  { u: 0.2, v: 0.665 },
  { u: 0.14, v: 0.67 },
];
type Point = { x: number; y: number };
/** Joue d'un côté, dans le repère du côté droit : du millimètre à l'atlas. */
export interface CheekSkin {
  at(point: Point): CanonicalUV;
  /** Hauteur la plus grande permise à `x` mm du nez. */
  ceiling(x: number): number;
}
export type CheekSkins = Record<LinerSide, CheekSkin>;

const STEP = 2,
  COLUMNS = 36,
  LOW = -10,
  ROWS = 38,
  STEPS = 32,
  SMOOTH = 30,
  /** Plafond du pinceau : un relevé par millimètre depuis le nez, et 2 × 12 directions. */
  LIMITS = 86,
  ARC = 12,
  clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value)),
  mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Carte de la joue : des colonnes de peau levées tous les 2 mm depuis l'horizontale de l'aile du nez. */
export function cheekSkin(climb: (from: CanonicalUV, way: CanonicalUV, mm: number) => CanonicalUV): CheekSkin {
  // Un creux de la grille ferait sauter le pas au-delà de la joue : rester sur place vaut mieux.
  const walk = (from: CanonicalUV, way: CanonicalUV) => {
      const next = climb(from, way, STEP);
      return Math.hypot(next.u - from.u, next.v - from.v) < 0.03 ? next : from;
    },
    columns: CanonicalUV[][] = [];
  let foot = ALAR;
  for (let i = 0; i <= COLUMNS; i++) {
    const down: CanonicalUV[] = [],
      up = [foot];
    for (let j = 1; j <= -LOW / STEP; j++) down.unshift(walk(down[0] ?? foot, { u: 0, v: -1 }));
    for (let j = 1; j <= ROWS; j++) up.push(walk(up.at(-1)!, { u: 0, v: 1 }));
    columns.push([...down, ...up]);
    foot = walk(foot, { u: -1, v: 0 });
  }
  const cap = columns.map(column => {
    const top = column.findIndex(({ u, v }) => {
      let i = 1;
      while (i < CEILING.length - 1 && CEILING[i]!.u > u) i++;
      const a = CEILING[i - 1]!,
        b = CEILING[i]!;
      return v >= mix(a.v, b.v, clamp((a.u - u) / (a.u - b.u), [0, 1]));
    });
    return LOW + (top < 0 ? column.length - 1 : top) * STEP;
  });
  const cell = (value: number, last: number) => {
    const i = Math.min(last - 1, Math.max(0, Math.floor(value)));
    return [i, clamp(value - i, [0, 1])] as const;
  };
  return {
    at({ x, y }) {
      const [i, s] = cell(x / STEP, columns.length - 1),
        [j, t] = cell((y - LOW) / STEP, columns[0]!.length - 1),
        [a, b, c, d] = [columns[i]![j]!, columns[i + 1]![j]!, columns[i]![j + 1]!, columns[i + 1]![j + 1]!];
      return { u: mix(mix(a.u, b.u, s), mix(c.u, d.u, s), t), v: mix(mix(a.v, b.v, s), mix(c.v, d.v, s), t) };
    },
    ceiling(x) {
      const [i, s] = cell(x / STEP, cap.length - 1);
      return mix(cap[i]!, cap[i + 1]!, s);
    },
  };
}

/** Ligne du milieu, du nez vers l'oreille, en mm. Le même plafond vaut pour les deux joues : le voile reste symétrique. */
export function blushLine({ start, height, length, lift, width }: BlushShape, skins: CheekSkins): Point[] {
  const half = width / 2,
    ceiling = (x: number) => Math.min(skins.right.ceiling(x), skins.left.ceiling(x)),
    // Une demi-largeur dans toutes les directions : sur une pente, le bord du haut avance vers l'œil.
    limits = Array.from({ length: LIMITS + 1 }, (_, k) =>
      Math.min(
        ...Array.from({ length: 2 * ARC + 1 }, (_, i) => {
          const dx = ((i - ARC) / ARC) * half;
          return ceiling(k + dx) - Math.sqrt(half * half - dx * dx);
        }),
      ),
    ),
    roof = ({ x, y }: Point): Point => {
      const i = Math.min(LIMITS - 1, Math.floor(x));
      return { x, y: Math.min(y, limits[i]!, limits[i + 1]!) };
    };
  let line = Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    // La pomme reste à plat, puis la pommette monte.
    return roof({ x: start + length * t, y: height + lift * t ** 1.6 });
  });
  for (let pass = 0; pass < SMOOTH; pass++)
    line = line.map((point, i) =>
      i === 0 || i === STEPS ? point : { x: point.x, y: (point.y * 2 + line[i - 1]!.y + line[i + 1]!.y) / 4 },
    );
  return line.map(roof);
}
/** Point de la ligne décalé de `mm` vers le haut, en travers. */
function across(line: readonly Point[], i: number, mm: number): Point {
  const { x, y } = line[i]!,
    a = line[Math.max(0, i - 1)]!,
    b = line[Math.min(line.length - 1, i + 1)]!,
    size = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: x - ((b.y - a.y) / size) * mm, y: y + ((b.x - a.x) / size) * mm };
}
const spans = (line: readonly Point[]) => {
  const sums = [0];
  for (let i = 1; i < line.length; i++)
    sums.push(sums[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
  return sums;
};
/** Bords du voile, appariés point à point ; ses deux bouts sont ronds comme le pinceau. */
export function blushEdges(shape: BlushShape, skins: CheekSkins) {
  const line = blushLine(shape, skins),
    runs = spans(line),
    half = shape.width / 2,
    reach = line.map((_, i) => {
      const end = Math.min(1, Math.min(runs[i]!, runs.at(-1)! - runs[i]!) / half);
      return half * Math.sqrt(1 - (1 - end) ** 2);
    });
  return {
    lower: line.map((_, i) => across(line, i, -reach[i]!)),
    upper: line.map((_, i) => across(line, i, reach[i]!)),
  };
}
const place = (uv: CanonicalUV, side: LinerSide) => (side === 'right' ? uv : mirrorSide(uv));
/** Contour fermé affiché par le guide, du côté demandé. */
export function blushOutline(shape: BlushShape, side: LinerSide, skins: CheekSkins): CanonicalUV[] {
  const { lower, upper } = blushEdges(shape, skins);
  return [...upper, ...lower.slice(1, -1).reverse()].map(point => place(skins[side].at(point), side));
}

/** Les quatre points tenus par l'utilisateur ; « Bout » règle à la fois la longueur et la remontée. */
export const BLUSH_HANDLES = ['start', 'height', 'width', 'end'] as const;
export type BlushHandle = (typeof BLUSH_HANDLES)[number];
export function blushHandle(shape: BlushShape, name: BlushHandle, side: LinerSide, skins: CheekSkins): CanonicalUV {
  const { lower, upper } = blushEdges(shape, skins),
    point = { start: lower[0]!, height: lower[11]!, width: upper[15]!, end: lower.at(-1)! }[name];
  return place(skins[side].at(point), side);
}
/** Valeur dont le point tombe au plus près du pointeur. */
export function nearestBlush(
  shape: BlushShape,
  handle: BlushHandle,
  distance: (shape: BlushShape) => number,
): BlushShape {
  // Le bout glisse dans deux sens : chacun à son tour, en resserrant.
  const keys: (keyof BlushShape)[] =
    handle === 'end' ? ['length', 'lift', 'length', 'lift', 'length', 'lift'] : [handle];
  let best = shape,
    error = distance(shape);
  for (const key of keys) {
    const [min, max] = BLUSH_LIMITS[key];
    for (let i = 0; i <= 40; i++) {
      const next = { ...best, [key]: min + ((max - min) * i) / 40 },
        d = distance(next);
      if (d < error - 1e-9) [best, error] = [next, d];
    }
  }
  return best;
}
const KEYS = Object.keys(BLUSH_LIMITS) as (keyof BlushShape)[];
export function normalizeBlush(value: unknown, fallback: BlushShape = DEFAULT): BlushShape {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(
    KEYS.map(key => {
      const number = input[key];
      return [
        key,
        typeof number === 'number' && Number.isFinite(number) ? clamp(number, BLUSH_LIMITS[key]) : fallback[key],
      ];
    }),
  ) as unknown as BlushShape;
}
export const sameBlush = (a: BlushShape, b: BlushShape) => KEYS.every(key => a[key] === b[key]);

/** Couches fines qui remplissent le voile : le milieu en reçoit plus, les bords restent un voile. */
export function blushStrokes(shape: BlushShape, skins: CheekSkins): GuideStroke[] {
  const { mmPerUnit, step, coats } = BLUSH_TRACE,
    size = shape.width * BLUSH_TRACE.radius,
    line = blushLine(shape, skins);
  return (['right', 'left'] as const).flatMap(side =>
    coats.map(({ shift, inset, back }) => {
      const lane = line.map((_, i) => across(line, i, shift * shape.width)),
        runs = spans(lane),
        length = runs.at(-1)!,
        // Les bouts des pointillés sont ronds : une couche décalée s'arrête un peu avant.
        end = Math.min(0.45 * length, size + Math.abs(shift) * shape.width * 0.5 + inset * length),
        count = Math.max(2, Math.round((length - 2 * end) / (step * size)));
      let i = 1;
      const path = Array.from({ length: count + 1 }, (_, k) => {
        const run = end + ((length - 2 * end) * k) / count;
        while (i < runs.length - 1 && runs[i]! < run) i++;
        const t = (run - runs[i - 1]!) / (runs[i]! - runs[i - 1]!);
        return skins[side].at({ x: mix(lane[i - 1]!.x, lane[i]!.x, t), y: mix(lane[i - 1]!.y, lane[i]!.y, t) });
      });
      return { radius: size / mmPerUnit, samples: alongPath(back ? path.reverse() : path, side === 'left') };
    }),
  );
}

const KEY = 'makeup-lab.blush-guide.v1';
/** Sans réglage enregistré, la forme conseillée au visage décrit dans Mon profil beauté. */
export const preferredBlush = (face: string | undefined): BlushShape => {
  const start = BLUSH_PRESETS[FACE_BLUSH[face ?? ''] ?? 'classic'].shape;
  return readJSONPreference(
    KEY,
    value => normalizeBlush(value, start),
    () => start,
  );
};
export const rememberBlush = (shape: BlushShape) => writeJSONPreference(KEY, shape);
