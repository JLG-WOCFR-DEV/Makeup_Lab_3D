import type { CosmeticProduct, MakeupLook, BrushStroke, MakeupLayer, FlowEvent, ToolCleanEvent } from '../../domain/src';
import { strokeStamps, type Stamp } from './stamps';

export const FILM_HZ = 30;
export interface MaterialTotals { pigment: number; binder: number; vehicle: number; released: number }
export const emptyMaterialTotals = (): MaterialTotals => ({ pigment: 0, binder: 0, vehicle: 0, released: 0 });
/** Frozen surface-film-v1 fractions and rates, normalized prototype quantities. */
export function filmProfile(product: CosmeticProduct) {
  const powder = product.family === 'powder', gloss = product.family === 'gloss';
  const pigment = gloss ? 0 : product.parameters.pigmentStrength * (powder ? 1 : .45);
  const vehicle = powder ? 0 : Math.min(1 - pigment, product.parameters.wetness * .65);
  return { pigment, binder: 1 - pigment - vehicle, vehicle, dryingRate: powder ? 0 : gloss ? .012 : .035,
    absorption: powder ? 2.875 : 5.4, dryRoughness: powder ? 0 : gloss ? .24 : .18,
    smudgeMobility: (powder ? 1 : 1 - .8 * product.parameters.viscosity) * (.5 + .5 * product.parameters.spread) };
}
export function wetFraction(vehicle: number, total: number, initialFraction: number) {
  return initialFraction > 0 && total > 0 ? Math.min(1, Math.max(0, vehicle / (total * initialFraction))) : 0;
}
export interface ReplayTarget {
  advanceToTick(tick: number): void;
  applyBatch(stroke: BrushStroke, product: CosmeticProduct, layer: MakeupLayer, stamps: Stamp[], from: number, end: number): void;
  cleanTool?(productId: string): void;
}
/** Cleans consumed by the timeline once `boundary` strokes are replayed, in the replay order. */
export function boundaryCleanCount(look: MakeupLook, boundary: number) {
  const cleans = look.schemaVersion === '0.5.0' ? look.toolCleanEvents : []; let count = 0;
  for (const id of [null, ...look.strokes.slice(0, boundary).map(stroke => stroke.id)]) while (cleans[count]?.afterStrokeId === id) count++;
  return count;
}
/**
 * Quantized arrival times, not wall-clock time, define the saved state.
 * Boundary k follows stroke k and the cleans anchored after it; replay can resume there.
 */
type FilmBatch = { boundary: number } | { clean: ToolCleanEvent }
  | { stroke: BrushStroke; product: CosmeticProduct; layer: MakeupLayer; stamps: Stamp[]; from: number; end: number; tick: number | undefined };
function* filmBatches(look: MakeupLook, from = 0): Generator<FilmBatch> {
  const cleans = look.schemaVersion === '0.5.0' ? look.toolCleanEvents : []; let nextClean = boundaryCleanCount(look, from);
  function* after(id: string | null): Generator<FilmBatch> {
    while (cleans[nextClean]?.afterStrokeId === id) yield { clean: cleans[nextClean++]! };
  }
  if (from === 0) { yield* after(null); yield { boundary: 0 }; }
  for (let index = from; index < look.strokes.length; index++) {
    const stroke = look.strokes[index] as BrushStroke;
    const layer = look.layers.find(layer => layer.id === stroke.layerId)!;
    const product = look.products.find(product => product.id === layer.productId)!;
    const stamps = strokeStamps(stroke.samples, stroke.radiusUV);
    if (!stroke.material) yield { stroke, product, layer, stamps, from: 0, end: stamps.length, tick: undefined };
    else for (let from = 0; from < stamps.length;) {
        const tick = stamps[from]!.simulationTick!; let end = from + 1;
        while (end < stamps.length && stamps[end]!.simulationTick === tick) end++;
        yield { stroke, product, layer, stamps, from, end, tick }; from = end;
      }
    yield* after(stroke.id);
    yield { boundary: index + 1 };
  }
}
export function replayFilmTimeline(look: MakeupLook, target: ReplayTarget) {
  for (const batch of filmBatches(look)) {
    if ('boundary' in batch) continue;
    if ('clean' in batch) { target.advanceToTick(batch.clean.tick); if (!target.cleanTool) throw new Error('Moteur de nettoyage absent.'); target.cleanTool(batch.clean.productId); continue; }
    if (batch.tick !== undefined) target.advanceToTick(batch.tick);
    target.applyBatch(batch.stroke, batch.product, batch.layer, batch.stamps, batch.from, batch.end);
  }
  if ('simulation' in look) target.advanceToTick(look.simulation.tick);
}

/** Same fixed steps, yielding between bounded chunks; used by browser import/undo. */
export async function advanceTimelineAsync(target: ReplayTarget & { tick: number }, to: number, events: FlowEvent[], yieldWork: () => Promise<void>) {
  while (target.tick < to) {
    const active = events.filter(event => event.tick <= target.tick).at(-1)?.enabled ?? false;
    const boundary = events.find(event => event.tick > target.tick)?.tick ?? to;
    target.advanceToTick(Math.min(to, boundary, active ? target.tick + 30 : to));
    if (target.tick < to) await yieldWork();
  }
}
export interface ReplayResume {
  /** Boundary already present in the target, restored from an exact replay checkpoint. */
  from?: number;
  /** Called at each later boundary, before the next stroke; the target tick is the boundary tick. */
  onBoundary?: (boundary: number) => void | Promise<void>;
}
export async function replayFilmTimelineAsync(look: MakeupLook, target: ReplayTarget & { tick: number }, yieldWork: () => Promise<void>, resume: ReplayResume = {}) {
  const events = look.schemaVersion === '0.4.0' || look.schemaVersion === '0.5.0' ? look.simulation.flowEvents : [];
  let lastYield = performance.now(), stampsSinceYield = 0;
  for (const batch of filmBatches(look, resume.from)) {
    if ('boundary' in batch) { await resume.onBoundary?.(batch.boundary); continue; }
    if ('clean' in batch) {
      await advanceTimelineAsync(target, batch.clean.tick, events, yieldWork);
      if (!target.cleanTool) throw new Error('Moteur de nettoyage absent.'); target.cleanTool(batch.clean.productId);
    } else {
      if (batch.tick !== undefined) await advanceTimelineAsync(target, batch.tick, events, yieldWork);
      for (let from = batch.from; from < batch.end; from++) {
        target.applyBatch(batch.stroke, batch.product, batch.layer, batch.stamps, from, from + 1);
        if (++stampsSinceYield >= 32 || performance.now() - lastYield > 8) {
          await yieldWork(); lastYield = performance.now(); stampsSinceYield = 0;
        }
      }
    }
    if (performance.now() - lastYield > 8) { await yieldWork(); lastYield = performance.now(); }
  }
  if ('simulation' in look) await advanceTimelineAsync(target, look.simulation.tick, events, yieldWork);
}

export function sumMaterial(data: Float32Array, size: number): MaterialTotals {
  const result = emptyMaterialTotals();
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 4; c++) if (!Number.isFinite(data[i + c]) || data[i + c]! < -1e-8) throw new Error('Champ matière invalide.');
    // Fourth channel = vehicle + released material. It stays fixed during drying,
    // avoiding a cumulative floating-point ledger at every tick.
    result.pigment += data[i]!; result.binder += data[i + 1]!; result.vehicle += data[i + 2]!; result.released += data[i + 3]! - data[i + 2]!;
  }
  for (const key of Object.keys(result) as (keyof MaterialTotals)[]) result[key] /= size * size;
  result.released = Math.max(0, result.released);
  return result;
}
