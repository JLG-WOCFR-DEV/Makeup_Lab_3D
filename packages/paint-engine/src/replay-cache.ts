import type { MakeupLook } from '../../domain/src';
import { hasPickup } from '../../domain/src';
import type { BrushTransferReport } from './brush-transfer';
import { lookTick, type PaintCheckpoint } from './checkpoint';
import {
  blockBytes,
  denseFrom,
  sparseAfter,
  sparseBlocks,
  sparseFrom,
  type FieldRange,
  type SparseBlock,
  type SparseCheckpoint,
} from './sparse-checkpoint';
import { boundaryCleanCount, replayFilmTimelineAsync, type ReplayTarget } from './film';
import { flowEvents } from './flow';

/**
 * replay-cache-v1 : exact replay states at stroke boundaries, kept in CPU memory.
 * Entries are only captured from replays, never from live painting: live frames dry and
 * flow in other intervals, so only a replayed prefix gives the same bits as a full replay.
 */
export interface BoundaryCheckpoint {
  boundary: number;
  key: string;
  tick: number;
  /** Flow events before `tick`; later events cannot change the state at this boundary. */
  flowBefore: string;
  /** Reconstitué à chaque lecture depuis `sparse`, au bit près. */
  readonly checkpoint: PaintCheckpoint;
  sparse: SparseCheckpoint;
  /** Transfer report of the last replayed stroke, read by redo to update the brush reserve. */
  transfer: BrushTransferReport | null;
  /** Taille creuse, blocs partagés compris ; le budget ne compte chaque bloc qu'une fois. */
  bytes: number;
}
export interface CacheStart {
  entry: BoundaryCheckpoint | null;
  prefix: MakeupLook | null;
  keys: string[];
}

function fnv(state: [number, number], text: string): [number, number] {
  let [a, b] = state;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b ^ code, 2246822519);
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
  const solverVersion =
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
      ? '0.14.0'
      : look.schemaVersion;
  // skin-uv1-repair-v1 : le mapping ne change aucune entrée du solveur (atlas, champs) ; il entre quand même dans la clé,
  // seulement s'il est présent, pour qu'un checkpoint ne passe jamais d'un repère de peinture à l'autre.
  const mapping = 'paintMapping' in look && look.paintMapping ? [look.paintMapping] : [];
  let state = fnv(
    [2166136261, 3735928559],
    JSON.stringify([solverVersion, look.atlas, 'atlasDensity' in look ? look.atlasDensity : null, ...mapping]),
  );
  let next = 0;
  const reached = new Set<string>();
  const reach = (kind: string, id: string, input: unknown) => {
    const key = `${kind}|${id}`;
    if (!reached.has(key)) {
      reached.add(key);
      state = fnv(state, `${key}|${JSON.stringify(input)}`);
    }
  };
  const product = (id: string) =>
    reach(
      'p',
      id,
      look.products.find(entry => entry.id === id),
    );
  const absorb = (id: string | null) => {
    while (cleans[next]?.afterStrokeId === id) {
      const clean = cleans[next++]!;
      product(clean.productId);
      state = fnv(state, `c|${clean.id}|${clean.productId}|${clean.tick}`);
    }
  };
  absorb(null);
  const keys = [hex(state)];
  for (const stroke of look.strokes) {
    for (const id of 'surface' in stroke && stroke.surface ? stroke.surface.layerIds : [stroke.layerId]) {
      const layer = look.layers.find(entry => entry.id === id);
      if (layer) {
        product(layer.productId);
        reach('l', layer.id, [layer.productId, layer.region]);
      }
    }
    state = fnv(state, `s|${stroke.id}|${stroke.samples.length}|${stroke.samples.at(-1)?.tMs ?? 0}`);
    if (
      ('contact' in stroke && stroke.contact) ||
      ('surface' in stroke && stroke.surface) ||
      ('transfer' in stroke && (stroke.transfer?.model === 'finite-brush-v2' || stroke.transfer?.profile))
    )
      state = fnv(state, JSON.stringify(stroke));
    absorb(stroke.id);
    keys.push(hex(state));
  }
  return keys;
}

/** The look as the timeline sees it at a boundary; shares stroke objects, no deep copy. */
export function prefixLook(look: MakeupLook, boundary: number, tick: number): MakeupLook {
  const prefix = { ...look, strokes: look.strokes.slice(0, boundary) } as MakeupLook;
  if (hasPickup(prefix) && hasPickup(look))
    prefix.toolCleanEvents = look.toolCleanEvents.slice(0, boundaryCleanCount(look, boundary));
  if ('simulation' in prefix && 'simulation' in look)
    (prefix as { simulation: object }).simulation = { ...look.simulation, tick };
  return prefix;
}
const flowBefore = (look: MakeupLook, tick: number) =>
  JSON.stringify(flowEvents(look).filter(event => event.tick < tick));
const brushBytes = (value: SparseCheckpoint) => value.brush?.values.byteLength ?? 0;

export const REPLAY_CACHE_DEFAULTS = { budgetBytes: 64 * 2 ** 20, spacing: 8 } as const;

/** Bounded LRU of boundary checkpoints. The studio restores the furthest match, then replays the suffix. */
export class ReplayCheckpointCache {
  private entries = new Map<string, BoundaryCheckpoint>();
  /** Nombre d'entrées par bloc partagé. */
  private shared = new Map<SparseBlock, number>();
  bytes = 0;
  evictions = 0;
  constructor(
    readonly budgetBytes: number = REPLAY_CACHE_DEFAULTS.budgetBytes,
    readonly spacing: number = REPLAY_CACHE_DEFAULTS.spacing,
    readonly chapterEnds?: ReadonlySet<number>,
  ) {}
  get size() {
    return this.entries.size;
  }

  /** Furthest cached boundary whose prefix and earlier flow events match the look exactly. */
  nearest(look: MakeupLook): CacheStart {
    const keys = boundaryKeys(look),
      now = lookTick(look);
    for (let boundary = keys.length - 1; boundary > 0; boundary--) {
      const entry = this.entries.get(keys[boundary]!);
      if (
        !entry ||
        entry.boundary !== boundary ||
        entry.tick > now ||
        entry.flowBefore !== flowBefore(look, entry.tick)
      )
        continue;
      this.entries.delete(entry.key);
      this.entries.set(entry.key, entry);
      return { entry, prefix: prefixLook(look, boundary, entry.tick), keys };
    }
    return { entry: null, prefix: null, keys };
  }

  /** Every `spacing`-th boundary, plus the last `spacing` ones where successive undos land. */
  wants(key: string, boundary: number, strokes: number) {
    return (
      this.budgetBytes > 0 &&
      boundary > 0 &&
      !this.entries.has(key) &&
      (this.chapterEnds
        ? this.chapterEnds.has(boundary)
        : boundary % this.spacing === 0 || boundary > strokes - this.spacing)
    );
  }

  store(
    look: MakeupLook,
    key: string,
    boundary: number,
    value: PaintCheckpoint | SparseCheckpoint,
    transfer: BrushTransferReport | null,
  ) {
    if (value.strokeCount !== boundary) throw new Error('Checkpoint d’historique incohérent.');
    const sparse = 'tiles' in value ? value : sparseFrom(value);
    let bytes = brushBytes(sparse);
    for (const block of sparseBlocks(sparse)) bytes += blockBytes(block);
    if (bytes > this.budgetBytes) return;
    this.remove(key);
    const entry: BoundaryCheckpoint = {
      boundary,
      key,
      tick: sparse.tick,
      flowBefore: flowBefore(look, sparse.tick),
      sparse,
      get checkpoint() {
        return denseFrom(this.sparse);
      },
      transfer: transfer && structuredClone(transfer),
      bytes,
    };
    this.entries.set(key, entry);
    this.bytes += brushBytes(sparse);
    for (const block of sparseBlocks(sparse)) {
      const uses = this.shared.get(block) ?? 0;
      if (!uses) this.bytes += blockBytes(block);
      this.shared.set(block, uses + 1);
    }
    for (const oldest of this.entries.keys()) {
      if (this.bytes <= this.budgetBytes) break;
      if (oldest === key) continue;
      this.remove(oldest);
      this.evictions++;
    }
  }
  private remove(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.bytes -= brushBytes(entry.sparse);
    for (const block of sparseBlocks(entry.sparse)) {
      const uses = this.shared.get(block)! - 1;
      if (uses) this.shared.set(block, uses);
      else {
        this.shared.delete(block);
        this.bytes -= blockBytes(block);
      }
    }
  }

  clear() {
    this.entries.clear();
    this.shared.clear();
    this.bytes = 0;
  }
}

export interface CachedReplayTarget extends ReplayTarget {
  tick: number;
  lastTransfer: BrushTransferReport | null;
  configureSimulation(look: MakeupLook): void;
  /** Suivi des cellules écrites depuis la dernière lecture (GPU). Absent : chaque capture lit tous les champs. */
  changes?: {
    /** Octets que la prochaine lecture demanderait. */
    pending(): number;
    /** Relit et valide les plages modifiées, puis repart d'un suivi vide. */
    read(prefix: MakeupLook): Promise<{ meta: Omit<SparseCheckpoint, 'tiles'>; ranges: FieldRange[] }>;
    /** L'état courant est `checkpoint` (ou vide) : plus rien à relire avant la prochaine écriture. */
    restart(): void;
  };
}
/** Au-delà, une capture relirait presque toute une grande étude : seules les dernières frontières la valent. */
const HEAVY_READ = 16 * 2 ** 20,
  HEAVY_KEPT = 2;
/**
 * Replays the journal after `start`, the target being already restored at that boundary
 * (or empty), and stores the boundaries the cache wants. A failed capture never fails the replay.
 */
export async function replaySuffix(
  look: MakeupLook,
  cache: ReplayCheckpointCache,
  start: CacheStart,
  target: CachedReplayTarget,
  capture: (prefix: MakeupLook) => PaintCheckpoint | Promise<PaintCheckpoint>,
  yieldWork: () => Promise<void>,
  cancelled = () => false,
) {
  target.configureSimulation(look);
  target.lastTransfer = start.entry?.transfer ? structuredClone(start.entry.transfer) : null;
  const result = { captured: 0, failures: 0 },
    changes = target.changes;
  changes?.restart();
  let last: SparseCheckpoint | null = start.entry?.sparse ?? null,
    broken = false;
  await replayFilmTimelineAsync(look, target, yieldWork, {
    from: start.entry?.boundary ?? 0,
    onBoundary: async boundary => {
      const key = start.keys[boundary]!;
      if (cancelled() || !cache.wants(key, boundary, look.strokes.length) || broken) return;
      if (
        !cache.chapterEnds &&
        changes &&
        changes.pending() > HEAVY_READ &&
        boundary <= look.strokes.length - HEAVY_KEPT
      )
        return;
      try {
        const prefix = prefixLook(look, boundary, target.tick);
        if (changes) {
          broken = true;
          const { meta, ranges } = await changes.read(prefix);
          last = sparseAfter(last, meta, ranges);
          broken = false;
        } else last = sparseFrom(await capture(prefix), last);
        cache.store(look, key, boundary, last, target.lastTransfer);
        result.captured++;
      } catch {
        result.failures++;
      }
    },
  });
  return result;
}
