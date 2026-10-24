import type { BrushSample as ArchivedSample, BrushStroke as ArchivedStroke, MakeupLook as ArchivedLook } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';

/** Tick when this input sample arrived; generated stamps use the destination sample's tick. */
export type BrushSample = ArchivedSample & { simulationTick?: number };
export type BrushStroke = Omit<ArchivedStroke, 'samples'> & { samples: BrushSample[];
  transfer?: { model: 'finite-brush-v1'; flow: number }; material?: { model: 'surface-film-v1' };
  pickup?: { model: 'brush-pickup-v1' } };
export type LegacyLook = ArchivedLook;
export interface FiniteBrushLook extends Omit<ArchivedLook, 'schemaVersion' | 'strokes'> {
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
export type MakeupLook = LegacyLook | FiniteBrushLook | FilmLook | FlowLook | PickupLook;
