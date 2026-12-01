import type { CosmeticProduct, FaceRegion } from './types';

/** skin-application-v1 : nouvelles copies de produits, jamais une migration des gestes. */
export const SKIN_APPLICATION_REGIONS: readonly FaceRegion[] = [
  'rightCheek',
  'leftCheek',
  'rightEyelid',
  'leftEyelid',
  'faceSkin',
  'rightEyebrow',
  'leftEyebrow',
  'neck',
];
const LIPS: readonly FaceRegion[] = ['upperLip', 'lowerLip'];
const LASHES: readonly FaceRegion[] = ['rightEyelashes', 'leftEyelashes'];
export const sourceProductId = (product: CosmeticProduct) => product.application?.sourceProductId ?? product.id;

export function skinApplicationProduct(source: CosmeticProduct): CosmeticProduct {
  if (source.application) return structuredClone(source);
  const zone =
    source.surfaceCosmetic?.kind === 'mascara'
      ? 'mascara'
      : !source.browCosmetic && source.allowedRegions.some(region => LIPS.includes(region))
        ? 'lips'
        : 'skin';
  return {
    ...structuredClone(source),
    id: `${source.id}-free`,
    application: { model: 'skin-application-v1', sourceProductId: source.id, zone },
    allowedRegions: [
      ...(zone === 'lips'
        ? LIPS
        : zone === 'mascara'
          ? [...SKIN_APPLICATION_REGIONS, ...LASHES]
          : SKIN_APPLICATION_REGIONS),
    ],
  };
}

export function validateSkinApplication(product: CosmeticProduct) {
  const rule = product.application;
  if (!rule) return;
  if (rule.model !== 'skin-application-v1' || !rule.sourceProductId || product.id !== `${rule.sourceProductId}-free`)
    throw new Error('Application sur la peau sans modèle ou source valide.');
  if (
    !['skin', 'lips', 'mascara'].includes(rule.zone) ||
    (rule.zone === 'mascara') !== (product.surfaceCosmetic?.kind === 'mascara')
  )
    throw new Error('Application incompatible avec la surface du produit.');
  if (
    (rule.zone === 'lips' && (product.browCosmetic || product.surfaceCosmetic)) ||
    (product.family === 'gloss' && !product.browCosmetic && rule.zone !== 'lips')
  )
    throw new Error('Le gloss de lèvres reste réservé aux lèvres.');
  const expected =
    rule.zone === 'lips'
      ? LIPS
      : rule.zone === 'mascara'
        ? [...SKIN_APPLICATION_REGIONS, ...LASHES]
        : SKIN_APPLICATION_REGIONS;
  if (
    product.allowedRegions.length !== expected.length ||
    !expected.every(region => product.allowedRegions.includes(region))
  )
    throw new Error('Régions incompatibles avec skin-application-v1.');
}
