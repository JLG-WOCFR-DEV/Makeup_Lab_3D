import outerSkinSchema from '../schemas/makeup-look.v0.19.schema.json';
import outerSkinV2Schema from '../schemas/makeup-look.v0.20.schema.json';
import browTailSchema from '../schemas/makeup-look.v0.21.schema.json';
import mascaraProfileSchema from '../schemas/makeup-look.v0.22.schema.json';
import shadeSwapSchema from '../schemas/makeup-look.v0.23.schema.json';
import paintMappingSchema from '../schemas/makeup-look.v0.24.schema.json';
export { PAINT_MAPPING, hasPaintMapping, paintMappingLook, type PaintMappingModel } from './paint-mapping';
import { allowsPaintRegion } from './outer-skin';
import cosmeticSurfaceSchema from '../schemas/makeup-look.v0.18.schema.json';
import boundarySchema from '../schemas/makeup-look.v0.17.schema.json';
export {
  SHADE_SWAP,
  applyShadeSwap,
  canSwapShade,
  hasShadeSwaps,
  lastActionIsShadeSwap,
  revertShadeSwap,
  shadeSwapEvent,
  shadeSwapLook,
  shadeSwapRefusal,
} from './shade-swap';
import { validateShadeSwaps } from './shade-swap';
export { MASCARA_PROFILE, hasMascaraProfile, mascaraProfileLook, mascaraProfileWeight } from './mascara-profile';
export { boundaryFinishLook, cosmeticSurfaceLook, hasCosmeticSurface, hasBoundaryFinish } from './continuous-skin';
import continuousSchema from '../schemas/makeup-look.v0.16.schema.json';
import { validateContinuousStroke } from './continuous-skin';
import { validateMascaraProfile } from './mascara-profile';
export { continuousSkinLook, compatibleSurfaceLayers, compatibleSurfaceRegions } from './continuous-skin';
import capacitySchema from '../schemas/makeup-look.v0.15.schema.json';
import { cellTable, regionCells, studyCapacity } from './layer-allocation';
import applicationSchema from '../schemas/makeup-look.v0.14.schema.json';
import { validateSkinApplication } from './skin-application';
export { skinApplicationProduct, sourceProductId, SKIN_APPLICATION_REGIONS } from './skin-application';
import interactiveGroomSchema from '../schemas/makeup-look.v0.13.schema.json';
import individualGroomSchema from '../schemas/makeup-look.v0.12.schema.json';
import groomSchema from '../schemas/makeup-look.v0.11.schema.json';
import surfaceSchema from '../schemas/makeup-look.v0.10.schema.json';
import { needsExtendedSurfaces, validateSurfaceProduct } from './surface-cosmetics';
import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../../02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json';
import finiteSchema from '../schemas/makeup-look.v0.2.schema.json';
import filmSchema from '../schemas/makeup-look.v0.3.schema.json';
import flowSchema from '../schemas/makeup-look.v0.4.schema.json';
import pickupSchema from '../schemas/makeup-look.v0.5.schema.json';
import regionsSchema from '../schemas/makeup-look.v0.6.schema.json';
import contactSchema from '../schemas/makeup-look.v0.8.schema.json';
import browSchema from '../schemas/makeup-look.v0.9.schema.json';
import { validateBrowProduct } from './brow-cosmetics';
import densitySchema from '../schemas/makeup-look.v0.7.schema.json';
import type {
  MakeupLook,
  MakeupLayer,
  FiniteBrushLook,
  LegacyLook,
  FilmLook,
  FlowLook,
  PickupLook,
  RegionsLook,
  DensityLook,
  ContactLook,
  BrowLook,
  SurfaceLook,
  GroomLook,
  IndividualGroomLook,
  InteractiveGroomLook,
  BrushStroke,
  CosmeticProduct,
  FaceRegion,
} from './types';
import { defaultKit } from './catalog';
export type * from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
export type {
  MakeupLook,
  BrushStroke,
  BrushSample,
  FiniteBrushLook,
  FilmLook,
  FlowLook,
  FlowEvent,
  PickupLook,
  RegionsLook,
  DensityLook,
  ContactLook,
  BrowLook,
  SurfaceLook,
  GroomLook,
  IndividualGroomLook,
  InteractiveGroomLook,
  BrowCosmetic,
  ToolCleanEvent,
  ShadeSwapEvent,
  FaceRegion,
  CosmeticProduct,
  MakeupLayer,
} from './types';

export const ATLAS = {
  id: 'mediapipe-canonical-468',
  atlasVersion: '1.0.0',
  topologyVersion: '468-v1',
  width: 1024,
  height: 1024,
  regionMaskVersion: 'p0-polygons-v1',
  handedness: 'subject',
} as const;

/** Same atlas on the p1-regions-v2 mask: the four p0 regions unchanged, plus eyelids and face skin. */
export const ATLAS_V2 = { ...ATLAS, regionMaskVersion: 'p1-regions-v2' } as const;
/** Les sourcils sont réservés aux nouvelles études ; aucun remappage des anciens champs. */
export const ATLAS_V3 = { ...ATLAS, regionMaskVersion: 'p1-regions-v3' } as const;
export const ATLAS_V4 = { ...ATLAS, regionMaskVersion: 'p1-regions-v4' } as const;
/** Joues élargies des nouvelles études libres ; une étude v0.14 sur le masque v4 le garde. */
export const ATLAS_V5 = { ...ATLAS, regionMaskVersion: 'p1-regions-v5' } as const;
export const EYEBROW_REGIONS: readonly FaceRegion[] = ['rightEyebrow', 'leftEyebrow'];
/** Regions of the p0-polygons-v1 mask; any other region needs MakeupLook v0.6 and ATLAS_V2. */
export const V1_REGIONS: readonly FaceRegion[] = ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip'];

export const REGION_LABELS: Record<FaceRegion, string> = {
  leftCheek: 'Joue gauche',
  rightCheek: 'Joue droite',
  upperLip: 'Lèvre supérieure',
  lowerLip: 'Lèvre inférieure',
  leftEyelid: 'Paupière gauche',
  rightEyelid: 'Paupière droite',
  faceSkin: 'Teint',
  rightEyebrow: 'Sourcil droit',
  leftEyebrow: 'Sourcil gauche',
  neck: 'Cou',
  outerSkin: 'Oreilles, mâchoire et bas du cou',
  rightEyelashes: 'Cils droits',
  leftEyelashes: 'Cils gauches',
};

/** Looks with autonomous flow events (v0.4 and later). */
export const hasFlow = (
  look: MakeupLook,
): look is
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook => look.schemaVersion === '0.4.0' || hasPickup(look);
/** Looks with retained brush pickup and clean events (v0.5 and later). */
export const hasPickup = (
  look: MakeupLook,
): look is
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook =>
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.22.0' ||
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.20.0' ||
  look.schemaVersion === '0.19.0' ||
  look.schemaVersion === '0.18.0' ||
  look.schemaVersion === '0.17.0' ||
  look.schemaVersion === '0.16.0' ||
  look.schemaVersion === '0.15.0' ||
  look.schemaVersion === '0.14.0' ||
  look.schemaVersion === '0.13.0' ||
  look.schemaVersion === '0.12.0' ||
  look.schemaVersion === '0.11.0' ||
  look.schemaVersion === '0.10.0' ||
  look.schemaVersion === '0.9.0' ||
  look.schemaVersion === '0.8.0' ||
  look.schemaVersion === '0.5.0' ||
  hasRegionsV2(look);
/** Looks avec les paupières et le teint : masque v2, ou v3 pour les sourcils. */
export const hasRegionsV2 = (
  look: MakeupLook,
): look is
  | RegionsLook
  | DensityLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook
  | (ContactLook & { atlas: typeof ATLAS_V2 }) =>
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.22.0' ||
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.20.0' ||
  look.schemaVersion === '0.19.0' ||
  look.schemaVersion === '0.18.0' ||
  look.schemaVersion === '0.17.0' ||
  look.schemaVersion === '0.16.0' ||
  look.schemaVersion === '0.15.0' ||
  look.schemaVersion === '0.14.0' ||
  look.schemaVersion === '0.13.0' ||
  look.schemaVersion === '0.12.0' ||
  look.schemaVersion === '0.11.0' ||
  look.schemaVersion === '0.10.0' ||
  look.schemaVersion === '0.9.0' ||
  look.schemaVersion === '0.6.0' ||
  look.schemaVersion === '0.7.0' ||
  (look.schemaVersion === '0.8.0' && look.atlas.regionMaskVersion === ATLAS_V2.regionMaskVersion);

/** Default kit of makeup-catalog-v1; kept as a constant for older callers and harnesses. */
export const PRODUCTS: CosmeticProduct[] = defaultKit();
export {
  CATALOG,
  catalogEntry,
  defaultKit,
  kitFrom,
  parseCatalog,
  BASE_LABELS,
  COVERAGE_LABELS,
  FINISH_LABELS,
  MAX_LOOK_LAYERS,
  MAX_SKIN_PRODUCTS,
  type CatalogEntry,
  type ProductCatalog,
} from './catalog';
export {
  MAX_STUDY_CELLS,
  MAX_STUDY_PRODUCTS,
  STUDY_CAPACITY_V1,
  STUDY_CAPACITY_V2,
  studyCapacity,
  expandedStudyLook,
  REGION_CELLS,
  WIDE_REGION_CELLS,
  OUTER_SKIN_V2_CELLS,
  WIDE_BROW_CELLS,
  allocationRefusal,
  cellTable,
  canAllocateLayers,
  deferredLayersLook,
  primaryLayersLook,
  primaryRegions,
  regionCells,
} from './layer-allocation';
export {
  ROUTINE,
  parseRoutine,
  routineStepOf,
  type MakeupRoutine,
  type RoutineOption,
  type RoutineStep,
} from './routine';

const productLayer = (product: CosmeticProduct, region: FaceRegion, order: number): MakeupLayer => ({
  id: `${product.id}-${region}`,
  productId: product.id,
  label: `${product.label} / ${REGION_LABELS[region]}`,
  region,
  visible: true,
  opacity: 1,
  order,
});
/** Appends without moving anything: existing tiles keep their offsets (layer-allocation-v1). */
export function withProductLayers<T extends MakeupLook>(
  look: T,
  product: CosmeticProduct,
  regions: readonly FaceRegion[],
  load = 0.65,
): T {
  const known = look.products.findIndex(entry => entry.id === product.id),
    order = known < 0 ? look.products.length : known;
  const missing = regions.filter(
    region => !look.layers.some(layer => layer.productId === product.id && layer.region === region),
  );
  return {
    ...look,
    products: known < 0 ? [...look.products, structuredClone(product)] : look.products,
    layers: [...look.layers, ...missing.map(region => productLayer(product, region, order))],
    ...(known < 0 && 'brushReserves' in look ? { brushReserves: { ...look.brushReserves, [product.id]: load } } : {}),
  } as T;
}

/** A new look copies its kit; layers are product × allowed region, in kit order. */
export function createLook(products: CosmeticProduct[] = PRODUCTS): LegacyLook {
  return {
    schemaVersion: '0.1.0',
    id: crypto.randomUUID(),
    title: 'Étude de maquillage',
    createdAt: new Date().toISOString(),
    atlas: { ...ATLAS },
    products: structuredClone(products),
    layers: products.flatMap((p, order) => p.allowedRegions.map(region => productLayer(p, region, order))),
    strokes: [],
    checkpoints: [],
    metadata: { notes: 'P0 : dépôt surfacique expérimental, champs normalisés sans calibration physique.' },
  };
}

/** Old strokes retain their solver; the new format adds replayable finite transfers. */
export function finiteBrushLook(look: LegacyLook | FiniteBrushLook, fill?: number): FiniteBrushLook;
export function finiteBrushLook(
  look: MakeupLook,
  fill?: number,
):
  | FiniteBrushLook
  | FilmLook
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook;
export function finiteBrushLook(
  look: MakeupLook,
  fill = 0.65,
):
  | FiniteBrushLook
  | FilmLook
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook {
  return look.schemaVersion !== '0.1.0'
    ? look
    : {
        ...look,
        schemaVersion: '0.2.0',
        brushReserves: Object.fromEntries(look.products.map(product => [product.id, fill])),
      };
}

export function createFiniteLook(products?: CosmeticProduct[]): FiniteBrushLook {
  return finiteBrushLook(createLook(products));
}
export function filmLook(look: LegacyLook | FiniteBrushLook | FilmLook): FilmLook;
export function filmLook(
  look: MakeupLook,
):
  | FilmLook
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook;
export function filmLook(
  look: MakeupLook,
):
  | FilmLook
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook {
  return 'simulation' in look
    ? look
    : { ...finiteBrushLook(look), schemaVersion: '0.3.0', simulation: { model: 'surface-film-v1', tick: 0 } };
}
export function createFilmLook(products?: CosmeticProduct[]): FilmLook {
  return filmLook(createFiniteLook(products));
}
export function setLookFlow(look: LegacyLook | FiniteBrushLook | FilmLook | FlowLook, enabled: boolean): FlowLook;
export function setLookFlow(look: PickupLook, enabled: boolean): PickupLook;
export function setLookFlow(look: RegionsLook, enabled: boolean): RegionsLook;
export function setLookFlow(look: DensityLook, enabled: boolean): DensityLook;
export function setLookFlow(look: BrowLook, enabled: boolean): BrowLook;
export function setLookFlow(
  look: MakeupLook,
  enabled: boolean,
):
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook;
export function setLookFlow(
  look: MakeupLook,
  enabled: boolean,
):
  | FlowLook
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook {
  const prepared = filmLook(look);
  const next:
    | FlowLook
    | PickupLook
    | RegionsLook
    | DensityLook
    | ContactLook
    | BrowLook
    | SurfaceLook
    | GroomLook
    | IndividualGroomLook
    | InteractiveGroomLook = hasFlow(prepared)
    ? structuredClone(prepared)
    : {
        ...prepared,
        schemaVersion: '0.4.0',
        simulation: { model: 'surface-flow-v1', tick: prepared.simulation.tick, flowEvents: [] },
      };
  const events = next.simulation.flowEvents,
    tick = next.simulation.tick;
  if (events.at(-1)?.tick === tick) events[events.length - 1] = { tick, enabled };
  else if (events.at(-1)?.enabled !== enabled) events.push({ tick, enabled });
  if (events.length > 100) throw new Error('Limite de cent changements d’étalement atteinte.');
  return next;
}
export function createFlowLook(products?: CosmeticProduct[]): FlowLook {
  return setLookFlow(createFilmLook(products), true);
}
export function pickupLook(look: RegionsLook): RegionsLook;
export function pickupLook(look: DensityLook): DensityLook;
export function pickupLook(look: BrowLook): BrowLook;
export function pickupLook(
  look: MakeupLook,
):
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook;
export function pickupLook(
  look: MakeupLook,
):
  | PickupLook
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook {
  if (hasPickup(look)) return look;
  const prepared = look.schemaVersion === '0.4.0' ? look : (setLookFlow(look, false) as FlowLook);
  return { ...prepared, schemaVersion: '0.5.0', toolCleanEvents: [] };
}
export function createPickupLook(products?: CosmeticProduct[]): PickupLook {
  return pickupLook(createFlowLook(products)) as PickupLook;
}
/**
 * v0.6 on the p1-regions-v2 mask. The four p0 regions keep their codes and polygons, so their tiles and
 * fields are unchanged; only new regions appear.
 */
export function regionsLook(
  look: MakeupLook,
):
  | RegionsLook
  | DensityLook
  | ContactLook
  | BrowLook
  | SurfaceLook
  | GroomLook
  | IndividualGroomLook
  | InteractiveGroomLook {
  const prepared = pickupLook(look);
  return hasRegionsV2(prepared)
    ? prepared
    : { ...prepared, schemaVersion: prepared.schemaVersion === '0.8.0' ? '0.8.0' : '0.6.0', atlas: { ...ATLAS_V2 } };
}
/**
 * v0.7: the v2 regions on an adaptive atlas (atlas-density-v1). Only for a study without gesture:
 * the layer resolutions change, so existing fields could not be carried over.
 */
export function densityLook(look: BrowLook): BrowLook;
export function densityLook(
  look: MakeupLook,
): DensityLook | BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook;
export function densityLook(
  look: MakeupLook,
): DensityLook | BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook {
  const prepared = regionsLook(look);
  if (
    prepared.schemaVersion === '0.24.0' ||
    prepared.schemaVersion === '0.23.0' ||
    prepared.schemaVersion === '0.22.0' ||
    prepared.schemaVersion === '0.21.0' ||
    prepared.schemaVersion === '0.20.0' ||
    prepared.schemaVersion === '0.19.0' ||
    prepared.schemaVersion === '0.18.0' ||
    prepared.schemaVersion === '0.17.0' ||
    prepared.schemaVersion === '0.16.0' ||
    prepared.schemaVersion === '0.15.0' ||
    prepared.schemaVersion === '0.14.0' ||
    prepared.schemaVersion === '0.13.0' ||
    prepared.schemaVersion === '0.12.0' ||
    prepared.schemaVersion === '0.11.0' ||
    prepared.schemaVersion === '0.7.0' ||
    prepared.schemaVersion === '0.10.0' ||
    prepared.schemaVersion === '0.9.0'
  )
    return prepared;
  if (prepared.strokes.length || prepared.toolCleanEvents.length)
    throw new Error('La densité adaptative ne s’applique qu’à une étude vide.');
  return { ...prepared, schemaVersion: '0.7.0', atlasDensity: { model: 'atlas-density-v1' } };
}
export const needsRegionsV2 = (products: readonly CosmeticProduct[]) =>
  products.some(product => product.allowedRegions.some(region => !V1_REGIONS.includes(region)));
/**
 * New study for a kit: v0.4 on the historical mask, or v0.7 (v2 regions, adaptive atlas) when a
 * product reaches eyelids or face skin. v0.6 stays readable but is no longer created.
 */
export function createStudyLook(
  products?: CosmeticProduct[],
): FlowLook | DensityLook | BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook {
  const look = createFlowLook(products);
  if (look.products.some(product => product.application)) {
    for (const product of look.products) {
      validateSkinApplication(product);
      validateBrowProduct(product);
      validateSurfaceProduct(product);
    }
    return {
      ...surfaceLook(look),
      schemaVersion: '0.14.0',
      atlas: { ...ATLAS_V5 },
      atlasDensity: { model: 'atlas-density-v4' },
    };
  }
  return needsExtendedSurfaces(look.products)
    ? surfaceLook(look)
    : look.products.some(
          product => product.browCosmetic || product.allowedRegions.some(region => EYEBROW_REGIONS.includes(region)),
        )
      ? browLook(look)
      : needsRegionsV2(look.products)
        ? densityLook(look)
        : look;
}

/** Le masque v3 retranche les sourcils du teint : il est réservé aux études sans matière. */
export function browLook(look: InteractiveGroomLook): InteractiveGroomLook;
export function browLook(look: IndividualGroomLook): IndividualGroomLook;
export function browLook(look: GroomLook): GroomLook;
export function browLook(look: SurfaceLook): SurfaceLook;
export function browLook(
  look: Exclude<MakeupLook, SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook>,
): BrowLook;
export function browLook(
  look: MakeupLook,
): BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook;
export function browLook(
  look: MakeupLook,
): BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook {
  if (
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0' ||
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0' ||
    look.schemaVersion === '0.13.0' ||
    look.schemaVersion === '0.12.0' ||
    look.schemaVersion === '0.11.0' ||
    look.schemaVersion === '0.10.0'
  )
    return look;
  if (look.schemaVersion === '0.9.0') return look;
  const prepared = pickupLook(look);
  if (prepared.strokes.length || prepared.toolCleanEvents.length)
    throw new Error('Les zones sourcils exigent une nouvelle étude vide.');
  return { ...prepared, schemaVersion: '0.9.0', atlas: { ...ATLAS_V3 }, atlasDensity: { model: 'atlas-density-v2' } };
}

export function surfaceLook(look: InteractiveGroomLook): InteractiveGroomLook;
export function surfaceLook(look: IndividualGroomLook): IndividualGroomLook;
export function surfaceLook(look: GroomLook): GroomLook;
export function surfaceLook(look: Exclude<MakeupLook, GroomLook>): SurfaceLook;
export function surfaceLook(look: MakeupLook): SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook;
export function surfaceLook(look: MakeupLook): SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook {
  if (
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0' ||
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0' ||
    look.schemaVersion === '0.13.0' ||
    look.schemaVersion === '0.12.0' ||
    look.schemaVersion === '0.11.0' ||
    look.schemaVersion === '0.10.0'
  )
    return look;
  const prepared = pickupLook(look);
  if (prepared.strokes.length || prepared.toolCleanEvents.length)
    throw new Error('Les nouvelles surfaces exigent une étude vide.');
  return { ...prepared, schemaVersion: '0.10.0', atlas: { ...ATLAS_V4 }, atlasDensity: { model: 'atlas-density-v3' } };
}

const ajv = new Ajv2020({ allErrors: true });
ajv.addFormat('date-time', (s: string) => /^\d{4}-\d\d-\d\dT/.test(s) && Number.isFinite(Date.parse(s)));
/**
 * Chaque format se compile à son premier usage : les vingt-et-un schémas compilés à l'import occupaient le fil principal
 * environ 0,1 s avant le premier affichage, alors qu'une session n'en lit qu'un ou deux. Même validateur, mêmes erreurs.
 */
function lazySchema<T>(source: Parameters<typeof ajv.compile>[0]) {
  let compiled: ReturnType<typeof ajv.compile<T>> | undefined;
  const validate = (value: unknown): value is T => (compiled ??= ajv.compile<T>(source))(value) === true;
  return Object.defineProperty(validate, 'errors', { get: () => compiled?.errors }) as typeof validate & {
    readonly errors: ReturnType<typeof ajv.compile>['errors'];
  };
}
const validateSchema = lazySchema<LegacyLook>(schema);
const validateFiniteSchema = lazySchema<FiniteBrushLook>(finiteSchema);
const validateFilmSchema = lazySchema<FilmLook>(filmSchema);
const validateFlowSchema = lazySchema<FlowLook>(flowSchema);
const validatePickupSchema = lazySchema<PickupLook>(pickupSchema);
const validateRegionsSchema = lazySchema<RegionsLook>(regionsSchema);
const validateContactSchema = lazySchema<ContactLook>(contactSchema);
const validateOuterSkinSchema = lazySchema<InteractiveGroomLook>(outerSkinSchema);
const validateOuterSkinV2Schema = lazySchema<InteractiveGroomLook>(outerSkinV2Schema);
const validateBrowTailSchema = lazySchema<InteractiveGroomLook>(browTailSchema);
const validateMascaraProfileSchema = lazySchema<InteractiveGroomLook>(mascaraProfileSchema);
const validateShadeSwapSchema = lazySchema<InteractiveGroomLook>(shadeSwapSchema);
const validatePaintMappingSchema = lazySchema<InteractiveGroomLook>(paintMappingSchema);
const validateCosmeticSurfaceSchema = lazySchema<InteractiveGroomLook>(cosmeticSurfaceSchema);
const validateBoundarySchema = lazySchema<InteractiveGroomLook>(boundarySchema);
const validateContinuousSchema = lazySchema<InteractiveGroomLook>(continuousSchema);
const validateCapacitySchema = lazySchema<InteractiveGroomLook>(capacitySchema);
const validateApplicationSchema = lazySchema<InteractiveGroomLook>(applicationSchema);
const validateInteractiveGroomSchema = lazySchema<InteractiveGroomLook>(interactiveGroomSchema);
const validateIndividualGroomSchema = lazySchema<IndividualGroomLook>(individualGroomSchema);
const validateGroomSchema = lazySchema<GroomLook>(groomSchema);
const validateSurfaceSchema = lazySchema<SurfaceLook>(surfaceSchema);
const validateBrowSchema = lazySchema<BrowLook>(browSchema);
const validateDensitySchema = lazySchema<DensityLook>(densitySchema);

export function parseLook(text: string): MakeupLook {
  if (text.length > 5_000_000) throw new Error('Le fichier dépasse la limite de 5 Mo du prototype.');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier ne contient pas un JSON valide.');
  }
  const version = typeof value === 'object' && value !== null && 'schemaVersion' in value ? value.schemaVersion : null;
  const validate =
    version === '0.24.0'
      ? validatePaintMappingSchema
      : version === '0.23.0'
        ? validateShadeSwapSchema
        : version === '0.22.0'
          ? validateMascaraProfileSchema
          : version === '0.21.0'
            ? validateBrowTailSchema
            : version === '0.20.0'
              ? validateOuterSkinV2Schema
              : version === '0.19.0'
                ? validateOuterSkinSchema
                : version === '0.18.0'
                  ? validateCosmeticSurfaceSchema
                  : version === '0.17.0'
                    ? validateBoundarySchema
                    : version === '0.16.0'
                      ? validateContinuousSchema
                      : version === '0.15.0'
                        ? validateCapacitySchema
                        : version === '0.14.0'
                          ? validateApplicationSchema
                          : version === '0.13.0'
                            ? validateInteractiveGroomSchema
                            : version === '0.12.0'
                              ? validateIndividualGroomSchema
                              : version === '0.11.0'
                                ? validateGroomSchema
                                : version === '0.10.0'
                                  ? validateSurfaceSchema
                                  : version === '0.9.0'
                                    ? validateBrowSchema
                                    : version === '0.8.0'
                                      ? validateContactSchema
                                      : version === '0.7.0'
                                        ? validateDensitySchema
                                        : version === '0.6.0'
                                          ? validateRegionsSchema
                                          : version === '0.5.0'
                                            ? validatePickupSchema
                                            : version === '0.4.0'
                                              ? validateFlowSchema
                                              : version === '0.3.0'
                                                ? validateFilmSchema
                                                : version === '0.2.0'
                                                  ? validateFiniteSchema
                                                  : validateSchema;
  if (!validate(value))
    throw new Error(`Format de look invalide : ${ajv.errorsText(validate.errors, { separator: ' ; ' })}`);
  const look = value as MakeupLook;
  if (hasFlow(look)) {
    let previous = -1;
    for (const event of look.simulation.flowEvents) {
      if (event.tick <= previous || event.tick > look.simulation.tick)
        throw new Error('Chronologie d’étalement invalide.');
      previous = event.tick;
    }
  }
  if ('atlasDensity' in look && look.atlasDensity && !hasRegionsV2(look))
    throw new Error('La densité adaptative exige le masque v2.');
  const atlas =
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0'
      ? {
          ...ATLAS_V5,
          regionMaskVersion:
            look.schemaVersion === '0.24.0' && look.atlas.regionMaskVersion === 'p1-regions-v9'
              ? 'p1-regions-v9'
              : 'p1-regions-v8',
        }
      : look.schemaVersion === '0.20.0'
        ? { ...ATLAS_V5, regionMaskVersion: 'p1-regions-v7' }
        : look.schemaVersion === '0.19.0'
          ? { ...ATLAS_V5, regionMaskVersion: 'p1-regions-v6' }
          : 'atlasDensity' in look && look.atlasDensity?.model === 'atlas-density-v4'
            ? ATLAS_V5
            : look.schemaVersion === '0.18.0' ||
                look.schemaVersion === '0.17.0' ||
                look.schemaVersion === '0.16.0' ||
                look.schemaVersion === '0.15.0' ||
                look.schemaVersion === '0.14.0' ||
                look.schemaVersion === '0.13.0' ||
                look.schemaVersion === '0.12.0' ||
                look.schemaVersion === '0.11.0'
              ? look.atlasDensity.model === 'atlas-density-v3'
                ? ATLAS_V4
                : ATLAS_V3
              : look.schemaVersion === '0.10.0'
                ? ATLAS_V4
                : look.schemaVersion === '0.9.0'
                  ? ATLAS_V3
                  : hasRegionsV2(look)
                    ? ATLAS_V2
                    : ATLAS;
  if (Object.entries(atlas).some(([key, v]) => look.atlas[key as keyof typeof ATLAS] !== v))
    throw new Error('Cet atlas ne correspond pas à la version canonique du studio.');
  if (look.checkpoints.length)
    throw new Error('Ce prototype rejoue les gestes ; les checkpoints binaires ne sont pas encore pris en charge.');
  for (const product of look.products) {
    validateSkinApplication(product);
    validateBrowProduct(product);
    validateSurfaceProduct(product);
  }
  if (
    (look.schemaVersion === '0.24.0' ||
      look.schemaVersion === '0.23.0' ||
      look.schemaVersion === '0.22.0' ||
      look.schemaVersion === '0.21.0' ||
      look.schemaVersion === '0.20.0' ||
      look.schemaVersion === '0.19.0' ||
      look.schemaVersion === '0.18.0' ||
      look.schemaVersion === '0.17.0' ||
      look.schemaVersion === '0.16.0' ||
      look.schemaVersion === '0.15.0' ||
      look.schemaVersion === '0.14.0' ||
      look.schemaVersion === '0.13.0' ||
      look.schemaVersion === '0.12.0' ||
      look.schemaVersion === '0.11.0') &&
    look.atlas.regionMaskVersion !== ATLAS_V4.regionMaskVersion &&
    look.atlas.regionMaskVersion !== ATLAS_V5.regionMaskVersion &&
    look.atlas.regionMaskVersion !== 'p1-regions-v6' &&
    look.atlas.regionMaskVersion !== 'p1-regions-v7' &&
    look.atlas.regionMaskVersion !== 'p1-regions-v8' &&
    look.atlas.regionMaskVersion !== 'p1-regions-v9' &&
    needsExtendedSurfaces(look.products)
  )
    throw new Error('Ces produits exigent les îlots du masque v4.');
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (
    !unique(look.products.map(p => p.id)) ||
    !unique(look.layers.map(l => l.id)) ||
    !unique(look.strokes.map(s => s.id))
  )
    throw new Error('Identifiants de produits, calques ou gestes dupliqués.');
  if (
    look.schemaVersion !== '0.1.0' &&
    (Object.keys(look.brushReserves).length !== look.products.length ||
      look.products.some(product => !Object.hasOwn(look.brushReserves, product.id)))
  )
    throw new Error('Réserves de pinceaux incompatibles avec les produits.');
  for (const layer of look.layers) {
    const product = look.products.find(p => p.id === layer.productId);
    if (!product || !allowsPaintRegion(product, layer.region))
      throw new Error('Un calque référence un produit ou une région incompatible.');
    if (!hasRegionsV2(look) && !V1_REGIONS.includes(layer.region))
      throw new Error('Les paupières et le teint exigent le format v0.6 et le masque p1-regions-v2.');
  }
  let sampleCount = 0,
    lastTick = 0,
    materialStarted = false,
    individualGroomStarted = false,
    interactiveGroomStarted = false;
  for (const savedStroke of look.strokes) {
    const stroke = savedStroke as BrushStroke;
    validateContinuousStroke(look, stroke);
    validateMascaraProfile(look, stroke);
    if (stroke.grooming) {
      if (interactiveGroomStarted && stroke.grooming.model !== 'fiber-groom-v3')
        throw new Error('Les gestes historiques doivent précéder les collisions entre poils.');
      if (stroke.grooming.model === 'fiber-groom-v3') {
        interactiveGroomStarted = true;
        individualGroomStarted = true;
      } else if (stroke.grooming.model === 'fiber-groom-v2') individualGroomStarted = true;
      else if (individualGroomStarted)
        throw new Error('Le coiffage historique doit précéder les gestes de poils individuels.');
      const layer = look.layers.find(layer => layer.id === stroke.layerId),
        product = look.products.find(product => product.id === layer?.productId);
      if (
        ![
          '0.11.0',
          '0.12.0',
          '0.13.0',
          '0.14.0',
          '0.15.0',
          '0.16.0',
          '0.17.0',
          '0.18.0',
          '0.19.0',
          '0.20.0',
          '0.21.0',
          '0.22.0',
          '0.23.0',
          '0.24.0',
        ].includes(look.schemaVersion) ||
        stroke.contact?.brush !== 'spoolie' ||
        stroke.mode !== 'deposit' ||
        !product ||
        !(product.browCosmetic?.kind === 'gel' || product.surfaceCosmetic?.kind === 'mascara')
      )
        throw new Error('Coiffage incompatible avec le geste ou le produit.');
    }
    if (stroke.contact && (!stroke.material || (stroke.mode === 'smudge' && !stroke.pickup)))
      throw new Error('Contact sans matière ou prélèvement versionné.');
    if (stroke.pickup && (!hasPickup(look) || stroke.mode !== 'smudge' || !stroke.material || stroke.transfer))
      throw new Error('Prélèvement incompatible avec le geste ou le format.');
    if (stroke.material) {
      if (!('simulation' in look) || (stroke.mode === 'deposit' && !stroke.transfer))
        throw new Error('Dépôt matière sans réserve ou horloge.');
      materialStarted = true;
      for (const sample of stroke.samples) {
        if (
          sample.simulationTick === undefined ||
          sample.simulationTick < lastTick ||
          sample.simulationTick > look.simulation.tick
        )
          throw new Error('Chronologie matière invalide.');
        lastTick = sample.simulationTick;
      }
    } else if (materialStarted || stroke.samples.some(sample => sample.simulationTick !== undefined))
      throw new Error('Les gestes historiques doivent précéder la simulation matière.');
    if ('transfer' in stroke && stroke.transfer && stroke.mode !== 'deposit')
      throw new Error('Une réserve de dépôt ne peut pas modifier une gomme ou une estompe.');
    if (!look.layers.some(l => l.id === stroke.layerId)) throw new Error('Un geste référence un calque absent.');
    if (stroke.radiusUV < 0.002 || stroke.radiusUV > 0.12)
      throw new Error('Rayon de pinceau incompatible avec le prototype.');
    let previousTime = -1;
    for (const sample of stroke.samples) {
      if (sample.tMs < previousTime) throw new Error('Les échantillons du geste doivent être ordonnés.');
      previousTime = sample.tMs;
    }
    sampleCount += stroke.samples.length;
  }
  if (sampleCount > 50_000 || look.layers.length > studyCapacity(look).layers || look.strokes.length > 2000)
    throw new Error('Ce look dépasse les capacités de rejeu du prototype.');
  if (
    (look.schemaVersion === '0.24.0' ||
      look.schemaVersion === '0.23.0' ||
      look.schemaVersion === '0.22.0' ||
      look.schemaVersion === '0.21.0' ||
      look.schemaVersion === '0.20.0' ||
      look.schemaVersion === '0.19.0' ||
      look.schemaVersion === '0.18.0' ||
      look.schemaVersion === '0.17.0' ||
      look.schemaVersion === '0.16.0' ||
      look.schemaVersion === '0.15.0') &&
    regionCells(
      look.layers.map(layer => layer.region),
      cellTable(look),
    ) > studyCapacity(look).cells
  )
    throw new Error('Ce look dépasse la capacité de cellules de l’étude.');
  if (hasPickup(look)) {
    if (!unique([...look.strokes.map(stroke => stroke.id), ...look.toolCleanEvents.map(event => event.id)]))
      throw new Error('Identifiants d’historique dupliqués.');
    let previousAnchor = -1,
      previousTick = 0;
    for (const event of look.toolCleanEvents) {
      const anchor =
        event.afterStrokeId === null ? -1 : look.strokes.findIndex(stroke => stroke.id === event.afterStrokeId);
      if (
        (event.afterStrokeId !== null && anchor < 0) ||
        anchor < previousAnchor ||
        !look.products.some(product => product.id === event.productId)
      )
        throw new Error('Nettoyage sans ancrage ou produit valide.');
      const before = look.strokes[anchor],
        after = look.strokes[anchor + 1];
      const from = before?.samples.at(-1)?.simulationTick ?? 0,
        until = after?.samples[0]?.simulationTick ?? look.simulation.tick;
      if (
        (after && !after.material) ||
        event.tick < Math.max(from, previousTick) ||
        event.tick > Math.min(until, look.simulation.tick)
      )
        throw new Error('Chronologie de nettoyage invalide.');
      previousAnchor = anchor;
      previousTick = event.tick;
    }
  }
  validateShadeSwaps(look);
  return structuredClone(look);
}

/** Only subsequent strokes acquire a contact. Existing strokes, mask and density stay untouched. */
export function contactLook(
  look: MakeupLook,
): ContactLook | BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook {
  const prepared = pickupLook(look);
  return prepared.schemaVersion === '0.24.0' ||
    prepared.schemaVersion === '0.23.0' ||
    prepared.schemaVersion === '0.22.0' ||
    prepared.schemaVersion === '0.21.0' ||
    prepared.schemaVersion === '0.20.0' ||
    prepared.schemaVersion === '0.19.0' ||
    prepared.schemaVersion === '0.18.0' ||
    prepared.schemaVersion === '0.17.0' ||
    prepared.schemaVersion === '0.16.0' ||
    prepared.schemaVersion === '0.15.0' ||
    prepared.schemaVersion === '0.14.0' ||
    prepared.schemaVersion === '0.13.0' ||
    prepared.schemaVersion === '0.12.0' ||
    prepared.schemaVersion === '0.11.0' ||
    prepared.schemaVersion === '0.10.0' ||
    prepared.schemaVersion === '0.9.0' ||
    prepared.schemaVersion === '0.8.0'
    ? prepared
    : { ...prepared, schemaVersion: '0.8.0' };
}

/** Nouveau marqueur seulement ; champs, îlots et anciens gestes restent inchangés. */
export function groomingLook(look: InteractiveGroomLook): InteractiveGroomLook;
export function groomingLook(look: IndividualGroomLook): IndividualGroomLook;
export function groomingLook(look: Exclude<MakeupLook, IndividualGroomLook | InteractiveGroomLook>): GroomLook;
export function groomingLook(look: MakeupLook): GroomLook | IndividualGroomLook | InteractiveGroomLook;
export function groomingLook(look: MakeupLook): GroomLook | IndividualGroomLook | InteractiveGroomLook {
  if (
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0' ||
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0' ||
    look.schemaVersion === '0.13.0' ||
    look.schemaVersion === '0.12.0' ||
    look.schemaVersion === '0.11.0'
  )
    return look;
  if (look.schemaVersion !== '0.9.0' && look.schemaVersion !== '0.10.0')
    throw new Error('Le coiffage exige une étude sourcils ou cils.');
  return { ...look, schemaVersion: '0.11.0' };
}

/** Active la mécanique individuelle sans changer les champs ni les anciens modèles de geste. */
export function individualGroomingLook(look: InteractiveGroomLook): InteractiveGroomLook;
export function individualGroomingLook(look: Exclude<MakeupLook, InteractiveGroomLook>): IndividualGroomLook;
export function individualGroomingLook(look: MakeupLook): IndividualGroomLook | InteractiveGroomLook;
export function individualGroomingLook(look: MakeupLook): IndividualGroomLook | InteractiveGroomLook {
  if (
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0' ||
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0' ||
    look.schemaVersion === '0.13.0'
  )
    return look;
  return { ...groomingLook(look), schemaVersion: '0.12.0' };
}

/** Active collisions et paquets uniquement pour les nouveaux gestes. */
export function interactiveGroomingLook(look: MakeupLook): InteractiveGroomLook {
  return look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0' ||
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0'
    ? look
    : { ...groomingLook(look), schemaVersion: '0.13.0' };
}
