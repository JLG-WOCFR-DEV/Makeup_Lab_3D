import type { SkinFootprint } from './skin-width';
import type { BrushContact } from './brush-contact';
import type { CanonicalUV } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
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
  /** makeup-fx-v1 (MakeupLook v0.25) : finis optiques créatifs facultatifs, refusés par les formats antérieurs. */
  fx?: ProductFx;
};
/**
 * makeup-fx-v1 : paramètres optiques d'un produit créatif. Ils ne pilotent aucun solveur (champs, transfert, contact) :
 * seul le rendu les lit, par une surimpression enfant de la peau.
 */
export interface ProductFx {
  model: 'makeup-fx-v1';
  /** Duochrome / multichrome : teinte réfléchie tournée de `shiftHue` degrés, pondérée par pow(1 − N·V, fresnelPower). */
  duochrome?: { shiftHue: number; shiftStrength: number; fresnelPower: number };
  /** glitter-brdf-v2 : paillettes micro-facettes stochastiques ; `density` = part des cellules, `sizeMm` = taille d'une paillette. */
  glitter?: { model: 'glitter-brdf-v2'; density: number; sizeMm: number };
  /** Pigment réactif UV : émission (sRGB) visible seulement sous l'ambiance Club UV. */
  fluorescence?: { emission: [number, number, number]; strength: number };
}
/** face-gems-v1 : strass, perles et bijoux de peau posés sur le visage (MakeupLook v0.25). */
export type FaceGemKind = 'crystal' | 'pearl' | 'star' | 'heart';
export type FaceGemSize = 'S' | 'M' | 'L';
export interface FaceGem {
  model: 'face-gems-v1';
  id: string;
  kind: FaceGemKind;
  size: FaceGemSize;
  /** Coordonnées de peinture de l'étude (UV1 canonique, ou UV corrigé d'une étude `paintMapping`), comme les gestes. */
  uv: CanonicalUV;
  /** Rotation autour de la normale de la peau, en radians. */
  twist: number;
  /** Groupe d'annulation : une pose et sa gemme miroir partagent le même numéro. */
  group: number;
  /** Ancrage dans l'historique, comme les remplacements de teinte. */
  afterStrokeId: string | null;
  cleanCount: number;
  /** Nombre de remplacements de teinte déjà présents : ordonne une pose et un remplacement de même ancrage. */
  swapCount: number;
}
export type MakeupLayer = Omit<ArchivedLayer, 'region'> & { region: FaceRegion };

/** Tick when this input sample arrived; generated stamps use the destination sample's tick. */
export type BrushSample = ArchivedSample & {
  simulationTick?: number;
  /** brush-contact-v4 : ovale de l'atlas qui donne un rond sur la peau (skin-width.ts). */
  footprint?: SkinFootprint;
};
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
    })
  /**
   * makeup-fx-v1 + face-gems-v1 : v0.24 dont le marqueur `paintMapping` devient facultatif (présent seulement si
   * l'étude venait d'une v0.24), avec les strass `faceGems` (éventuellement vides), les produits à finis FX et les
   * pochoirs de `brush-contact-v3`. Les gestes, champs, masques et solveurs restent ceux de v0.24.
   */
  | (Omit<IndividualGroomLook, 'schemaVersion'> & {
      schemaVersion: '0.25.0';
      shadeSwaps: ShadeSwapEvent[];
      paintMapping?: { model: 'skin-uv1-repair-v1' };
      faceGems: FaceGem[];
    })
  /** brush-contact-v4 : v0.25 (strass, finis FX, pochoirs) née d'une étude vide, dont les gestes gardent leur largeur en mm sur la peau (skin-width.ts). */
  | (Omit<IndividualGroomLook, 'schemaVersion'> & {
      schemaVersion: '0.26.0';
      shadeSwaps: ShadeSwapEvent[];
      paintMapping: { model: 'skin-uv1-repair-v1' };
      faceGems: FaceGem[];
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
