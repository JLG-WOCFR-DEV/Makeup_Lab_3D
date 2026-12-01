import type { CosmeticProduct, FaceRegion } from './types';

/** Contrat du produit, copié dans le look ; aucune dépendance à un style de cartes ou un avatar. */
const regions: readonly FaceRegion[] = ['rightEyebrow', 'leftEyebrow'];
export function validateBrowProduct(product: CosmeticProduct): void {
  const effect = product.browCosmetic,
    hasBrows = product.allowedRegions.some(region => regions.includes(region));
  if (!effect && (!hasBrows || product.application)) return;
  if (
    !effect ||
    effect.model !== 'brow-cosmetics-v1' ||
    !['pencil', 'gel'].includes(effect.kind) ||
    !product.allowedRegions.length ||
    (!product.application && !product.allowedRegions.every(region => regions.includes(region)))
  )
    throw new Error('Produit sourcils sans modèle ou régions compatibles.');
  if (product.family !== (effect.kind === 'pencil' ? 'cream' : 'gloss'))
    throw new Error('Famille incompatible avec le cosmétique sourcils.');
  if (
    effect.kind === 'gel' &&
    (product.parameters.pigmentStrength !== 0 || product.parameters.opticalTintLinear.some(value => value !== 1))
  )
    throw new Error('Le gel sourcils v1 doit être transparent.');
}
