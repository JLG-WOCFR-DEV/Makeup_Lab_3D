import type { BrushSample as ArchivedSample, BrushStroke as ArchivedStroke, MakeupLook as ArchivedLook,
  FaceRegion as ArchivedRegion, CosmeticProduct as ArchivedProduct, MakeupLayer as ArchivedLayer } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';

/**
 * Archived regions plus `faceSkin` (mask p1-regions-v2): the rest of the face oval, for complexion
 * products. Older looks only use the archived regions; their schemas still refuse any other.
 */
export type FaceRegion = ArchivedRegion | 'faceSkin';
export type CosmeticProduct = Omit<ArchivedProduct, 'allowedRegions'> & { allowedRegions: FaceRegion[] };
export type MakeupLayer = Omit<ArchivedLayer, 'region'> & { region: FaceRegion };

/** Tick when this input sample arrived; generated stamps use the destination sample's tick. */
export type BrushSample = ArchivedSample & { simulationTick?: number };
export type BrushStroke = Omit<ArchivedStroke, 'samples'> & { samples: BrushSample[];
  transfer?: { model: 'finite-brush-v1'; flow: number }; material?: { model: 'surface-film-v1' };
  pickup?: { model: 'brush-pickup-v1' } };
export type LegacyLook = Omit<ArchivedLook, 'products' | 'layers'> & { products: CosmeticProduct[]; layers: MakeupLayer[] };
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
export interface FlowEvent { tick: number; enabled: boolean }
export interface FlowLook extends Omit<FilmLook, 'schemaVersion' | 'simulation'> {
  schemaVersion: '0.4.0';
  simulation: { model: 'surface-flow-v1'; tick: number; flowEvents: FlowEvent[] };
}
export interface ToolCleanEvent { id: string; productId: string; afterStrokeId: string | null; tick: number }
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
export type MakeupLook = LegacyLook | FiniteBrushLook | FilmLook | FlowLook | PickupLook | RegionsLook | DensityLook;
