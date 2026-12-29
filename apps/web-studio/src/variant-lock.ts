import type { LightTouch } from './lighting';
import type { DirectLightAngles } from './liquid-glass';
import type { StudioOptions } from './studio-types';

/**
 * variant-compare-v1 (OP-08) : l'original et la variante sont rendus l'un après l'autre par le même studio, sous un
 * verrou pris au départ de la variante. Caméra et taille sont celles du départ, la pose est celle du repos (visage,
 * tête, mèches), et les réglages d'affichage doivent être identiques : sinon la comparaison est refusée avec la raison,
 * jamais montrée entre deux lumières ou deux personnages. Rien de ceci n'entre dans le look ni dans le projet.
 */
export const VARIANT_COMPARE = { model: 'variant-compare-v1', longestEdge: 1280 } as const;

/** Réglages d'outil, d'aide ou de mouvement : ils ne changent pas l'image comparée (la pose est figée au repos). */
const IGNORED = new Set<keyof StudioOptions>([
  'brush',
  'brushAngle',
  'faceTarget',
  'tool',
  'productId',
  'radius',
  'pressure',
  'before',
  'view',
  'brushLoad',
  'brushUnlimited',
  'brushSymmetry',
  'brushStabilization',
  'flow',
  'zoneOutlines',
  'studioGlass',
  'mascaraContact',
  'mascaraProfile',
  'paintMapping',
  'skinWidth',
  'stencil',
  'faceGem',
  'faceMotion',
  'hairMotion',
  'jewelryMotion',
]);
const LIGHT = new Set<keyof StudioOptions>(['lighting', 'kelvin', 'exposureEV', 'toneMapping', 'ambientOcclusion']);
const CHARACTER = new Set<keyof StudioOptions>([
  'metahumanFace',
  'hairStyle',
  'hairTint',
  'hairColor',
  'brows',
  'browTint',
  'eyelashes',
  'eyeColor',
  'eyeColorRight',
  'jewelry',
  'freckles',
  'vitiligo',
]);

export type VariantLightOptions = Pick<
  StudioOptions,
  'lighting' | 'kelvin' | 'exposureEV' | 'toneMapping' | 'ambientOcclusion'
>;

export interface VariantRenderState {
  options: StudioOptions;
  /** Orientation imposée à la lumière clé, `null` sans réglage manuel. */
  directLight: DirectLightAngles | null;
  /** Douceur et débouchage (light-touch-v1) ; absent sans réglage. */
  lightTouch?: LightTouch | null;
  /** Niveau effectif de l'Auto (les fibres et l'occlusion en dépendent), `null` hors Auto. */
  quality: number | null;
  /** Décor du Shooting ou ambiance de l'Atelier FX affichés (identité de texture), sinon `null`. */
  backdrop: string | null;
  width: number;
  height: number;
}

export interface VariantViewLock {
  model: typeof VARIANT_COMPARE.model;
  position: [number, number, number];
  target: [number, number, number];
  keys: { light: string; character: string; render: string; frame: string };
  /** De quoi reprendre la lumière du départ. */
  light: VariantLightOptions & { directLight: DirectLightAngles | null; lightTouch?: LightTouch | null };
}

export type VariantMismatch = 'light' | 'character' | 'render' | 'frame';

const stable = (value: unknown): string =>
  JSON.stringify(value, (_, inner) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  ) ?? 'null';

export function variantRenderKeys(state: VariantRenderState): VariantViewLock['keys'] {
  const light: Record<string, unknown> = { directLight: state.directLight, backdrop: state.backdrop },
    character: Record<string, unknown> = {},
    render: Record<string, unknown> = { quality: state.quality };
  if (state.lightTouch) light.lightTouch = state.lightTouch;
  for (const [key, value] of Object.entries(state.options) as [keyof StudioOptions, unknown][]) {
    if (IGNORED.has(key) || value === undefined) continue;
    (LIGHT.has(key) ? light : CHARACTER.has(key) ? character : render)[key] = value;
  }
  return {
    light: stable(light),
    character: stable(character),
    render: stable(render),
    frame: `${Math.round(state.width)}x${Math.round(state.height)}`,
  };
}

export function createVariantLock(
  state: VariantRenderState,
  position: readonly number[],
  target: readonly number[],
): VariantViewLock {
  const { lighting, kelvin, exposureEV, toneMapping, ambientOcclusion } = state.options;
  return {
    model: VARIANT_COMPARE.model,
    position: [position[0]!, position[1]!, position[2]!],
    target: [target[0]!, target[1]!, target[2]!],
    keys: variantRenderKeys(state),
    light: {
      lighting,
      kelvin,
      exposureEV,
      toneMapping,
      ambientOcclusion,
      directLight: state.directLight,
      ...(state.lightTouch && { lightTouch: state.lightTouch }),
    },
  };
}

/** Raisons, dans l'ordre d'affichage, qui empêchent de comparer à l'identique. Vide : la comparaison est permise. */
export function variantMismatches(lock: VariantViewLock, state: VariantRenderState): VariantMismatch[] {
  const keys = variantRenderKeys(state);
  return (['character', 'light', 'render', 'frame'] as const).filter(part => keys[part] !== lock.keys[part]);
}

const REASONS: Record<VariantMismatch, string> = {
  character: 'le personnage (visage, coiffure, sourcils, cils, yeux ou bijoux)',
  light: 'la lumière',
  render: 'les réglages de rendu',
  frame: 'la taille de la fenêtre',
};
export function variantMismatchMessage(reasons: readonly VariantMismatch[]) {
  const parts = reasons.map(reason => REASONS[reason]);
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : (parts[0] ?? '');
  return `Comparaison impossible à l’identique : ${listed} ${parts.length > 1 ? 'ont' : 'a'} changé depuis l’original. Revenez aux mêmes réglages pour comparer.`;
}

export class VariantLockError extends Error {
  constructor(readonly reasons: VariantMismatch[]) {
    super(variantMismatchMessage(reasons));
    this.name = 'VariantLockError';
  }
}

/** Titres des deux entrées de Mes looks. Bornés comme `libraryTitle()` (140 caractères). */
export function variantTitles(title: string) {
  // Un nouvel essai depuis un original ou une variante rouverts ne cumule pas les suffixes.
  const stem = title
    .trim()
    .replace(/(?: · (?:original|variante))+$/u, '')
    .trim();
  const base = Array.from(stem || 'Étude')
    .slice(0, 120)
    .join('');
  return { original: `${base} · original`, variant: `${base} · variante` };
}
