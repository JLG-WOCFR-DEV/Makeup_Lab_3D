import type { CanonicalUV } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
import type { CosmeticProduct, FaceRegion, MakeupLook } from './types';

/** Îlot indépendant à 256² dans l'atlas adaptatif, à l'écart des champs historiques. */
export const OUTER_SKIN = { u0: 1 / 128, v0: 55 / 64, size: 1 / 8, sideU: .30, sideMinV: .29, sideMaxV: .76, jawV: .695, lowerV: .90, lowerWidth: .28 } as const;
export const isOuterSkinPoint = ({ u, v }: CanonicalUV) =>
  u >= OUTER_SKIN.u0 && u <= OUTER_SKIN.u0 + OUTER_SKIN.size && v >= OUTER_SKIN.v0 && v <= OUTER_SKIN.v0 + OUTER_SKIN.size;
export function outerSkinUV(u: number, v: number): CanonicalUV | null {
  const { sideU, sideMinV, sideMaxV, jawV, lowerV, lowerWidth, u0, v0, size } = OUTER_SKIN;
  const side = (u < sideU || u > 1 - sideU) && v > sideMinV && v < sideMaxV;
  const jawAndNeck = v >= jawV && (v < lowerV || Math.abs(u - .5) < lowerWidth);
  return u >= 0 && u <= 1 && v <= 1 && (side || jawAndNeck) ? { u: u0 + u * size, v: v0 + (1 - v) * size } : null;
}
export const supportsOuterSkin = (product: CosmeticProduct) =>
  product.application?.zone === 'skin' && !product.browCosmetic && !product.surfaceCosmetic && product.allowedRegions.includes('neck');
export const allowsPaintRegion = (product: CosmeticProduct, region: FaceRegion) =>
  region === 'outerSkin' ? supportsOuterSkin(product) : product.allowedRegions.includes(region);
export const canExtendSkin = (look: MakeupLook) => look.atlas.regionMaskVersion === 'p1-regions-v5' || look.atlas.regionMaskVersion === 'p1-regions-v6';
/** Le nouveau calque est créé uniquement au premier contact du pinceau sur l'îlot. */
export function outerSkinLook(look: MakeupLook): MakeupLook {
  if (!canExtendSkin(look) || !('atlasDensity' in look) || look.atlasDensity?.model !== 'atlas-density-v4') throw new Error('Extension de peau incompatible avec cet atlas.');
  return { ...look, schemaVersion: '0.19.0', atlas: { ...look.atlas, regionMaskVersion: 'p1-regions-v6' } } as MakeupLook;
}
export const outerSkinRadius = (radius: number) => Math.max(.002, radius * .085);
