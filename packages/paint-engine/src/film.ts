import type {
  CosmeticProduct,
  MakeupLook,
  BrushStroke,
  MakeupLayer,
  FlowEvent,
  ToolCleanEvent,
} from '../../domain/src';
import { hasPickup, hasFlow } from '../../domain/src';
import { strokeStamps, type Stamp } from './stamps';
import { tileResolution, type PaintLayout } from './layout';

export const FILM_HZ = 30;
export interface MaterialTotals {
  pigment: number;
  binder: number;
  vehicle: number;
  released: number;
}
export const emptyMaterialTotals = (): MaterialTotals => ({ pigment: 0, binder: 0, vehicle: 0, released: 0 });
/** Frozen surface-film-v1 fractions and rates, normalized prototype quantities. */
export function filmProfile(product: CosmeticProduct) {
  const powder = product.family === 'powder',
    gloss = product.family === 'gloss';
  const pigment = gloss ? 0 : product.parameters.pigmentStrength * (powder ? 1 : 0.45);
  const vehicle = powder ? 0 : Math.min(1 - pigment, product.parameters.wetness * 0.65);
  return {
    pigment,
    binder: 1 - pigment - vehicle,
    vehicle,
    dryingRate: powder ? 0 : gloss ? 0.012 : 0.035,
    absorption: powder ? 2.875 : 5.4,
    dryRoughness: powder ? 0 : gloss ? 0.24 : 0.18,
    smudgeMobility: (powder ? 1 : 1 - 0.8 * product.parameters.viscosity) * (0.5 + 0.5 * product.parameters.spread),
  };
}
export function wetFraction(vehicle: number, total: number, initialFraction: number) {
  return initialFraction > 0 && total > 0 ? Math.min(1, Math.max(0, vehicle / (total * initialFraction))) : 0;
}
export interface ReplayTarget {
  advanceToTick(tick: number): void;
  applyBatch(
    stroke: BrushStroke,
    product: CosmeticProduct,
    layer: MakeupLayer,
    stamps: Stamp[],
    from: number,
    end: number,
  ): void;
  cleanTool?(productId: string): void;
}
/** Cleans consumed by the timeline once `boundary` strokes are replayed, in the replay order. */
export function boundaryCleanCount(look: MakeupLook, boundary: number) {
  const cleans = hasPickup(look) ? look.toolCleanEvents : [];
  let count = 0;
  for (const id of [null, ...look.strokes.slice(0, boundary).map(stroke => stroke.id)])
    while (cleans[count]?.afterStrokeId === id) count++;
  return count;
}
/**
 * Quantized arrival times, not wall-clock time, define the saved state.
 * Boundary k follows stroke k and the cleans anchored after it; replay can resume there.
 */
type FilmBatch =
  | { boundary: number }
  | { clean: ToolCleanEvent }
  | {
      stroke: BrushStroke;
      product: CosmeticProduct;
      layer: MakeupLayer;
      stamps: Stamp[];
      from: number;
      end: number;
      tick: number | undefined;
    };
function* filmBatches(look: MakeupLook, from = 0): Generator<FilmBatch> {
  const cleans = hasPickup(look) ? look.toolCleanEvents : [];
  let nextClean = boundaryCleanCount(look, from);
  function* after(id: string | null): Generator<FilmBatch> {
    while (cleans[nextClean]?.afterStrokeId === id) yield { clean: cleans[nextClean++]! };
  }
  if (from === 0) {
    yield* after(null);
    yield { boundary: 0 };
  }
  for (let index = from; index < look.strokes.length; index++) {
    const stroke = look.strokes[index] as BrushStroke;
    const layer = look.layers.find(layer => layer.id === stroke.layerId)!;
    const product = look.products.find(product => product.id === layer.productId)!;
    const stamps = strokeStamps(stroke.samples, stroke.radiusUV, stroke.contact);
    if (!stroke.material) yield { stroke, product, layer, stamps, from: 0, end: stamps.length, tick: undefined };
    else
      for (let from = 0; from < stamps.length;) {
        const tick = stamps[from]!.simulationTick!;
        let end = from + 1;
        while (end < stamps.length && stamps[end]!.simulationTick === tick) end++;
        yield { stroke, product, layer, stamps, from, end, tick };
        from = end;
      }
    yield* after(stroke.id);
    yield { boundary: index + 1 };
  }
}
export function replayFilmTimeline(look: MakeupLook, target: ReplayTarget) {
  for (const batch of filmBatches(look)) {
    if ('boundary' in batch) continue;
    if ('clean' in batch) {
      target.advanceToTick(batch.clean.tick);
      if (!target.cleanTool) throw new Error('Moteur de nettoyage absent.');
      target.cleanTool(batch.clean.productId);
      continue;
    }
    if (batch.tick !== undefined) target.advanceToTick(batch.tick);
    target.applyBatch(batch.stroke, batch.product, batch.layer, batch.stamps, batch.from, batch.end);
  }
  if ('simulation' in look) target.advanceToTick(look.simulation.tick);
}

/** Same fixed steps, yielding between bounded chunks; used by browser import/undo. */
export async function advanceTimelineAsync(
  target: ReplayTarget & { tick: number },
  to: number,
  events: FlowEvent[],
  yieldWork: () => Promise<void>,
) {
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
export async function replayFilmTimelineAsync(
  look: MakeupLook,
  target: ReplayTarget & { tick: number },
  yieldWork: () => Promise<void>,
  resume: ReplayResume = {},
) {
  const events = hasFlow(look) ? look.simulation.flowEvents : [];
  let lastYield = performance.now(),
    stampsSinceYield = 0;
  for (const batch of filmBatches(look, resume.from)) {
    if ('boundary' in batch) {
      await resume.onBoundary?.(batch.boundary);
      continue;
    }
    if ('clean' in batch) {
      await advanceTimelineAsync(target, batch.clean.tick, events, yieldWork);
      if (!target.cleanTool) throw new Error('Moteur de nettoyage absent.');
      target.cleanTool(batch.clean.productId);
    } else {
      if (batch.tick !== undefined) await advanceTimelineAsync(target, batch.tick, events, yieldWork);
      for (let from = batch.from; from < batch.end; from++) {
        target.applyBatch(batch.stroke, batch.product, batch.layer, batch.stamps, from, from + 1);
        if (++stampsSinceYield >= 32 || performance.now() - lastYield > 8) {
          await yieldWork();
          lastYield = performance.now();
          stampsSinceYield = 0;
        }
      }
    }
    if (performance.now() - lastYield > 8) {
      await yieldWork();
      lastYield = performance.now();
    }
  }
  if ('simulation' in look) await advanceTimelineAsync(target, look.simulation.tick, events, yieldWork);
}

export function sumMaterial(data: Float32Array, size: number): MaterialTotals {
  const result = emptyMaterialTotals();
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 4; c++)
      if (!Number.isFinite(data[i + c]) || data[i + c]! < -1e-8) throw new Error('Champ matière invalide.');
    // Fourth channel = vehicle + released material. It stays fixed during drying,
    // avoiding a cumulative floating-point ledger at every tick.
    result.pigment += data[i]!;
    result.binder += data[i + 1]!;
    result.vehicle += data[i + 2]!;
    result.released += data[i + 3]! - data[i + 2]!;
  }
  for (const key of Object.keys(result) as (keyof MaterialTotals)[]) result[key] /= size * size;
  result.released = Math.max(0, result.released);
  return result;
}
/** True when every tile lives at the atlas resolution: the historical whole-buffer arithmetic applies. */
export const uniformLayout = (layout: PaintLayout) => layout.tiles.every(tile => tile.resolution === undefined);
/**
 * Normalized UV integrals of a GPU material buffer (atlas-density-v1): cells are grouped by tile resolution and
 * each group is divided by its cell count, as `PaintAtlas.materialTotals()`. A uniform layout keeps `sumMaterial`.
 */
export function sumMaterialTiles(data: Float32Array, layout: PaintLayout): MaterialTotals {
  if (uniformLayout(layout)) return sumMaterial(data, layout.size);
  const groups = new Map<number, MaterialTotals>();
  for (const tile of layout.tiles) {
    const resolution = tileResolution(tile, layout.size),
      group = groups.get(resolution) ?? emptyMaterialTotals();
    groups.set(resolution, group);
    for (let i = tile.offset * 4, end = (tile.offset + tile.width * tile.height) * 4; i < end; i += 4) {
      for (let c = 0; c < 4; c++)
        if (!Number.isFinite(data[i + c]) || data[i + c]! < -1e-8) throw new Error('Champ matière invalide.');
      group.pigment += data[i]!;
      group.binder += data[i + 1]!;
      group.vehicle += data[i + 2]!;
      group.released += data[i + 3]! - data[i + 2]!;
    }
  }
  const result = emptyMaterialTotals();
  for (const [resolution, group] of groups)
    for (const key of Object.keys(result) as (keyof MaterialTotals)[])
      result[key] += group[key] / (resolution * resolution);
  result.released = Math.max(0, result.released);
  return result;
}
/** Normalized UV integral of a GPU scalar buffer, grouped by tile resolution like `sumMaterialTiles`. */
export function sumScalarTiles(data: Float32Array, layout: PaintLayout): number {
  const valid = (value: number | undefined) => {
    if (!Number.isFinite(value) || value! < -1e-8) throw new Error('État de peinture GPU invalide.');
    return value!;
  };
  if (uniformLayout(layout)) {
    let total = 0;
    for (let i = 0; i < data.length; i++) total += valid(data[i]);
    return total / (layout.size * layout.size);
  }
  const groups = new Map<number, number>();
  for (const tile of layout.tiles) {
    const resolution = tileResolution(tile, layout.size);
    let sum = groups.get(resolution) ?? 0;
    for (let i = tile.offset, end = tile.offset + tile.width * tile.height; i < end; i++) sum += valid(data[i]);
    groups.set(resolution, sum);
  }
  let total = 0;
  for (const [resolution, sum] of groups) total += sum / (resolution * resolution);
  return total;
}

/**
 * Mêmes intégrales que `sumMaterialTiles` et `sumScalarTiles`, par tranches de cellules consécutives depuis 0 : les ajouts
 * se font dans le même ordre, donc les totaux sont identiques au bit près. Réservé aux dispositions denses dont les
 * tuiles se suivent (`tileSumsApply`).
 */
export class TileSums {
  private next = 0;
  private scalars = new Map<number, number>();
  private materials = new Map<number, MaterialTotals>();
  constructor(private layout: PaintLayout) {}
  add(from: number, scalar: Float32Array, material: Float32Array) {
    if (from !== this.next || material.length !== scalar.length * 4) throw new Error('Tranche de champs inattendue.');
    const to = from + scalar.length;
    this.next = to;
    for (const tile of this.layout.tiles) {
      const start = Math.max(from, tile.offset),
        end = Math.min(to, tile.offset + tile.width * tile.height);
      if (start >= end) continue;
      const resolution = tileResolution(tile, this.layout.size);
      const group = this.materials.get(resolution) ?? emptyMaterialTotals();
      this.materials.set(resolution, group);
      let sum = this.scalars.get(resolution) ?? 0;
      for (let cell = start - from; cell < end - from; cell++) {
        const value = scalar[cell]!,
          i = cell * 4;
        if (!Number.isFinite(value) || value < -1e-8) throw new Error('État de peinture GPU invalide.');
        sum += value;
        for (let c = 0; c < 4; c++)
          if (!Number.isFinite(material[i + c]) || material[i + c]! < -1e-8) throw new Error('Champ matière invalide.');
        group.pigment += material[i]!;
        group.binder += material[i + 1]!;
        group.vehicle += material[i + 2]!;
        group.released += material[i + 3]! - material[i + 2]!;
      }
      this.scalars.set(resolution, sum);
    }
  }
  totals() {
    let scalar = 0;
    for (const [resolution, sum] of this.scalars) scalar += sum / (resolution * resolution);
    const material = emptyMaterialTotals();
    for (const [resolution, group] of this.materials)
      for (const key of Object.keys(material) as (keyof MaterialTotals)[])
        material[key] += group[key] / (resolution * resolution);
    material.released = Math.max(0, material.released);
    return { scalar, material };
  }
}
export const tileSumsApply = (layout: PaintLayout) => {
  let offset = 0;
  return (
    !uniformLayout(layout) &&
    layout.tiles.every(tile => {
      const follows = tile.offset === offset;
      offset += tile.width * tile.height;
      return follows;
    })
  );
};
