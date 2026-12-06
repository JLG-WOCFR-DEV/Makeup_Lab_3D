import { catalogEntry, type CosmeticProduct } from '../../../packages/domain/src';
import { kmCoefficients } from '../../../packages/paint-engine/src/optics';

export type GradientCollectionId = 'complexion' | 'blush' | 'powders' | 'eyes' | 'lipstick' | 'gloss' | 'brows';

export interface GradientStop {
  readonly label: string;
  readonly hex: string;
}

export interface SecondaryAxisSpec {
  readonly kind: 'undertone' | 'value';
  readonly label: string;
  readonly lowLabel: string;
  readonly midLabel: string;
  readonly highLabel: string;
}

export interface ShadeGradientSpec {
  readonly id: GradientCollectionId;
  readonly label: string;
  readonly primaryLabel: string;
  readonly stops: readonly GradientStop[];
  readonly secondary?: SecondaryAxisSpec;
  readonly fallbackTemplateId: string;
}

export interface SampledShade {
  readonly hex: string;
  readonly srgb: readonly [number, number, number];
  readonly linear: [number, number, number];
  readonly previewRgb: string;
  readonly nearestLabel: string;
}

export interface CustomShadeResult {
  readonly product: CosmeticProduct;
  readonly absorption: [number, number, number];
  readonly scattering: [number, number, number];
  readonly hex: string;
  readonly previewRgb: string;
}

export const SHADE_GRADIENTS: Readonly<Record<GradientCollectionId, ShadeGradientSpec>> = {
  complexion: {
    id: 'complexion',
    label: 'Teint',
    primaryLabel: 'Carnation',
    stops: [
      { label: 'Porcelaine', hex: '#f5e2d3' },
      { label: 'Ivoire', hex: '#ecd1bc' },
      { label: 'Beige', hex: '#deb696' },
      { label: 'Doré', hex: '#c7946c' },
      { label: 'Ambré', hex: '#a56e48' },
      { label: 'Chocolat', hex: '#74462c' },
      { label: 'Ébène', hex: '#422619' },
    ],
    secondary: {
      kind: 'undertone',
      label: 'Sous-ton',
      lowLabel: 'Froid rosé',
      midLabel: 'Neutre',
      highLabel: 'Chaud doré',
    },
    fallbackTemplateId: 'fond-teint-dore',
  },
  blush: {
    id: 'blush',
    label: 'Blush',
    primaryLabel: 'Teinte',
    stops: [
      { label: 'Pêche', hex: '#f0a98d' },
      { label: 'Corail', hex: '#e87966' },
      { label: 'Rose', hex: '#e37c96' },
      { label: 'Bois de rose', hex: '#b86375' },
      { label: 'Framboise', hex: '#b0385e' },
      { label: 'Prune', hex: '#773256' },
      { label: 'Terracotta', hex: '#b85c42' },
    ],
    secondary: {
      kind: 'value',
      label: 'Clarté / Intensité',
      lowLabel: 'Doux',
      midLabel: 'Équilibré',
      highLabel: 'Intense',
    },
    fallbackTemplateId: 'blush-rose',
  },
  powders: {
    id: 'powders',
    label: 'Poudres & bronze',
    primaryLabel: 'Teinte',
    stops: [
      { label: 'Champagne', hex: '#ecd8bc' },
      { label: 'Sable', hex: '#d8b38c' },
      { label: 'Miel doré', hex: '#c5905c' },
      { label: 'Terracotta', hex: '#b46b46' },
      { label: 'Bronze', hex: '#8b5436' },
      { label: 'Cacao froid', hex: '#5c3e30' },
    ],
    secondary: {
      kind: 'value',
      label: 'Clarté / Intensité',
      lowLabel: 'Lumineux',
      midLabel: 'Équilibré',
      highLabel: 'Profond',
    },
    fallbackTemplateId: 'bronzer-poudre-terre',
  },
  eyes: {
    id: 'eyes',
    label: 'Yeux',
    primaryLabel: 'Spectre',
    stops: [
      { label: 'Nude chaud', hex: '#d4b196' },
      { label: 'Cuivre', hex: '#b9653c' },
      { label: 'Or', hex: '#d8a93e' },
      { label: 'Émeraude', hex: '#2f8f66' },
      { label: 'Cyan', hex: '#2a93a8' },
      { label: 'Cobalt', hex: '#3258b8' },
      { label: 'Lilas', hex: '#9c78c8' },
      { label: 'Violet', hex: '#6a3b9a' },
      { label: 'Fuchsia', hex: '#c93b88' },
      { label: 'Fumé', hex: '#3c3842' },
    ],
    secondary: {
      kind: 'value',
      label: 'Clarté / Profondeur',
      lowLabel: 'Clair',
      midLabel: 'Équilibré',
      highLabel: 'Profond',
    },
    fallbackTemplateId: 'fard-chocolat',
  },
  lipstick: {
    id: 'lipstick',
    label: 'Lèvres',
    primaryLabel: 'Teinte',
    stops: [
      { label: 'Nude rosé', hex: '#c89288' },
      { label: 'Pêche', hex: '#db8973' },
      { label: 'Bois de rose', hex: '#b0636e' },
      { label: 'Corail', hex: '#dd5746' },
      { label: 'Carmin', hex: '#b62030' },
      { label: 'Framboise', hex: '#a82555' },
      { label: 'Bordeaux', hex: '#6e1c30' },
      { label: 'Prune', hex: '#582242' },
      { label: 'Cacao', hex: '#563128' },
    ],
    secondary: {
      kind: 'value',
      label: 'Intensité / Profondeur',
      lowLabel: 'Doux',
      midLabel: 'Équilibré',
      highLabel: 'Profond',
    },
    fallbackTemplateId: 'lipstick-carmin',
  },
  gloss: {
    id: 'gloss',
    label: 'Baume & lèvres',
    primaryLabel: 'Teinte',
    stops: [
      { label: 'Nude rosé', hex: '#c89288' },
      { label: 'Pêche', hex: '#db8973' },
      { label: 'Bois de rose', hex: '#b0636e' },
      { label: 'Corail', hex: '#dd5746' },
      { label: 'Carmin', hex: '#b62030' },
      { label: 'Framboise', hex: '#a82555' },
      { label: 'Bordeaux', hex: '#6e1c30' },
      { label: 'Prune', hex: '#582242' },
      { label: 'Cacao', hex: '#563128' },
    ],
    secondary: {
      kind: 'value',
      label: 'Intensité / Profondeur',
      lowLabel: 'Voile',
      midLabel: 'Équilibré',
      highLabel: 'Intense',
    },
    fallbackTemplateId: 'baume-teinte-rose',
  },
  brows: {
    id: 'brows',
    label: 'Sourcils',
    primaryLabel: 'Teinte',
    stops: [
      { label: 'Blond cendré', hex: '#b4a084' },
      { label: 'Taupe', hex: '#8d7963' },
      { label: 'Châtain', hex: '#725742' },
      { label: 'Brun chaud', hex: '#5a3d2b' },
      { label: 'Expresso', hex: '#3b281e' },
      { label: 'Noir doux', hex: '#231d1b' },
    ],
    fallbackTemplateId: 'crayon-sourcils-brun-fonce',
  },
};

export const GRADIENT_COLLECTION_IDS = Object.keys(SHADE_GRADIENTS) as GradientCollectionId[];

export function isGradientCollection(id: string): id is GradientCollectionId {
  return id in SHADE_GRADIENTS;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp11 = (v: number) => Math.min(1, Math.max(-1, v));
const round6 = (v: number) => Math.round(clamp01(v) * 1_000_000) / 1_000_000;

export function srgbChannelToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function linearChannelToSrgb(v: number): number {
  const c = clamp01(v);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function toHex(r: number, g: number, b: number): string {
  const byte = (v: number) =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Échantillonne le dégradé continu d'une collection (position [0..1], axe secondaire [-1..1]). */
export function sampleShadeGradient(collectionId: GradientCollectionId, position: number, secondary = 0): SampledShade {
  const spec = SHADE_GRADIENTS[collectionId];
  const t = clamp01(Number.isFinite(position) ? position : 0.5);
  const sec = clamp11(Number.isFinite(secondary) ? secondary : 0);
  const stops = spec.stops;
  const scaled = t * (stops.length - 1);
  const lo = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - lo;

  const a = parseHex(stops[lo]!.hex).map(srgbChannelToLinear);
  const b = parseHex(stops[lo + 1]!.hex).map(srgbChannelToLinear);
  const linBase: [number, number, number] = [
    a[0]! + (b[0]! - a[0]!) * frac,
    a[1]! + (b[1]! - a[1]!) * frac,
    a[2]! + (b[2]! - a[2]!) * frac,
  ];

  let sr = linearChannelToSrgb(linBase[0]);
  let sg = linearChannelToSrgb(linBase[1]);
  let sb = linearChannelToSrgb(linBase[2]);

  if (spec.secondary?.kind === 'undertone' && sec !== 0) {
    // Sous-ton continu : négatif = froid rosé, positif = chaud doré, proportionnel à la clarté pour préserver le naturel.
    const luma = Math.max(0.25, 0.299 * sr + 0.587 * sg + 0.114 * sb);
    const amp = 0.085 * luma;
    if (sec < 0) {
      const k = -sec;
      sr = clamp01(sr + amp * 0.45 * k);
      sg = clamp01(sg - amp * 0.35 * k);
      sb = clamp01(sb + amp * 0.7 * k);
    } else {
      const k = sec;
      sr = clamp01(sr + amp * 0.55 * k);
      sg = clamp01(sg + amp * 0.25 * k);
      sb = clamp01(sb - amp * 0.85 * k);
    }
  } else if (spec.secondary?.kind === 'value' && sec !== 0) {
    if (sec < 0) {
      // Plus clair / doux : mélange doux vers un blanc crème neutre.
      const k = -sec * 0.48;
      sr = clamp01(sr + (0.97 - sr) * k);
      sg = clamp01(sg + (0.94 - sg) * k);
      sb = clamp01(sb + (0.92 - sb) * k);
    } else {
      // Plus profond / intense : assombrit tout en préservant la richesse chromatique.
      const factor = 1 - sec * 0.55;
      const mean = (sr + sg + sb) / 3;
      const boost = 1 + sec * 0.16;
      sr = clamp01((mean + (sr - mean) * boost) * factor);
      sg = clamp01((mean + (sg - mean) * boost) * factor);
      sb = clamp01((mean + (sb - mean) * boost) * factor);
    }
  }

  const srgb: [number, number, number] = [Math.round(sr * 255), Math.round(sg * 255), Math.round(sb * 255)];
  const hex = toHex(srgb[0] / 255, srgb[1] / 255, srgb[2] / 255);
  const linear: [number, number, number] = [
    round6(Math.max(1e-3, srgbChannelToLinear(srgb[0] / 255))),
    round6(Math.max(1e-3, srgbChannelToLinear(srgb[1] / 255))),
    round6(Math.max(1e-3, srgbChannelToLinear(srgb[2] / 255))),
  ];
  const nearestLabel = stops[Math.round(scaled)]!.label;

  return {
    hex,
    srgb,
    linear,
    previewRgb: `rgb(${srgb[0]} ${srgb[1]} ${srgb[2]})`,
    nearestLabel,
  };
}

/** Dégradé CSS continu pour la piste du curseur principal (prend en compte le curseur secondaire). */
export function primaryTrackGradient(collectionId: GradientCollectionId, secondary = 0): string {
  const count = SHADE_GRADIENTS[collectionId].stops.length;
  const samples = Array.from({ length: count }, (_, i) => {
    const pos = count > 1 ? i / (count - 1) : 0;
    return sampleShadeGradient(collectionId, pos, secondary).hex;
  });
  return `linear-gradient(to right, ${samples.join(', ')})`;
}

/** Dégradé CSS continu pour la piste du curseur secondaire à la teinte courante. */
export function secondaryTrackGradient(collectionId: GradientCollectionId, position: number): string {
  const low = sampleShadeGradient(collectionId, position, -1).hex;
  const mid = sampleShadeGradient(collectionId, position, 0).hex;
  const high = sampleShadeGradient(collectionId, position, 1).hex;
  return `linear-gradient(to right, ${low}, ${mid}, ${high})`;
}

/**
 * Construit un CosmeticProduct 100 % compatible MakeupLook / .makeup à partir d'un gabarit physique
 * et d'une teinte échantillonnée, avec coefficients Kubelka-Munk K/S calculés via `kmCoefficients`.
 */
export function buildCustomShadeProduct(
  collectionId: GradientCollectionId,
  template: CosmeticProduct | undefined,
  sample: SampledShade,
): CustomShadeResult {
  const spec = SHADE_GRADIENTS[collectionId];
  const fallback = catalogEntry(spec.fallbackTemplateId)!.product;
  // Un produit gloss (sans pigment) ne peut pas recevoir de teinte dans surface-film-v1 : bascule sur le gabarit teinté.
  const base = !template || template.family === 'gloss' ? fallback : template;
  const hexCode = sample.hex.slice(1).toLowerCase();
  const id = `custom-shade-${collectionId}-${hexCode}`;
  const label = `${spec.label} · ${sample.nearestLabel}`.slice(0, 64);

  const product: CosmeticProduct = {
    ...structuredClone(base),
    id,
    label,
    parameters: {
      ...base.parameters,
      pigmentStrength: Math.max(0.05, base.parameters.pigmentStrength),
      opticalTintLinear: [...sample.linear] as [number, number, number],
      seed: fnv1a(id),
    },
  };
  delete product.application;

  const { absorption, scattering } = kmCoefficients(product);
  return {
    product,
    absorption,
    scattering,
    hex: sample.hex,
    previewRgb: sample.previewRgb,
  };
}

const CUSTOM_SHADE_PREFIX = 'custom-shade-';
export function isCustomShadeOf(productId: string, collectionId: GradientCollectionId): boolean {
  const prefix = `${CUSTOM_SHADE_PREFIX}${collectionId}-`;
  return productId.startsWith(prefix);
}
