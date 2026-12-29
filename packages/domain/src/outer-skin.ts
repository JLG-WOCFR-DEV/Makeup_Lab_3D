import type { CanonicalUV } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
import type { CosmeticProduct, FaceRegion, MakeupLook } from './types';

/** Îlot indépendant à 256² dans l'atlas adaptatif, à l'écart des champs historiques. */
export const OUTER_SKIN = {
  u0: 1 / 128,
  v0: 55 / 64,
  size: 1 / 8,
  sideU: 0.3,
  sideMinV: 0.29,
  sideMaxV: 0.76,
  jawV: 0.695,
  lowerV: 0.9,
  lowerWidth: 0.28,
} as const;
export const isOuterSkinPoint = ({ u, v }: CanonicalUV) =>
  u >= OUTER_SKIN.u0 &&
  u <= OUTER_SKIN.u0 + OUTER_SKIN.size &&
  v >= OUTER_SKIN.v0 &&
  v <= OUTER_SKIN.v0 + OUTER_SKIN.size;
/** Domaine natif (UV0) que le fragment affiche sur l'îlot : même condition que `avatar-surface.ts`. */
export function inOuterSkinDomain(u: number, v: number) {
  const { sideU, sideMinV, sideMaxV, jawV, lowerV, lowerWidth } = OUTER_SKIN;
  const side = (u < sideU || u > 1 - sideU) && v > sideMinV && v < sideMaxV;
  const jawAndNeck = v >= jawV && (v < lowerV || Math.abs(u - 0.5) < lowerWidth);
  return u >= 0 && u <= 1 && v <= 1 && (side || jawAndNeck);
}
export function outerSkinUV(u: number, v: number): CanonicalUV | null {
  const { u0, v0, size } = OUTER_SKIN;
  return inOuterSkinDomain(u, v) ? { u: u0 + u * size, v: v0 + (1 - v) * size } : null;
}
/**
 * outer-skin-v2 (masque p1-regions-v7) : une cellule de l'îlot n'appartient à la peau périphérique que si
 * son point natif est affichable. Le masque v6 gardait tout le rectangle, dont près de la moitié d'une
 * empreinte posée au bord recevait du pigment invisible. Budget, dépôt, estompe, étalement et rendu
 * lisent tous ce masque : ils partagent donc ce domaine.
 */
export function inOuterSkinIsland({ u, v }: CanonicalUV) {
  const { u0, v0, size } = OUTER_SKIN;
  return inOuterSkinDomain((u - u0) / size, 1 - (v - v0) / size);
}
export const supportsOuterSkin = (product: CosmeticProduct) =>
  product.application?.zone === 'skin' &&
  !product.browCosmetic &&
  !product.surfaceCosmetic &&
  product.allowedRegions.includes('neck');
export const allowsPaintRegion = (product: CosmeticProduct, region: FaceRegion) =>
  region === 'outerSkin' ? supportsOuterSkin(product) : product.allowedRegions.includes(region);
export const hasWideBrowMask = (look: Pick<MakeupLook, 'atlas'>) =>
  look.atlas.regionMaskVersion === 'p1-regions-v8' || look.atlas.regionMaskVersion === 'p1-regions-v9';
export const canExtendSkin = (look: MakeupLook) =>
  look.atlas.regionMaskVersion === 'p1-regions-v5' ||
  look.atlas.regionMaskVersion === 'p1-regions-v6' ||
  look.atlas.regionMaskVersion === 'p1-regions-v7' ||
  hasWideBrowMask(look);
/** v0.19 (masque v6, historique), v0.20 (masque v7) et v0.21 (masque v8) portent l'îlot de peau périphérique. */
export const hasOuterSkin = (look: Pick<MakeupLook, 'schemaVersion'>) =>
  look.schemaVersion === '0.19.0' ||
  look.schemaVersion === '0.20.0' ||
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.22.0';
/** Le nouveau calque est créé uniquement au premier contact du pinceau sur l'îlot. Une étude v0.19 garde son masque v6. */
export function outerSkinLook(look: MakeupLook): MakeupLook {
  if (hasOuterSkin(look)) return look;
  if (!canExtendSkin(look) || !('atlasDensity' in look) || look.atlasDensity?.model !== 'atlas-density-v4')
    throw new Error('Extension de peau incompatible avec cet atlas.');
  return {
    ...look,
    schemaVersion: '0.20.0',
    atlas: { ...look.atlas, regionMaskVersion: 'p1-regions-v7' },
  } as MakeupLook;
}
export const outerSkinRadius = (radius: number) => Math.max(0.002, radius * 0.085);

/**
 * brow-tail-v1 (masque p1-regions-v8, MakeupLook v0.21) : queue des sourcils prolongée vers la tempe. Seule
 * une étude vide, sans geste ni nettoyage, y passe : une étude peinte garde son masque, aucune cellule de
 * teint déjà maquillée ne change de région. Le masque v8 contient aussi l'îlot périphérique v7.
 */
export function wideBrowsLook(look: MakeupLook): MakeupLook {
  if (
    look.schemaVersion === '0.26.0' ||
    look.schemaVersion === '0.25.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    !canExtendSkin(look) ||
    !('atlasDensity' in look) ||
    look.atlasDensity?.model !== 'atlas-density-v4'
  )
    return look;
  if (look.strokes.length || look.checkpoints.length || ('toolCleanEvents' in look && look.toolCleanEvents.length))
    return look;
  return {
    ...look,
    schemaVersion: '0.21.0',
    atlas: { ...look.atlas, regionMaskVersion: 'p1-regions-v8' },
  } as MakeupLook;
}
