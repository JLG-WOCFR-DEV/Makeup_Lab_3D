import { brushOffset, mirrorFootprint } from '../../../packages/domain/src/skin-width';
import { readChoice, readPreference, writePreference } from './preference-store';
import {
  compatibleSurfaceLayers,
  compatibleSurfaceRegions,
  type BrushSample,
  type BrushStroke,
  type CanonicalUV,
  type CosmeticProduct,
  type FaceRegion,
  type MakeupLayer,
  type MakeupLook,
} from '../../../packages/domain/src';
import { allowsPaintRegion, isOuterSkinPoint } from '../../../packages/domain/src/outer-skin';
import { subzoneAt } from '../../../packages/domain/src/face-subzones';
import { SURFACE_ISLANDS } from '../../../packages/domain/src/surface-cosmetics';
import { isMicellarCottonStroke, micellarStrokeId } from '../../../packages/paint-engine/src/micellar-cotton';

/**
 * Outils d'aide au tracé : symétrie miroir, stabilisateur (« lazy mouse »), diamètre lisible et pipette.
 * Préférences locales d'interface, hors MakeupLook et hors projet `.makeup` : aucun format ni solveur ne change.
 */

export type StrokeStabilization = 'off' | 'soft' | 'steady';
export const STROKE_STABILIZATION_MODES: readonly {
  id: StrokeStabilization;
  label: string;
  hint: string;
  alpha: number;
  pullRadius: number;
}[] = [
  { id: 'off', label: 'Direct', hint: 'suit exactement le pointeur, sans lissage', alpha: 1, pullRadius: 0 },
  {
    id: 'soft',
    label: 'Doux',
    hint: 'lisse les micro-tremblements tout en restant réactif',
    alpha: 0.45,
    pullRadius: 0,
  },
  {
    id: 'steady',
    label: 'Précis',
    hint: 'stabilisateur à corde pour l’eyeliner et le contour des lèvres',
    alpha: 0.24,
    pullRadius: 0.0035,
  },
];
export const isStrokeStabilization = (value: unknown): value is StrokeStabilization =>
  STROKE_STABILIZATION_MODES.some(mode => mode.id === value);

const SYMMETRY_KEY = 'makeup-lab.brush-symmetry.v1';
const STABILIZATION_KEY = 'makeup-lab.brush-stabilization.v1';

/** Symétrie miroir gauche ↔ droite : désactivée par défaut (préserve les harness historiques). */
export function preferredBrushSymmetry(): boolean {
  return readPreference(SYMMETRY_KEY) === 'true';
}
export function rememberBrushSymmetry(enabled: boolean) {
  writePreference(SYMMETRY_KEY, String(enabled));
}

/** Stabilisateur de tracé : désactivé par défaut (préserve les harness historiques). */
export function preferredBrushStabilization(): StrokeStabilization {
  return readChoice(STABILIZATION_KEY, isStrokeStabilization, 'off');
}
export function rememberBrushStabilization(mode: StrokeStabilization) {
  writePreference(STABILIZATION_KEY, mode);
}

/**
 * Symétrie sagittale en coordonnées UV canoniques MediaPipe 468 (axe u = 0,5).
 * Les îlots périphériques (oreilles, bas du cou) ne sont pas symétriques autour de u = 0,5 : renvoie null.
 */
export function mirrorCanonicalUV(uv: CanonicalUV): CanonicalUV | null {
  if (isOuterSkinPoint(uv)) return null;
  const u = 1 - uv.u;
  if (u < 0 || u > 1 || uv.v < 0 || uv.v > 1) return null;
  return { u, v: uv.v };
}

/** Miroir horizontal de l'angle d'un applicateur elliptique ou biseauté. */
export const mirrorBrushAngle = (angleRad: number) => (angleRad === 0 ? 0 : -angleRad);

const isNeckPoint = ({ u, v }: CanonicalUV) => {
  const { u0, v0, width, height } = SURFACE_ISLANDS.neck;
  return u >= u0 && u <= u0 + width && v >= v0 && v <= v0 + height;
};
/** Dépliages séparés de l'atlas : visage, cou, peau périphérique. Un trait ne se raccorde pas de l'un à l'autre. */
export const paintIsland = (uv: CanonicalUV): 'outerSkin' | 'neck' | 'face' =>
  isOuterSkinPoint(uv) ? 'outerSkin' : isNeckPoint(uv) ? 'neck' : 'face';

/** Au-delà, deux positions successives du pointeur ne sont plus un même trait ; c'est aussi le plus grand retard permis. */
const STEADY_REACH = 0.045;
/** Reste de trait rattrapé au relâchement : sous `least` (0,25 mm) un appui reste une touche, pas un petit trait. */
const SETTLE = { least: 0.0012, minStep: 0.0008, maxStep: 0.004 } as const;

/**
 * Lissage exponentiel / « lazy mouse » en UV canoniques, réinitialisé à chaque nouvel appui
 * ou franchissement d'îlot pour ne jamais tirer un segment à travers une couture d'atlas.
 * Le trait lissé suit le pointeur avec du retard : `settle()` rend ce qui manque pour finir où il s'est arrêté.
 */
export class StrokeStabilizer {
  private current: CanonicalUV | null = null;
  /** Dernière position réelle du pointeur, et longueur du dernier pas du trait lissé. */
  private target: CanonicalUV | null = null;
  private pace = 0;
  reset() {
    this.current = this.target = null;
    this.pace = 0;
  }
  get started() {
    return !!this.current;
  }
  /** Rien n'a encore été tiré depuis le premier point. */
  get idle() {
    return this.pace === 0;
  }
  /** Le pointeur quitte la peau, change d'îlot ou saute : le trait en cours s'arrête à sa dernière position. */
  leaves(uv: CanonicalUV | null) {
    return (
      !!this.target &&
      (!uv ||
        paintIsland(this.target) !== paintIsland(uv) ||
        Math.hypot(uv.u - this.target.u, uv.v - this.target.v) > STEADY_REACH)
    );
  }
  step(uv: CanonicalUV, mode: StrokeStabilization): CanonicalUV | null {
    if (mode === 'off' || !this.current || this.leaves(uv)) {
      this.current = { u: uv.u, v: uv.v };
      this.target = this.current;
      this.pace = 0;
      return mode === 'off' ? uv : this.current;
    }
    const spec = STROKE_STABILIZATION_MODES.find(entry => entry.id === mode) ?? STROKE_STABILIZATION_MODES[0]!;
    this.target = { u: uv.u, v: uv.v };
    const dx = uv.u - this.current.u,
      dy = uv.v - this.current.v,
      dist = Math.hypot(dx, dy);
    if (dist < 1e-9 || dist <= spec.pullRadius) return null;
    // En mode corde, la cible recule de `pullRadius` sur le segment vers le pointeur. Un geste rapide garde au plus
    // STEADY_REACH de retard : le trait suit de plus près au lieu de se recaler d'un coup sur le pointeur.
    const pace = Math.max((dist - spec.pullRadius) * spec.alpha, dist - STEADY_REACH);
    this.current = { u: this.current.u + (dx * pace) / dist, v: this.current.v + (dy * pace) / dist };
    this.pace = pace;
    return this.current;
  }
  /** Points qui mènent le trait lissé jusqu'au pointeur, au pas du geste ; vide si le trait y est déjà. */
  settle(): CanonicalUV[] {
    const from = this.current,
      to = this.target;
    if (!from || !to) return [];
    const dist = Math.hypot(to.u - from.u, to.v - from.v);
    if (dist < SETTLE.least) return [];
    const step = Math.min(SETTLE.maxStep, Math.max(SETTLE.minStep, this.pace)),
      count = Math.max(1, Math.floor(dist / step));
    this.current = to;
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 1) / count;
      return i + 1 === count ? to : { u: from.u + (to.u - from.u) * t, v: from.v + (to.v - from.v) * t };
    });
  }
}

/**
 * Estimation lisible du diamètre du pinceau sur le visage canonique (~160 mm de large sur ~0,75 UV, soit ~210 mm / UV).
 * Remplace l'affichage brut en « UV » dans l'interface ; reste purement indicatif.
 */
export function formatBrushDiameter(radiusUV: number): string {
  const mm = radiusUV * 2 * 210;
  return mm < 5 ? `~${mm.toFixed(1).replace('.', ',')} mm` : `~${Math.round(mm)} mm`;
}

/**
 * Pipette sans relecture GPU : retrouve le dernier produit déposé (calque visible) couvrant le point UV donné.
 * Parcourt les gestes du plus récent au plus ancien ; ne modifie ni le look ni les buffers.
 */
export function pickPaintedProduct(
  look: MakeupLook,
  uv: CanonicalUV,
  region: FaceRegion | null,
): CosmeticProduct | null {
  const layersById = new Map(look.layers.map(layer => [layer.id, layer]));
  const productsById = new Map(look.products.map(product => [product.id, product]));
  for (let i = look.strokes.length - 1; i >= 0; i--) {
    const stroke = look.strokes[i]! as BrushStroke;
    if (stroke.mode !== 'deposit' || !stroke.samples.length) continue;
    const layer = layersById.get(stroke.layerId);
    if (!layer || !layer.visible) continue;
    const product = productsById.get(layer.productId);
    if (!product) continue;
    // Vérifie que la zone pointée correspond au calque ou à sa surface continue.
    if (region) {
      const layerIds = stroke.surface?.layerIds ?? [layer.id];
      const matchesRegion =
        layerIds.some(id => layersById.get(id)?.region === region) ||
        (stroke.surface && compatibleSurfaceRegions(product, layer.region).includes(region));
      if (!matchesRegion) continue;
    }
    const reach = Math.max(stroke.radiusUV * 1.15, 0.008);
    for (let j = stroke.samples.length - 1; j >= 0; j--) {
      const sample = stroke.samples[j]!;
      const [x, y] = brushOffset(sample, reach, sample.uv.u - uv.u, sample.uv.v - uv.v);
      if (x * x + y * y <= 1) return product;
    }
  }
  return null;
}

export type MirrorStrokePlan =
  | { kind: 'ready'; stroke: BrushStroke; layer: MakeupLayer }
  | { kind: 'missing'; regions: FaceRegion[] }
  | { kind: 'skip' };

/**
 * Construit le geste miroir d'un segment clos, strictement compatible avec `MakeupLook` et `parseLook()` :
 * - `simulationTick` calé au tick courant (>= dernier tick du geste source) ;
 * - `tMs` réinitialisé à 0 et monotone ;
 * - couches compatibles recalculées côté opposé (ou demande d'allocation si une couche manque).
 */
export function buildMirrorStroke(
  source: BrushStroke,
  look: MakeupLook,
  product: CosmeticProduct,
  regionOf: (uv: CanonicalUV) => FaceRegion | null,
  faceTargetId: string | undefined,
  tick: number,
  supply: number,
  touchedFor?: (uv: CanonicalUV, region: FaceRegion, previous?: CanonicalUV) => FaceRegion[],
  locked: (layer: Pick<MakeupLayer, 'productId' | 'region'>) => boolean = () => false,
): MirrorStrokePlan {
  if (!source.samples.length) return { kind: 'skip' };
  const mapped: { sample: BrushSample; region: FaceRegion }[] = [];
  for (const sample of source.samples) {
    const uv = mirrorCanonicalUV(sample.uv);
    if (!uv) continue;
    const region = regionOf(uv);
    if (!region || !allowsPaintRegion(product, region) || !subzoneAt(uv, faceTargetId, region)) continue;
    // layer-session-v1 : le miroir n'entre pas dans un côté verrouillé.
    if (locked({ productId: product.id, region })) continue;
    mapped.push({
      sample: {
        ...sample,
        uv,
        angleRad: mirrorBrushAngle(sample.angleRad),
        ...(sample.footprint && { footprint: mirrorFootprint(sample.footprint) }),
      },
      region,
    });
  }
  if (!mapped.length) return { kind: 'skip' };
  const firstRegion = mapped[0]!.region;
  const needed = new Set<FaceRegion>([firstRegion]);
  if (source.surface && touchedFor) {
    let previous: CanonicalUV | undefined;
    for (const { sample, region } of mapped) {
      for (const zone of touchedFor(sample.uv, region, previous)) needed.add(zone);
      previous = sample.uv;
    }
  } else {
    for (const { region } of mapped) needed.add(region);
  }
  const missing = [...needed].filter(
    zone =>
      !locked({ productId: product.id, region: zone }) &&
      !look.layers.some(layer => layer.productId === product.id && layer.region === zone),
  );
  if (missing.length) return { kind: 'missing', regions: missing };
  const layer = look.layers.find(entry => entry.productId === product.id && entry.region === firstRegion);
  if (!layer) return { kind: 'skip' };
  const baseT = mapped[0]!.sample.tMs;
  let lastT = 0;
  const samples: BrushSample[] = mapped.map(({ sample }) => {
    const tMs = Math.max(lastT, sample.tMs - baseT);
    lastT = tMs;
    return {
      uv: sample.uv,
      pressure: sample.pressure,
      angleRad: sample.angleRad,
      tMs,
      ...(sample.footprint && { footprint: sample.footprint }),
      ...(source.material ? { simulationTick: tick } : {}),
    };
  });
  const stroke: BrushStroke = {
    ...source,
    // brush-stencil-v1 : le geste miroir retourne la forme (aile d'eyeliner, croissant, goutte).
    ...(source.contact?.stencil
      ? { contact: { ...source.contact, stencil: { ...source.contact.stencil, flip: !source.contact.stencil.flip } } }
      : {}),
    id: isMicellarCottonStroke(source) ? micellarStrokeId() : crypto.randomUUID(),
    layerId: layer.id,
    load: source.mode === 'deposit' ? supply : source.load,
    samples,
    ...(source.surface
      ? {
          surface: {
            ...source.surface,
            layerIds: compatibleSurfaceLayers(look, product, firstRegion)
              .filter(entry => !locked(entry))
              .map(entry => entry.id),
            continuation: undefined,
          },
        }
      : {}),
  };
  if (stroke.surface && stroke.surface.continuation === undefined) delete stroke.surface.continuation;
  return { kind: 'ready', stroke, layer };
}
