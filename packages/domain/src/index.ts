export { PAINT_MAPPING, hasPaintMapping, paintMappingLook, type PaintMappingModel } from './paint-mapping';
export {
  SKIN_WIDTH,
  footprintArea,
  footprintReach,
  hasSkinWidth,
  mirrorFootprint,
  skinWidthLook,
  type SkinFootprint,
} from './skin-width';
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
export {
  FACE_GEMS,
  MAKEUP_FX,
  addFaceGems,
  canUseMakeupFx,
  faceGem,
  faceGemsUpTo,
  hasMakeupFx,
  lastActionIsFaceGem,
  lookFxProfile,
  makeupFxLook,
  popFaceGemGroup,
  productHasFx,
  type FxLook,
  type FaceGemGroup,
} from './makeup-fx';
export {
  BRUSH_STENCIL,
  isStencilShape,
  stencilMask,
  stencilWeight,
  type BrushStencil,
  type StencilShape,
} from './brush-stencil';
export { MASCARA_PROFILE, hasMascaraProfile, mascaraProfileLook, mascaraProfileWeight } from './mascara-profile';
export { boundaryFinishLook, cosmeticSurfaceLook, hasCosmeticSurface, hasBoundaryFinish } from './continuous-skin';
export { continuousSkinLook, compatibleSurfaceLayers, compatibleSurfaceRegions } from './continuous-skin';
import { validateSkinApplication } from './skin-application';
export { skinApplicationProduct, sourceProductId, SKIN_APPLICATION_REGIONS } from './skin-application';
import { needsExtendedSurfaces, validateSurfaceProduct } from './surface-cosmetics';
import { validateBrowProduct } from './brow-cosmetics';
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
  ProductFx,
  FaceGem,
  FaceGemKind,
  FaceGemSize,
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
export const PRODUCTS: CosmeticProduct[] = /* @__PURE__ */ defaultKit();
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
    prepared.schemaVersion === '0.26.0' ||
    prepared.schemaVersion === '0.25.0' ||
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

/** Only subsequent strokes acquire a contact. Existing strokes, mask and density stay untouched. */
export function contactLook(
  look: MakeupLook,
): ContactLook | BrowLook | SurfaceLook | GroomLook | IndividualGroomLook | InteractiveGroomLook {
  const prepared = pickupLook(look);
  return prepared.schemaVersion === '0.26.0' ||
    prepared.schemaVersion === '0.25.0' ||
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
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0' ||
    look.schemaVersion === '0.13.0'
  )
    return look;
  return { ...groomingLook(look), schemaVersion: '0.12.0' };
}

/** Active collisions et paquets uniquement pour les nouveaux gestes. */
export function interactiveGroomingLook(look: MakeupLook): InteractiveGroomLook {
  return look.schemaVersion === '0.26.0' ||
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
    look.schemaVersion === '0.15.0' ||
    look.schemaVersion === '0.14.0'
    ? look
    : { ...groomingLook(look), schemaVersion: '0.13.0' };
}
