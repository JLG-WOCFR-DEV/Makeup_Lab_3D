import { catalogEntry, MAX_LOOK_LAYERS } from './catalog';
import { sourceProductId } from './skin-application';
import type { CosmeticProduct, FaceRegion, MakeupLayer, MakeupLook } from './types';

/**
 * Réservation par paire produit × région. Un calque vide ajouté en fin de liste ne déplace aucune
 * tuile et ne change aucun bit de l'existant. study-capacity-v2 étend les plafonds en v0.15 ; les
 * gestes, les résolutions et les solveurs restent inchangés.
 */
/** Cellules par calque sur p1-regions-v4 / atlas-density-v3 à 1024² ; qualifiées contre la disposition réelle. */
export const REGION_CELLS: Readonly<Record<FaceRegion, number>> = {
  rightCheek: 22200,
  leftCheek: 22200,
  upperLip: 44044,
  lowerLip: 42416,
  rightEyelid: 83808,
  leftEyelid: 83808,
  faceSkin: 218736,
  rightEyebrow: 53640,
  leftEyebrow: 53640,
  neck: 70602,
  outerSkin: 65536,
  rightEyelashes: 38007,
  leftEyelashes: 37638,
};
/** Sur p1-regions-v5 / atlas-density-v4, seules les joues et la peau qui les entoure changent. */
export const WIDE_REGION_CELLS: Readonly<Record<FaceRegion, number>> = {
  ...REGION_CELLS,
  rightCheek: 75744,
  leftCheek: 75481,
  faceSkin: 213528,
};
/** p1-regions-v7 : l'îlot périphérique se limite au domaine affiché, sa tuile passe de 256 × 256 à 256 × 182. */
export const OUTER_SKIN_V2_CELLS: Readonly<Record<FaceRegion, number>> = { ...WIDE_REGION_CELLS, outerSkin: 46592 };
/** p1-regions-v8 : queues de sourcils prolongées, tuiles de 521 × 131. */
export const WIDE_BROW_CELLS: Readonly<Record<FaceRegion, number>> = {
  ...OUTER_SKIN_V2_CELLS,
  rightEyebrow: 68251,
  leftEyebrow: 68251,
};
/** Masque v9 : la tuile de la lèvre supérieure gagne une rangée à 2048². */
const LIP_CORNER_CELLS = { ...WIDE_BROW_CELLS, upperLip: 44528 };
export const cellTable = (look: Pick<MakeupLook, 'atlas'>) =>
  look.atlas.regionMaskVersion === 'p1-regions-v9'
    ? LIP_CORNER_CELLS
    : look.atlas.regionMaskVersion === 'p1-regions-v8'
      ? WIDE_BROW_CELLS
      : look.atlas.regionMaskVersion === 'p1-regions-v7'
        ? OUTER_SKIN_V2_CELLS
        : look.atlas.regionMaskVersion === 'p1-regions-v5' || look.atlas.regionMaskVersion === 'p1-regions-v6'
          ? WIDE_REGION_CELLS
          : REGION_CELLS;
/** Plafond historique du checkpoint, conservé jusqu'à v0.14. */
export const MAX_STUDY_CELLS = 2_000_000;
/** Le format v0.14 borne les réserves de pinceau à 32 produits, même sans calque. */
export const MAX_STUDY_PRODUCTS = 32;
export const STUDY_CAPACITY_V1 = { layers: MAX_LOOK_LAYERS, cells: MAX_STUDY_CELLS } as const;
/** v0.15 : 64 Mo au plus par tampon matériel Float32 (sous la limite WebGPU de 128 Mio). */
export const STUDY_CAPACITY_V2 = { layers: 64, cells: 4_000_000 } as const;
export const studyCapacity = (look: Pick<MakeupLook, 'schemaVersion'>) =>
  look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.22.0' ||
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.20.0' ||
  look.schemaVersion === '0.19.0' ||
  look.schemaVersion === '0.18.0' ||
  look.schemaVersion === '0.17.0' ||
  look.schemaVersion === '0.16.0' ||
  look.schemaVersion === '0.15.0'
    ? STUDY_CAPACITY_V2
    : STUDY_CAPACITY_V1;

/** Promotion seulement après un ajout explicite qui dépasse l'ancien budget ; aucun champ ne change. */
export function expandedStudyLook(look: MakeupLook): MakeupLook {
  if (look.schemaVersion !== '0.14.0' || !canAllocateLayers(look)) return look;
  return look.layers.length > STUDY_CAPACITY_V1.layers ||
    regionCells(
      look.layers.map(layer => layer.region),
      cellTable(look),
    ) > STUDY_CAPACITY_V1.cells
    ? { ...look, schemaVersion: '0.15.0' }
    : look;
}

/** Les études antérieures gardent leur masque et leur densité : leurs zones ne s'étendent pas. */
export const canAllocateLayers = (look: MakeupLook) =>
  (look.schemaVersion === '0.14.0' ||
    look.schemaVersion === '0.26.0' ||
    look.schemaVersion === '0.25.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0' ||
    look.schemaVersion === '0.15.0') &&
  (look.atlasDensity.model === 'atlas-density-v3' || look.atlasDensity.model === 'atlas-density-v4');

/** Zones d'usage du produit : celles de sa source au catalogue, les autres sont réservées au premier contact. */
export function primaryRegions(product: CosmeticProduct): FaceRegion[] {
  const source = catalogEntry(sourceProductId(product))?.product.allowedRegions ?? [];
  const regions = source.filter(region => product.allowedRegions.includes(region));
  return regions.length ? regions : [...product.allowedRegions];
}
export const regionCells = (regions: readonly FaceRegion[], cells = WIDE_REGION_CELLS) =>
  regions.reduce((sum, region) => sum + cells[region], 0);

/** Raison du refus, ou null. Les zones déjà réservées ne coûtent rien. */
export function allocationRefusal(
  layers: readonly Pick<MakeupLayer, 'productId' | 'region'>[],
  productId: string,
  regions: readonly FaceRegion[],
  cells = WIDE_REGION_CELLS,
  capacity: { layers: number; cells: number } = STUDY_CAPACITY_V1,
) {
  const missing = regions.filter(
    region => !layers.some(layer => layer.productId === productId && layer.region === region),
  );
  if (layers.length + missing.length > capacity.layers) return `Cette étude a atteint ses ${capacity.layers} calques.`;
  if (regionCells([...layers.map(layer => layer.region), ...missing], cells) > capacity.cells)
    return 'Cette étude a atteint sa capacité.';
  return null;
}

/** Allocation v1 historique : chaque produit en pose libre réserve ses zones d'usage. */
export function primaryLayersLook<T extends MakeupLook>(look: T): T {
  return {
    ...look,
    layers: look.layers.filter(layer => {
      const product = look.products.find(product => product.id === layer.productId);
      return !product?.application || primaryRegions(product).includes(layer.region);
    }),
  } as T;
}

/** Nouvelle trousse seulement : toutes les zones seront réservées au premier contact. */
export function deferredLayersLook<T extends MakeupLook>(look: T): T {
  if (!canAllocateLayers(look)) return look;
  if (look.strokes.length || look.checkpoints.length || ('toolCleanEvents' in look && look.toolCleanEvents.length))
    throw new Error('Une étude commencée conserve ses calques.');
  return { ...look, layers: [] };
}
