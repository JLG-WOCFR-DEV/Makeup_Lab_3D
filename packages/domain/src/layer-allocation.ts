import { catalogEntry, MAX_LOOK_LAYERS } from './catalog';
import { sourceProductId } from './skin-application';
import type { CosmeticProduct, FaceRegion, MakeupLayer, MakeupLook } from './types';

/**
 * layer-allocation-v1 : une étude v0.14 peut réserver ses calques par paire produit × région, à la
 * demande. Un calque vide ne contribue à aucun solveur : l'ajouter en fin de liste ne déplace aucune
 * tuile et ne change aucun bit de l'existant. Le format, les gestes et les solveurs restent inchangés.
 */
/** Cellules par calque sur p1-regions-v4 / atlas-density-v3 à 1024² ; qualifiées contre la disposition réelle. */
export const REGION_CELLS: Readonly<Record<FaceRegion, number>> = {
  rightCheek: 22200, leftCheek: 22200, upperLip: 44044, lowerLip: 42416, rightEyelid: 83808, leftEyelid: 83808,
  faceSkin: 218736, rightEyebrow: 53640, leftEyebrow: 53640, neck: 70602, rightEyelashes: 38007, leftEyelashes: 37638,
};
/** Sur p1-regions-v5 / atlas-density-v4, seules les joues et la peau qui les entoure changent. */
export const WIDE_REGION_CELLS: Readonly<Record<FaceRegion, number>> = { ...REGION_CELLS, rightCheek: 75744, leftCheek: 75481, faceSkin: 213528 };
export const cellTable = (look: Pick<MakeupLook, 'atlas'>) => look.atlas.regionMaskVersion === 'p1-regions-v5' ? WIDE_REGION_CELLS : REGION_CELLS;
/** Plafond du checkpoint (`validateCheckpoint`), que l'archive `.makeup` peut contenir entièrement. */
export const MAX_STUDY_CELLS = 2_000_000;

/** Les études antérieures gardent leur masque et leur densité : leurs zones ne s'étendent pas. */
export const canAllocateLayers = (look: MakeupLook) => look.schemaVersion === '0.14.0' && (look.atlasDensity.model === 'atlas-density-v3' || look.atlasDensity.model === 'atlas-density-v4');

/** Zones d'usage du produit : celles de sa source au catalogue, les autres sont réservées au premier contact. */
export function primaryRegions(product: CosmeticProduct): FaceRegion[] {
  const source = catalogEntry(sourceProductId(product))?.product.allowedRegions ?? [];
  const regions = source.filter(region => product.allowedRegions.includes(region));
  return regions.length ? regions : [...product.allowedRegions];
}
export const regionCells = (regions: readonly FaceRegion[], cells = WIDE_REGION_CELLS) => regions.reduce((sum, region) => sum + cells[region], 0);

/** Raison du refus, ou null. Les zones déjà réservées ne coûtent rien. */
export function allocationRefusal(layers: readonly Pick<MakeupLayer, 'productId' | 'region'>[], productId: string, regions: readonly FaceRegion[], cells = WIDE_REGION_CELLS) {
  const missing = regions.filter(region => !layers.some(layer => layer.productId === productId && layer.region === region));
  if (layers.length + missing.length > MAX_LOOK_LAYERS) return `Cette étude a atteint ses ${MAX_LOOK_LAYERS} calques.`;
  if (regionCells([...layers.map(layer => layer.region), ...missing], cells) > MAX_STUDY_CELLS) return 'Cette étude a atteint sa capacité.';
  return null;
}

/** Nouvelle étude : chaque produit en pose libre ne réserve que ses zones d'usage. */
export function primaryLayersLook<T extends MakeupLook>(look: T): T {
  return { ...look, layers: look.layers.filter(layer => {
    const product = look.products.find(product => product.id === layer.productId);
    return !product?.application || primaryRegions(product).includes(layer.region);
  }) } as T;
}
