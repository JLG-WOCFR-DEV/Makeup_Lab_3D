import type { CosmeticProduct, FaceRegion } from '../../domain/src';

/** brow-cosmetics-v1 : film transparent sur les fibres, normalisé et non calibré. */
export const BROW_COSMETICS = {
  model: 'brow-cosmetics-v1',
  gel: { binderExtinction: 6, widthMultiplier: 0.55, absorptionMultiplier: 1.12 },
} as const;

export const isBrowGel = (product: CosmeticProduct) =>
  product.browCosmetic?.model === BROW_COSMETICS.model && product.browCosmetic.kind === 'gel';

/** Le liant reste après séchage ; le canal véhicule+libéré n'est jamais une couverture. */
export function browGelCoverage(legacy: number, binder: number, opacity: number) {
  return (1 - Math.exp(-(legacy + binder) * BROW_COSMETICS.gel.binderExtinction)) * opacity;
}

export const isBrowGelLayer = (product: CosmeticProduct, region: FaceRegion) =>
  isBrowGel(product) && (!product.application || region === 'rightEyebrow' || region === 'leftEyebrow');
