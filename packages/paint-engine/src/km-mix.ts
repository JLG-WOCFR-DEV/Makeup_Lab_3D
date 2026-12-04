import type { CosmeticProduct, FaceRegion } from '../../domain/src';
import { SKIN_APPLICATION_REGIONS } from '../../domain/src/skin-application';
import { kmCoefficients } from './optics';

type Vec3 = [number, number, number];

export interface MixIngredient {
  product: CosmeticProduct;
  /** Proportion libre (>= 0), normalisée automatiquement avec les autres ingrédients. */
  weight: number;
}

export interface KmMixOptions {
  id?: string;
  label?: string;
}

export interface KmMixResult {
  product: CosmeticProduct;
  absorption: Vec3;
  scattering: Vec3;
  reflectanceLinear: Vec3;
  previewRgb: string;
  finish: 'matte' | 'satin' | 'shiny';
  finishLabel: string;
  proportions: number[];
}

const EXCLUDED_REGIONS = new Set<FaceRegion>(['outerSkin', 'rightEyelashes', 'leftEyelashes']);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round4 = (v: number) => Math.round(clamp01(v) * 10_000) / 10_000;
const round6 = (v: number) => Math.round(clamp01(v) * 1_000_000) / 1_000_000;

const srgbByte = (linear: number) =>
  Math.round(255 * clamp01(linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055));

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function shortLabel(label: string): string {
  const parts = label.split('·');
  return (parts.length > 1 ? parts.slice(1).join('·') : label).trim();
}

/**
 * Palette « Dos de la main » : mélange physique Kubelka-Munk à deux flux de 2 ou 3 produits.
 * Additionne les coefficients d'absorption K et de diffusion S pondérés par les proportions et la force pigmentaire,
 * puis en déduit la réflectance en couche épaisse R∞ = 1 + (K/S) − √((K/S)² + 2(K/S)).
 * Retourne un CosmeticProduct 100 % conforme aux schémas MakeupLook existants (sans changement de schéma).
 */
export function mixKubelkaMunkProducts(ingredients: readonly MixIngredient[], options: KmMixOptions = {}): KmMixResult {
  if (ingredients.length < 2 || ingredients.length > 3)
    throw new Error('Le mélangeur Kubelka-Munk accepte entre 2 et 3 produits.');

  const weights = ingredients.map(item => (Number.isFinite(item.weight) && item.weight > 0 ? item.weight : 0));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) throw new Error('Au moins un produit doit avoir une proportion strictement positive.');

  const proportions = weights.map(w => w / totalWeight);
  const active = ingredients
    .map((item, index) => ({ product: item.product, w: proportions[index]! }))
    .filter(item => item.w > 0);

  const kSum: Vec3 = [0, 0, 0];
  const sSum: Vec3 = [0, 0, 0];
  let optSum = 0;

  for (const { product, w } of active) {
    if (product.family === 'gloss') continue;
    const km = kmCoefficients(product);
    const optWeight = w * Math.max(0.05, product.parameters.pigmentStrength);
    optSum += optWeight;
    for (let c = 0; c < 3; c++) {
      kSum[c] = kSum[c]! + optWeight * km.absorption[c]!;
      sSum[c] = sSum[c]! + optWeight * km.scattering[c]!;
    }
  }

  const allGloss = optSum <= 0;
  const absorption: Vec3 = allGloss ? [0, 0, 0] : [kSum[0] / optSum, kSum[1] / optSum, kSum[2] / optSum];
  const scattering: Vec3 = allGloss ? [0, 0, 0] : [sSum[0] / optSum, sSum[1] / optSum, sSum[2] / optSum];
  const reflectanceLinear: Vec3 = allGloss
    ? [1, 1, 1]
    : ([0, 1, 2].map(c => {
        const s = Math.max(scattering[c]!, 1e-9);
        const ratio = Math.max(0, absorption[c]! / s);
        const rInf = 1 + ratio - Math.sqrt(ratio * ratio + 2 * ratio);
        return round6(Math.max(1e-3, Math.min(1, rInf)));
      }) as Vec3);

  const powderWeight = active.reduce((sum, item) => sum + (item.product.family === 'powder' ? item.w : 0), 0);
  const glossWeight = active.reduce((sum, item) => sum + (item.product.family === 'gloss' ? item.w : 0), 0);
  const family: CosmeticProduct['family'] = allGloss
    ? 'gloss'
    : powderWeight >= 0.5 && glossWeight <= 0.25
      ? 'powder'
      : 'cream';

  const blendParam = (pick: (p: CosmeticProduct['parameters']) => number) =>
    round4(active.reduce((sum, item) => sum + item.w * pick(item.product.parameters), 0));

  const viscosity = family === 'powder' ? 0 : blendParam(p => p.viscosity);
  const adhesion = blendParam(p => p.adhesion);
  const grain = blendParam(p => p.grain);
  const pigmentStrength =
    family === 'gloss'
      ? 0
      : Math.max(
          0.05,
          blendParam(p => p.pigmentStrength),
        );
  const spread = blendParam(p => p.spread);
  const wetness = family === 'powder' ? 0 : blendParam(p => p.wetness);
  const roughness = blendParam(p => p.roughness);
  const specular = blendParam(p => p.specular);

  const regionSet = new Set<FaceRegion>();
  for (const { product } of active) {
    for (const region of product.allowedRegions) {
      if (!EXCLUDED_REGIONS.has(region)) regionSet.add(region);
    }
  }
  const allowedRegions: FaceRegion[] = regionSet.size > 0 ? [...regionSet] : [...SKIN_APPLICATION_REGIONS];

  const signature = active
    .map(item => `${item.product.id}:${Math.round(item.w * 1000)}`)
    .sort()
    .join('|');
  const hash = fnv1a(signature);
  const rawId = options.id?.trim().replace(/[^A-Za-z0-9._-]/g, '-');
  const id = rawId && rawId.length > 0 ? rawId.slice(0, 80) : `mix-${hash.toString(16).padStart(8, '0')}`;
  const defaultLabel = `Mélange · ${active.map(item => shortLabel(item.product.label)).join(' + ')}`.slice(0, 64);
  const label = options.label?.trim() ? options.label.trim().slice(0, 64) : defaultLabel;

  const finish: KmMixResult['finish'] =
    family === 'gloss' || roughness <= 0.35 || specular >= 0.55 ? 'shiny' : roughness >= 0.68 ? 'matte' : 'satin';
  const finishLabel = finish === 'matte' ? 'Mat' : finish === 'shiny' ? 'Brillant' : 'Satiné';

  const product: CosmeticProduct = {
    id,
    label,
    family,
    allowedRegions,
    parameters: {
      viscosity,
      adhesion,
      grain,
      pigmentStrength,
      spread,
      wetness,
      roughness,
      specular,
      opticalTintLinear: reflectanceLinear,
      seed: hash,
    },
  };

  const previewRgb = family === 'gloss' ? 'rgb(244 238 232)' : `rgb(${reflectanceLinear.map(srgbByte).join(' ')})`;

  return {
    product,
    absorption,
    scattering,
    reflectanceLinear,
    previewRgb,
    finish,
    finishLabel,
    proportions,
  };
}
