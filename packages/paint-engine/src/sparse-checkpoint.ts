import type { PaintCheckpoint, ToolCheckpoint } from './checkpoint';
import type { LayerTile, PaintLayout } from './layout';

/**
 * Stockage creux des checkpoints d'historique : chaque calque est découpé en blocs de cellules, un bloc nul n'occupe rien
 * et un bloc inchangé est partagé avec le checkpoint précédent. Sans perte : zéro et égalité se jugent sur les bits.
 * Interne au cache ; ni look ni projet ne le lisent.
 */
export const SPARSE_CELLS = 2048;
export interface SparseBlock {
  scalar: Float32Array;
  material: Float32Array;
}
interface SparseTile {
  width: number;
  height: number;
  blocks: (SparseBlock | null)[];
}
export interface SparseCheckpoint {
  format: PaintCheckpoint['format'];
  layout: PaintLayout;
  tick: number;
  strokeCount: number;
  brush?: ToolCheckpoint;
  tiles: Map<string, SparseTile>;
}
/** Cellules consécutives relues dans un calque, à partir de `from`. */
export interface FieldRange {
  tile: LayerTile;
  from: number;
  scalar: Float32Array;
  material: Float32Array;
}

const bits = (a: Float32Array) => new Uint32Array(a.buffer, a.byteOffset, a.length);
const empty = (a: Float32Array) => {
  const v = bits(a);
  for (let i = 0; i < v.length; i++) if (v[i]) return false;
  return true;
};
const same = (a: Float32Array, b: Float32Array) => {
  const x = bits(a),
    y = bits(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
export const blockBytes = (block: SparseBlock) => block.scalar.byteLength + block.material.byteLength;

function blank(tile: LayerTile): SparseTile {
  return {
    width: tile.width,
    height: tile.height,
    blocks: new Array<SparseBlock | null>(Math.ceil((tile.width * tile.height) / SPARSE_CELLS)).fill(null),
  };
}
/** Applique les plages relues sur l'état précédent (vide si absent), sans jamais modifier ses blocs. */
export function sparseAfter(
  previous: SparseCheckpoint | null,
  meta: Omit<SparseCheckpoint, 'tiles'>,
  ranges: Iterable<FieldRange>,
): SparseCheckpoint {
  const tiles = new Map<string, SparseTile>();
  for (const tile of meta.layout.tiles) {
    const old = previous?.tiles.get(tile.id);
    if (old && (old.width !== tile.width || old.height !== tile.height))
      throw new Error('Calque incompatible avec le checkpoint précédent.');
    tiles.set(tile.id, old ? { ...old, blocks: [...old.blocks] } : blank(tile));
  }
  for (const { tile, from, scalar, material } of ranges) {
    const target = tiles.get(tile.id),
      cells = tile.width * tile.height,
      end = from + scalar.length;
    if (!target || from < 0 || end > cells || material.length !== scalar.length * 4)
      throw new Error('Plage de checkpoint invalide.');
    for (let index = Math.floor(from / SPARSE_CELLS); index * SPARSE_CELLS < end; index++) {
      const start = index * SPARSE_CELLS,
        length = Math.min(SPARSE_CELLS, cells - start),
        old = target.blocks[index]!;
      const a = Math.max(start, from),
        b = Math.min(start + length, end);
      const next = {
        scalar: old ? old.scalar.slice() : new Float32Array(length),
        material: old ? old.material.slice() : new Float32Array(length * 4),
      };
      next.scalar.set(scalar.subarray(a - from, b - from), a - start);
      next.material.set(material.subarray((a - from) * 4, (b - from) * 4), (a - start) * 4);
      if (old && same(old.scalar, next.scalar) && same(old.material, next.material)) continue;
      target.blocks[index] = empty(next.scalar) && empty(next.material) ? null : next;
    }
  }
  return { ...meta, tiles };
}
export function* checkpointRanges(value: PaintCheckpoint): Generator<FieldRange> {
  for (const tile of value.layout.tiles) {
    const end = tile.offset + tile.width * tile.height;
    yield {
      tile,
      from: 0,
      scalar: value.scalar.subarray(tile.offset, end),
      material: value.material.subarray(tile.offset * 4, end * 4),
    };
  }
}
export function sparseFrom(value: PaintCheckpoint, previous: SparseCheckpoint | null = null): SparseCheckpoint {
  const { scalar: _scalar, material: _material, ...meta } = value;
  return sparseAfter(previous, meta, checkpointRanges(value));
}
export function denseFrom(value: SparseCheckpoint): PaintCheckpoint {
  const { tiles, ...meta } = value,
    scalar = new Float32Array(meta.layout.count),
    material = new Float32Array(meta.layout.count * 4);
  for (const tile of meta.layout.tiles)
    tiles.get(tile.id)!.blocks.forEach((block, index) => {
      if (!block) return;
      const at = tile.offset + index * SPARSE_CELLS;
      scalar.set(block.scalar, at);
      material.set(block.material, at * 4);
    });
  return { ...meta, scalar, material };
}
export function* sparseBlocks(value: SparseCheckpoint): Generator<SparseBlock> {
  for (const tile of value.tiles.values()) for (const block of tile.blocks) if (block) yield block;
}
/** Mêmes bornes que `validateCheckpoint`, sur les seules cellules relues. */
export function validateRanges(ranges: FieldRange[]) {
  for (const { scalar, material } of ranges) {
    for (const field of [scalar, material])
      for (let i = 0; i < field.length; i++) {
        const amount = field[i]!;
        if (!(amount >= 0 && amount <= 1_000_000)) throw new Error('Champ de checkpoint invalide.');
      }
    for (let i = 0; i < material.length; i += 4)
      if (material[i + 3]! + 1e-7 < material[i + 2]!) throw new Error('Bilan du checkpoint invalide.');
  }
}
