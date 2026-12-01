import type { BrushContact } from './brush-contact';
import type {
  BrushSample as ArchivedSample,
  BrushStroke as ArchivedStroke,
  MakeupLook as ArchivedLook,
  FaceRegion as ArchivedRegion,
  CosmeticProduct as ArchivedProduct,
  MakeupLayer as ArchivedLayer,
} from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';

/**
 * Archived regions plus `faceSkin` (mask p1-regions-v2): the rest of the face oval, for complexion
 * products. Older looks only use the archived regions; their schemas still refuse any other.
 */
export type FaceRegion =
  | ArchivedRegion
  | 'faceSkin'
  | 'rightEyebrow'
  | 'leftEyebrow'
  | 'neck'
  | 'rightEyelashes'
  | 'leftEyelashes'
  | 'outerSkin';
export interface BrowCosmetic {
  model: 'brow-cosmetics-v1';
  kind: 'pencil' | 'gel';
}
export type CosmeticProduct = Omit<ArchivedProduct, 'allowedRegions'> & {
  allowedRegions: FaceRegion[];
  browCosmetic?: BrowCosmetic;
  application?: { model: 'skin-application-v1'; sourceProductId: string; zone: 'skin' | 'lips' | 'mascara' };
  surfaceCosmetic?: { model: 'fiber-coating-v1'; kind: 'fuzz' | 'mascara' };
};
export type MakeupLayer = Omit<ArchivedLayer, 'region'> & { region: FaceRegion };

/** Tick when this input sample arrived; generated stamps use the destination sample's tick. */
export type BrushSample = ArchivedSample & { simulationTick?: number };
export type BrushStroke = Omit<ArchivedStroke, 'samples'> & {
  samples: BrushSample[];
  transfer?: { model: 'finite-brush-v1' | 'finite-brush-v2'; flow: number; profile?: 'mascara-root-tip-v1' };
  material?: { model: 'surface-film-v1' };
  grooming?: { model: 'fiber-groom-v1' | 'fiber-groom-v2' | 'fiber-groom-v3' };
  pickup?: { model: 'brush-pickup-v1' | 'brush-pickup-v2' };
  contact?: BrushContact;
  surface?: {
    model: 'continuous-skin-v1';
    layerIds: string[];
    continuation?: true;
    boundary?: 'skin-boundary-v1';
    response?: 'cosmetic-surface-v1';
  };
};
export type LegacyLook = Omit<ArchivedLook, 'products' | 'layers'> & {
  products: CosmeticProduct[];
  layers: MakeupLayer[];
};
export interface FiniteBrushLook extends Omit<LegacyLook, 'schemaVersion' | 'strokes'> {
  schemaVersion: '0.2.0';
  strokes: BrushStroke[];
  /** Tool reserves, as fractions of each product's normalized capacity. No face data. */
  brushReserves: Record<string, number>;
}
export interface FilmLook extends Omit<FiniteBrushLook, 'schemaVersion'> {
  schemaVersion: '0.3.0';
  simulation: { model: 'surface-film-v1'; tick: number };
}
export interface FlowEvent {
  tick: number;
  enabled: boolean;
}
export interface FlowLook extends Omit<FilmLook, 'schemaVersion' | 'simulation'> {
  schemaVersion: '0.4.0';
  simulation: { model: 'surface-flow-v1'; tick: number; flowEvents: FlowEvent[] };
}
/**
 * shade-swap-v1 (MakeupLook v0.23) : remplacement rétroactif de la teinte d'un produit déjà posé. `from` est la
 * définition remplacée, `to` celle posée ; l'événement se place après le geste `afterStrokeId`, une fois `cleanCount`
 * nettoyages enregistrés. Il ne touche aucun solveur : le journal se rejoue avec les définitions courantes.
 */
export interface ShadeSwapEvent {
  model: 'shade-swap-v1';
  id: string;
  afterStrokeId: string | null;
  cleanCount: number;
  from: CosmeticProduct;
  to: CosmeticProduct;
}
export interface ToolCleanEvent {
  id: string;
  productId: string;
  afterStrokeId: string | null;
  tick: number;
}
export interface PickupLook extends Omit<FlowLook, 'schemaVersion'> {
  schemaVersion: '0.5.0';
  toolCleanEvents: ToolCleanEvent[];
}
/** v0.6: same solvers and events as v0.5, on the p1-regions-v2 mask (eyelids and face skin). */
export interface RegionsLook extends Omit<PickupLook, 'schemaVersion'> {
  schemaVersion: '0.6.0';
}
/** v0.7: v0.6 with an adaptive atlas, each region at its own resolution (atlas-density-v1). */
export interface DensityLook extends Omit<RegionsLook, 'schemaVersion'> {
  schemaVersion: '0.7.0';
  atlasDensity: { model: 'atlas-density-v1' };
}
/** v0.8 adds opt-in contacts, preserving the mask and density of the opened study. */
export interface ContactLook extends Omit<PickupLook, 'schemaVersion'> {
  schemaVersion: '0.8.0';
  atlasDensity?: { model: 'atlas-density-v1' };
}
/** v0.9 : cosmétiques sourcils, masque v3 et atlas-density-v2, indépendants de l’avatar. */
export interface BrowLook extends Omit<ContactLook, 'schemaVersion' | 'atlasDensity'> {
  schemaVersion: '0.9.0';
  atlasDensity: { model: 'atlas-density-v2' };
}
/** Cou, duvet et cils ; les îlots du masque v4 n’altèrent aucun ancien look. */
export interface SurfaceLook extends Omit<BrowLook, 'schemaVersion' | 'atlasDensity'> {
  schemaVersion: '0.10.0';
  atlasDensity: { model: 'atlas-density-v3' };
}
/** Le coiffage conserve le masque et la densité de l’étude ouverte. */
export interface GroomLook extends Omit<SurfaceLook, 'schemaVersion' | 'atlasDensity'> {
  schemaVersion: '0.11.0';
  atlasDensity: { model: 'atlas-density-v2' | 'atlas-density-v3' | 'atlas-density-v4' };
}
export interface IndividualGroomLook extends Omit<GroomLook, 'schemaVersion'> {
  schemaVersion: '0.12.0';
}
// Distribuer l'intersection pour que TypeScript discrimine chaque version dans contactLook().
export type InteractiveGroomLook =
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.13.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.14.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.15.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.16.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.17.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.18.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.19.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.20.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.21.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.22.0' })
  | (Omit<IndividualGroomLook, 'schemaVersion'> & { schemaVersion: '0.23.0'; shadeSwaps: ShadeSwapEvent[] })
  /** skin-uv1-repair-v1 : v0.23 (remplacements de teinte, éventuellement vides) dont les gestes utilisent l'UV de peinture MetaHuman corrigé (paint-mapping.ts). */
  | (Omit<IndividualGroomLook, 'schemaVersion'> & {
      schemaVersion: '0.24.0';
      shadeSwaps: ShadeSwapEvent[];
      paintMapping: { model: 'skin-uv1-repair-v1' };
    });
export type MakeupLook =
  | LegacyLook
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
