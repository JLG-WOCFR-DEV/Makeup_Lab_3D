import type { MakeupLook } from '../../domain/src';
import { hasPickup } from '../../domain/src';
import type { BrushTransferReport } from './brush-transfer';
import { lookTick, type PaintCheckpoint } from './checkpoint';
import { boundaryCleanCount, replayFilmTimelineAsync, type ReplayTarget } from './film';
import { flowEvents } from './flow';

/**
 * replay-cache-v1 : exact replay states at stroke boundaries, kept in CPU memory.
 * Entries are only captured from replays, never from live painting: live frames dry and
 * flow in other intervals, so only a replayed prefix gives the same bits as a full replay.
 */
export interface BoundaryCheckpoint {
  boundary: number; key: string; tick: number;
  /** Flow events before `tick`; later events cannot change the state at this boundary. */
  flowBefore: string;
  checkpoint: PaintCheckpoint;
  /** Transfer report of the last replayed stroke, read by redo to update the brush reserve. */
  transfer: BrushTransferReport | null;
  bytes: number;
}
export interface CacheStart { entry: BoundaryCheckpoint | null; prefix: MakeupLook | null; keys: string[] }

function fnv(state: [number, number], text: string): [number, number] {
  let [a, b] = state;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619); b = Math.imul(b ^ code, 2246822519);
  }
  return [a >>> 0, b >>> 0];
}
const hex = ([a, b]: [number, number]) => a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');

/**
 * Key of every boundary 0…n: a hash chain over the solver inputs of the prefix (schema, atlas, the
 * products and layers it reaches, strokes and anchored cleans). Visibility and opacity are excluded.
 * Layers and products added later reach no prefix: an earlier state stays exact (layer-allocation-v1).
 */
export function boundaryKeys(look: MakeupLook): string[] {
  const cleans = hasPickup(look) ? look.toolCleanEvents : [];
  // v0.15/v0.16 ajoutent capacité et gestes opt-in : les préfixes historiques gardent leurs checkpoints v0.14.
  const solverVersion = (look.schemaVersion === '0.21.0' || look.schemaVersion === '0.20.0' || look.schemaVersion === '0.19.0' || look.schemaVersion === '0.18.0' || look.schemaVersion === '0.17.0' || look.schemaVersion === '0.16.0' || look.schemaVersion === '0.15.0') ? '0.14.0' : look.schemaVersion;
  let state = fnv([2166136261, 3735928559], JSON.stringify([solverVersion, look.atlas, 'atlasDensity' in look ? look.atlasDensity : null]));
  let next = 0;
  const reached = new Set<string>();
  const reach = (kind: string, id: string, input: unknown) => { const key = `${kind}|${id}`; if (!reached.has(key)) { reached.add(key); state = fnv(state, `${key}|${JSON.stringify(input)}`); } };
  const product = (id: string) => reach('p', id, look.products.find(entry => entry.id === id));
  const absorb = (id: string | null) => {
    while (cleans[next]?.afterStrokeId === id) { const clean = cleans[next++]!; product(clean.productId); state = fnv(state, `c|${clean.id}|${clean.productId}|${clean.tick}`); }
  };
  absorb(null);
  const keys = [hex(state)];
  for (const stroke of look.strokes) {
    for (const id of 'surface' in stroke && stroke.surface ? stroke.surface.layerIds : [stroke.layerId]) {
      const layer = look.layers.find(entry => entry.id === id);
      if (layer) { product(layer.productId); reach('l', layer.id, [layer.productId, layer.region]); }
    }
    state = fnv(state, `s|${stroke.id}|${stroke.samples.length}|${stroke.samples.at(-1)?.tMs ?? 0}`);
    if ('contact' in stroke && stroke.contact || 'surface' in stroke && stroke.surface || 'transfer' in stroke && stroke.transfer?.model === 'finite-brush-v2') state = fnv(state, JSON.stringify(stroke));
    absorb(stroke.id); keys.push(hex(state));
  }
  return keys;
}

/** The look as the timeline sees it at a boundary; shares stroke objects, no deep copy. */
export function prefixLook(look: MakeupLook, boundary: number, tick: number): MakeupLook {
  const prefix = { ...look, strokes: look.strokes.slice(0, boundary) } as MakeupLook;
  if (hasPickup(prefix) && hasPickup(look)) prefix.toolCleanEvents = look.toolCleanEvents.slice(0, boundaryCleanCount(look, boundary));
  if ('simulation' in prefix && 'simulation' in look) (prefix as { simulation: object }).simulation = { ...look.simulation, tick };
  return prefix;
}
const flowBefore = (look: MakeupLook, tick: number) => JSON.stringify(flowEvents(look).filter(event => event.tick < tick));
const checkpointBytes = (value: PaintCheckpoint) => value.scalar.byteLength + value.material.byteLength + (value.brush?.values.byteLength ?? 0);

export const REPLAY_CACHE_DEFAULTS = { budgetBytes: 64 * 2 ** 20, spacing: 8 } as const;

/** Bounded LRU of boundary checkpoints. The studio restores the furthest match, then replays the suffix. */
export class ReplayCheckpointCache {
  private entries = new Map<string, BoundaryCheckpoint>();
  bytes = 0;
  evictions = 0;
  constructor(readonly budgetBytes: number = REPLAY_CACHE_DEFAULTS.budgetBytes, readonly spacing: number = REPLAY_CACHE_DEFAULTS.spacing) {}
  get size() { return this.entries.size; }

  /** Furthest cached boundary whose prefix and earlier flow events match the look exactly. */
  nearest(look: MakeupLook): CacheStart {
    const keys = boundaryKeys(look), now = lookTick(look);
    for (let boundary = keys.length - 1; boundary > 0; boundary--) {
      const entry = this.entries.get(keys[boundary]!);
      if (!entry || entry.boundary !== boundary || entry.tick > now || entry.flowBefore !== flowBefore(look, entry.tick)) continue;
      this.entries.delete(entry.key); this.entries.set(entry.key, entry);
      return { entry, prefix: prefixLook(look, boundary, entry.tick), keys };
    }
    return { entry: null, prefix: null, keys };
  }

  /** Every `spacing`-th boundary, plus the last `spacing` ones where successive undos land. */
  wants(key: string, boundary: number, strokes: number) {
    return this.budgetBytes > 0 && boundary > 0 && !this.entries.has(key) && (boundary % this.spacing === 0 || boundary > strokes - this.spacing);
  }

  store(look: MakeupLook, key: string, boundary: number, checkpoint: PaintCheckpoint, transfer: BrushTransferReport | null) {
    if (checkpoint.strokeCount !== boundary) throw new Error('Checkpoint d’historique incohérent.');
    const entry: BoundaryCheckpoint = { boundary, key, tick: checkpoint.tick, flowBefore: flowBefore(look, checkpoint.tick), checkpoint,
      transfer: transfer && structuredClone(transfer), bytes: checkpointBytes(checkpoint) };
    if (entry.bytes > this.budgetBytes) return;
    this.entries.set(key, entry); this.bytes += entry.bytes;
    for (const [oldest, old] of this.entries) {
      if (this.bytes <= this.budgetBytes) break;
      if (oldest === key) continue;
      this.entries.delete(oldest); this.bytes -= old.bytes; this.evictions++;
    }
  }

  clear() { this.entries.clear(); this.bytes = 0; }
}

export interface CachedReplayTarget extends ReplayTarget {
  tick: number; lastTransfer: BrushTransferReport | null; configureSimulation(look: MakeupLook): void;
  /** Taille d'un checkpoint de cette étude, connue sans relecture. Absente : toutes les frontières voulues sont lues. */
  checkpointBytes?(look: MakeupLook): number;
}
/**
 * Replays the journal after `start`, the target being already restored at that boundary
 * (or empty), and stores the boundaries the cache wants. A failed capture never fails the replay.
 */
export async function replaySuffix(look: MakeupLook, cache: ReplayCheckpointCache, start: CacheStart, target: CachedReplayTarget,
  capture: (prefix: MakeupLook) => PaintCheckpoint | Promise<PaintCheckpoint>, yieldWork: () => Promise<void>, cancelled = () => false) {
  target.configureSimulation(look);
  target.lastTransfer = start.entry?.transfer ? structuredClone(start.entry.transfer) : null;
  const result = { captured: 0, failures: 0 };
  // Une relecture coûte toute l'étude (76 Mo sur un soft glam) : ne lire que les dernières frontières que le budget gardera.
  // Les entrées d'un même rejeu ont la même taille et l'éviction est LRU : l'état final du cache est inchangé.
  const bytes = target.checkpointBytes?.(look) ?? 0;
  const wanted: number[] = [];
  for (let boundary = (start.entry?.boundary ?? 0) + 1; boundary <= look.strokes.length; boundary++) if (cache.wants(start.keys[boundary]!, boundary, look.strokes.length)) wanted.push(boundary);
  const fitting = bytes > 0 ? Math.floor(cache.budgetBytes / bytes) : wanted.length;
  const kept = new Set(fitting ? wanted.slice(-fitting) : []);
  await replayFilmTimelineAsync(look, target, yieldWork, { from: start.entry?.boundary ?? 0, onBoundary: async boundary => {
    const key = start.keys[boundary]!;
    if (cancelled() || !kept.has(boundary)) return;
    try {
      cache.store(look, key, boundary, await capture(prefixLook(look, boundary, target.tick)), target.lastTransfer); result.captured++;
    } catch { result.failures++; }
  } });
  return result;
}
