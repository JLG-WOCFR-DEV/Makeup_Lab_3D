import type { CosmeticProduct } from './types';

/** extended-surfaces-v1 : îlots réservés hors du visage canonique. Coordonnées look, V vers le haut. */
export const SURFACE_ISLANDS = {
  neck: { u0: 0.02, v0: 0.02, width: 0.14, height: 0.12 },
  rightEyelashes: { u0: 0.8, v0: 0.01, width: 0.18, height: 0.05 },
  leftEyelashes: { u0: 0.8, v0: 0.08, width: 0.18, height: 0.05 },
} as const;
export type SurfaceIsland = keyof typeof SURFACE_ISLANDS;
export const isSurfaceIsland = (id: string): id is SurfaceIsland => Object.hasOwn(SURFACE_ISLANDS, id);
export const isFuzzCoating = (product: CosmeticProduct) => product.surfaceCosmetic?.kind === 'fuzz';
export const needsExtendedSurfaces = (products: readonly CosmeticProduct[]) =>
  products.some(p => p.surfaceCosmetic || p.allowedRegions.some(isSurfaceIsland));
export function validateSurfaceProduct(product: CosmeticProduct) {
  const effect = product.surfaceCosmetic;
  if (effect && (effect.model !== 'fiber-coating-v1' || !['fuzz', 'mascara'].includes(effect.kind)))
    throw new Error('Modèle de dépôt sur fibres inconnu.');
  const lashes = product.allowedRegions.some(region => region.endsWith('Eyelashes'));
  if (lashes !== (effect?.kind === 'mascara')) throw new Error('Le mascara exige une surface de cils.');
  if (
    effect?.kind === 'mascara' &&
    (product.family !== 'cream' ||
      (!product.application && !product.allowedRegions.every(region => region.endsWith('Eyelashes'))))
  )
    throw new Error('Masque de mascara incompatible.');
  if (
    effect?.kind === 'fuzz' &&
    (product.family !== 'powder' ||
      (!product.application &&
        !product.allowedRegions.every(region => ['faceSkin', 'rightCheek', 'leftCheek'].includes(region))))
  )
    throw new Error('Le voile de duvet exige une poudre sur le visage.');
}
