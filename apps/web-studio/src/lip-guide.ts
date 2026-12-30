import type { CanonicalUV } from '../../../packages/domain/src';
import { alongPath, mirrorSide, trim, type GuideStroke } from './liner-guide';
import { readJSONPreference, writeJSONPreference } from './preference-store';

/**
 * lip-guide-v1 (OP-25) : contour des lèvres tenu par quatre points (haut, bas, épaisseur, coins), en millimètres sur la
 * peau. Le bord naturel est la limite des zones de lèvres : le trait s'y appuie ou rentre, il n'en sort jamais, puisqu'un
 * produit de lèvres ne se pose pas sur la peau. Le guide ne dépose rien : `lipStrokes()` rend des tracés ordinaires, que
 * le studio pose comme un appui. Réglage d'interface, hors MakeupLook et hors projet.
 */
export interface LipShape {
  /** Épaisseur du trait au centre des lèvres, en mm. */
  thickness: number;
  /** Retrait du trait sous le bord naturel, en mm : 0 = sur le bord. Il s'annule vers les coins. */
  upper: number;
  lower: number;
  /** Longueur laissée nue avant chaque coin sur la lèvre du bas, en mm ; un quart sur celle du haut. */
  corner: number;
}
export type LipSide = 'upper' | 'lower';
export const LIP_SIDES: readonly LipSide[] = ['upper', 'lower'];
export const LIP_LIMITS: Record<keyof LipShape, readonly [number, number]> = {
  thickness: [0.8, 3.5],
  upper: [0, 2.5],
  lower: [0, 2.5],
  corner: [0, 14],
};
/** Sources : `knowledge/maquillage/levres-sourcils.md`, L2 (MAC) et profil beauté « coins qui tombent ». */
export const LIP_PRESETS = {
  natural: { label: 'Naturel', shape: { thickness: 1.2, upper: 0, lower: 0, corner: 0 } },
  defined: { label: 'Défini', shape: { thickness: 2.2, upper: 0, lower: 0, corner: 0 } },
  lifted: { label: 'Relevé', shape: { thickness: 1.5, upper: 0, lower: 0, corner: 9 } },
  slim: { label: 'Affiné', shape: { thickness: 1.5, upper: 1, lower: 1.4, corner: 2 } },
} as const satisfies Record<string, { label: string; shape: LipShape }>;
export type LipPreset = keyof typeof LIP_PRESETS;
const DEFAULT = LIP_PRESETS.natural.shape;

/** Contact des tracés : l'embout lèvres, posé en long. */
export const LIP_TRACE = {
  model: 'lip-guide-v1',
  brush: 'lip',
  radius: 0.004,
  pressure: 0.85,
  flow: 0.95,
  brushLoad: 0.72,
  /** Durée d'un échantillon, en ms : le débit est temporel. */
  pace: 70,
  /** Écart entre deux échantillons d'un tracé, et entre deux tracés voisins, en UV. */
  step: 0.002,
  gap: 0.0016,
  /** Retrait du centre de l'embout sous le bord, en UV : un échantillon tombé hors de la zone couperait le geste. */
  edge: 0.0006,
} as const;

/** Bord naturel des lèvres, du coin droit au centre : repères 61 à 0, puis 61 à 17. L'autre moitié est son miroir. */
const HALF: Record<LipSide, readonly CanonicalUV[]> = {
  upper: [
    { u: 0.382, v: 0.3053 },
    { u: 0.3924, v: 0.3223 },
    { u: 0.4146, v: 0.3335 },
    { u: 0.4398, v: 0.3428 },
    { u: 0.4718, v: 0.3496 },
    { u: 0.5, v: 0.3475 },
  ],
  lower: [
    { u: 0.382, v: 0.3053 },
    { u: 0.3961, v: 0.2898 },
    { u: 0.4183, v: 0.2799 },
    { u: 0.4448, v: 0.2692 },
    { u: 0.4723, v: 0.2638 },
    { u: 0.5, v: 0.263 },
  ],
};
export const lipBorder = (side: LipSide): CanonicalUV[] => [
  ...HALF[side],
  ...HALF[side].slice(0, -1).reverse().map(mirrorSide),
];
/** Fente de la bouche : le trait d'une lèvre s'arrête avant l'autre. */
const SLIT = 0.3055;
const SUBDIVISIONS = 8,
  /** Lissage de la direction vers l'intérieur, en points : à l'arc, deux directions opposées se croiseraient. */
  SMOOTH = 4,
  /** Longueurs, en mm depuis le coin, où le trait prend son épaisseur et son retrait. */
  TAPER = 8,
  RETURN = 12,
  /** Part de la lèvre que le trait peut couvrir au plus. */
  COVER = 0.8,
  /** Profondeur mesurée au plus, en mm. */
  DEEP = 9,
  STEPS = 48;

/** Peau des lèvres : voir `skin-grid.ts`. */
export interface LipMeasure {
  climb(from: CanonicalUV, way: CanonicalUV, mm: number): CanonicalUV;
  /** Distance entre deux points voisins, en mm sur la peau. */
  span(a: CanonicalUV, b: CanonicalUV): number;
}
interface RailPoint {
  uv: CanonicalUV;
  /** Direction vers l'intérieur de la lèvre. */
  way: CanonicalUV;
  /** Longueur de bord depuis le coin droit, en mm. */
  run: number;
  /** Hauteur de lèvre disponible dans cette direction, en mm. */
  depth: number;
}
export interface LipSkin extends LipMeasure {
  rails: Record<LipSide, readonly RailPoint[]>;
}
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));
const smooth = (t: number) => {
  const x = clamp(t, [0, 1]);
  return x * x * (3 - 2 * x);
};
const mix = (a: CanonicalUV, b: CanonicalUV, t: number): CanonicalUV => ({
  u: a.u + (b.u - a.u) * t,
  v: a.v + (b.v - a.v) * t,
});
const unit = ({ u, v }: CanonicalUV) => {
  const size = Math.hypot(u, v);
  return { u: u / size, v: v / size };
};
/** Bord subdivisé, en segments droits comme la zone peinte : une courbe lissée promettait un bord que le dépôt n'a pas. */
const subdivide = (points: readonly CanonicalUV[]): CanonicalUV[] => [
  ...points
    .slice(1)
    .flatMap((to, i) => Array.from({ length: SUBDIVISIONS }, (_, k) => mix(points[i]!, to, k / SUBDIVISIONS))),
  points.at(-1)!,
];
/** Bords des deux lèvres mesurés une fois par visage. */
export function lipSkin(measure: LipMeasure): LipSkin {
  const rail = (side: LipSide): RailPoint[] => {
    const line = subdivide(lipBorder(side)),
      runs = [0];
    for (let i = 1; i < line.length; i++) runs.push(runs[i - 1]! + measure.span(line[i - 1]!, line[i]!));
    const total = runs.at(-1)!;
    return line.map((uv, i) => {
      const a = line[Math.max(0, i - SMOOTH)]!,
        b = line[Math.min(line.length - 1, i + SMOOTH)]!,
        inward = unit(side === 'upper' ? { u: b.v - a.v, v: a.u - b.u } : { u: a.v - b.v, v: b.u - a.u }),
        run = runs[i]!,
        // Au coin, les deux lèvres se rejoignent : le trait y rentre vers le milieu de la bouche.
        way = unit(mix({ u: uv.u < 0.5 ? 1 : -1, v: 0 }, inward, smooth(Math.min(run, total - run) / TAPER))),
        drop = (SLIT - uv.v) / way.v,
        end = { u: uv.u + way.u * drop, v: uv.v + way.v * drop };
      let depth = DEEP;
      if (drop > 0 && drop < 0.05) {
        // Longueur de peau jusqu'à la fente, par petits pas : la lèvre est bombée.
        depth = 0;
        for (let k = 0; k < 8; k++) depth += measure.span(mix(uv, end, k / 8), mix(uv, end, (k + 1) / 8));
      }
      return { uv, way, run, depth: Math.min(DEEP, depth) };
    });
  };
  return { ...measure, rails: { upper: rail('upper'), lower: rail('lower') } };
}
/** Point du bord à `run` mm du coin droit. */
function along(rail: readonly RailPoint[], run: number): RailPoint {
  let i = 1;
  while (i < rail.length - 1 && rail[i]!.run < run) i++;
  const a = rail[i - 1]!,
    b = rail[i]!,
    t = clamp((run - a.run) / Math.max(1e-9, b.run - a.run), [0, 1]);
  return { uv: mix(a.uv, b.uv, t), way: unit(mix(a.way, b.way, t)), run, depth: a.depth + (b.depth - a.depth) * t };
}
const bareAt = (shape: LipShape, side: LipSide) => shape.corner * (side === 'lower' ? 1 : 0.25);
/** Bords extérieur et intérieur du trait à `run` mm du coin droit, en mm sous le bord naturel. */
function band(shape: LipShape, side: LipSide, { run, depth }: RailPoint, total: number) {
  const room = depth * COVER,
    fromCorner = Math.min(run, total - run),
    outer = Math.min(room * 0.6, shape[side] * smooth(fromCorner / RETURN)),
    size = shape.thickness * (0.5 + 0.5 * smooth((fromCorner - bareAt(shape, side)) / TAPER));
  return [outer, Math.min(room, outer + size)] as const;
}
const inside = (skin: LipSkin, { uv, way }: RailPoint, mm: number) => (mm > 0 ? skin.climb(uv, way, mm) : uv);
/** Bords du trait d'une lèvre, appariés point à point du coin droit au coin gauche. */
export function lipEdges(shape: LipShape, side: LipSide, skin: LipSkin) {
  const rail = skin.rails[side],
    total = rail.at(-1)!.run,
    bare = Math.min(bareAt(shape, side), total * 0.4),
    outer: CanonicalUV[] = [],
    inner: CanonicalUV[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const point = along(rail, bare + ((total - 2 * bare) * i) / STEPS),
      [from, to] = band(shape, side, point, total);
    outer.push(inside(skin, point, from));
    inner.push(inside(skin, point, to));
  }
  return { outer, inner };
}
/** Contour fermé affiché par le guide. */
export function lipOutline(shape: LipShape, side: LipSide, skin: LipSkin): CanonicalUV[] {
  const { outer, inner } = lipEdges(shape, side, skin);
  return [...outer, ...inner.reverse()];
}

/** Les quatre points tenus par l'utilisateur. */
export type LipHandle = keyof LipShape;
export const LIP_HANDLES: readonly LipHandle[] = ['upper', 'thickness', 'corner', 'lower'];
/** Place du point « Épaisseur » le long de la lèvre du haut : à l'écart de l'arc et du coin. */
const THICKNESS_AT = 0.27;
export function lipHandle(shape: LipShape, name: LipHandle, skin: LipSkin): CanonicalUV {
  const side: LipSide = name === 'upper' || name === 'thickness' ? 'upper' : 'lower',
    rail = skin.rails[side],
    total = rail.at(-1)!.run,
    // Le coin réglé est celui de droite à l'écran ; l'autre suit.
    run =
      name === 'corner'
        ? total - Math.min(shape.corner, total * 0.4)
        : total * (name === 'thickness' ? THICKNESS_AT : 0.5),
    point = along(rail, run),
    [outer, inner] = band(shape, side, point, total);
  return inside(skin, point, name === 'thickness' ? inner : outer);
}
/** Valeur dont le point tombe au plus près du pointeur : les quatre points glissent chacun sur leur ligne. */
export function nearestLip(
  shape: LipShape,
  handle: LipHandle,
  distance: (shape: LipShape) => number,
): Partial<LipShape> {
  const [min, max] = LIP_LIMITS[handle];
  let best = shape[handle],
    error = Infinity;
  for (let i = 0; i <= 50; i++) {
    const value = min + ((max - min) * i) / 50,
      d = distance({ ...shape, [handle]: value });
    if (d < error) [best, error] = [value, d];
  }
  return { [handle]: best };
}
export function normalizeLips(value: unknown): LipShape {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(
    LIP_HANDLES.map(key => {
      const number = input[key];
      return [
        key,
        typeof number === 'number' && Number.isFinite(number) ? clamp(number, LIP_LIMITS[key]) : DEFAULT[key],
      ];
    }),
  ) as unknown as LipShape;
}
export const sameLips = (a: LipShape, b: LipShape) => LIP_HANDLES.every(key => a[key] === b[key]);

/**
 * Tracés parallèles qui remplissent le trait, de chaque coin vers le centre : le geste de métier, et le crayon, qui
 * s'épuise en route, laisse les deux moitiés pareilles.
 */
export function lipStrokes(shape: LipShape, skin: LipSkin): GuideStroke[] {
  const { radius, step, gap, edge } = LIP_TRACE;
  return LIP_SIDES.flatMap(side => {
    const { outer, inner } = lipEdges(shape, side, skin),
      width = Math.max(...outer.map((point, i) => Math.hypot(point.u - inner[i]!.u, point.v - inner[i]!.v))),
      passes = Math.max(1, Math.ceil(width / gap));
    return Array.from({ length: passes }, (_, pass) => {
      const line = outer.map((point, i) => {
        const to = inner[i]!,
          least = edge / Math.max(edge, Math.hypot(point.u - to.u, point.v - to.v));
        return mix(point, to, Math.max(least, (pass + 0.5) / passes));
      });
      return [line.slice(0, STEPS / 2 + 1), line.slice(STEPS / 2).reverse()].map(half => ({
        radius,
        samples: alongPath(trim(half, radius * 0.6, 0, step, 1)),
      }));
    }).flat();
  });
}

const KEY = 'makeup-lab.lip-guide.v1';
export const preferredLips = (): LipShape => readJSONPreference(KEY, normalizeLips, () => DEFAULT);
export const rememberLips = (shape: LipShape) => writeJSONPreference(KEY, shape);
