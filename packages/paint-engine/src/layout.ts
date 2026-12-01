import type { MakeupLayer } from '../../domain/src';
import { REGION_IDS } from '../../face-canonical/src/model';
import type { AtlasMasks } from './density';

/**
 * A layer's storage. `resolution` is present only when it differs from the atlas size
 * (atlas-density-v1); its coordinates and extent are then in cells of that resolution.
 */
export interface LayerTile {
  id: string;
  regionCode: number;
  x: number;
  y: number;
  width: number;
  height: number;
  offset: number;
  resolution?: number;
}
export interface PaintLayout {
  tiles: LayerTile[];
  count: number;
  size: number;
}
export const tileResolution = (tile: LayerTile, size: number) => tile.resolution ?? size;

/** The canonical atlas stays unchanged; only non-empty region rectangles occupy GPU storage. */
export function buildPaintLayout(
  size: number,
  mask: Uint8Array,
  layers: MakeupLayer[],
  density?: AtlasMasks['density'],
): PaintLayout {
  if (mask.length !== size * size) throw new Error('Masque incompatible avec l’atlas.');
  const bounds = REGION_IDS.map(() => ({ x0: size, y0: size, x1: -1, y1: -1 }));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const code = mask[y * size + x]!;
      if (!code) continue;
      const bound = bounds[code - 1];
      if (!bound) throw new Error('Région inconnue dans le masque.');
      bound.x0 = Math.min(bound.x0, x);
      bound.y0 = Math.min(bound.y0, y);
      bound.x1 = Math.max(bound.x1, x);
      bound.y1 = Math.max(bound.y1, y);
    }
  let count = 0;
  const tiles = layers.map(layer => {
    const regionCode = REGION_IDS.indexOf(layer.region) + 1;
    if (!regionCode) throw new Error(`La région ${layer.region} n’est pas encore simulée.`);
    const resolution = density?.resolutionOf(layer.region) ?? size;
    let tile: LayerTile;
    if (resolution === size) {
      const bound = bounds[regionCode - 1]!;
      if (bound.x1 < 0) throw new Error(`La région ${layer.region} est vide.`);
      tile = {
        id: layer.id,
        regionCode,
        x: bound.x0,
        y: bound.y0,
        width: bound.x1 - bound.x0 + 1,
        height: bound.y1 - bound.y0 + 1,
        offset: count,
      };
    } else {
      const grid = density!.grid(layer.region, resolution);
      tile = {
        id: layer.id,
        regionCode,
        x: grid.x0,
        y: grid.y0,
        width: grid.width,
        height: grid.height,
        offset: count,
        resolution,
      };
    }
    count += tile.width * tile.height;
    return tile;
  });
  return { tiles, count: Math.max(1, count), size };
}

/** Region code of every cell, tile by tile (the anatomical mask at each tile's own resolution). */
export function cellMask(layout: PaintLayout, masks: AtlasMasks): Uint8Array {
  const cells = new Uint8Array(layout.count);
  for (const tile of layout.tiles) {
    if (tile.resolution === undefined) {
      for (let y = 0; y < tile.height; y++)
        for (let x = 0; x < tile.width; x++)
          cells[tile.offset + y * tile.width + x] = masks.mask[(tile.y + y) * layout.size + tile.x + x]!;
    } else {
      const region = REGION_IDS[tile.regionCode - 1]!,
        grid = masks.density!.grid(region, tile.resolution);
      if (grid.x0 !== tile.x || grid.y0 !== tile.y || grid.width !== tile.width || grid.height !== tile.height)
        throw new Error('Grille de région incompatible avec la disposition.');
      cells.set(grid.mask, tile.offset);
    }
  }
  return cells;
}

export function tileIndex(tile: LayerTile, x: number, y: number): number | null {
  if (x < tile.x || x >= tile.x + tile.width || y < tile.y || y >= tile.y + tile.height) return null;
  return tile.offset + (y - tile.y) * tile.width + x - tile.x;
}

/** A layer back on the full atlas grid; only for tiles at the atlas resolution. */
export function unpackLayer(layout: PaintLayout, data: Float32Array, id: string): Float32Array {
  const tile = layout.tiles.find(t => t.id === id);
  if (!tile) throw new Error('Calque absent de l’atlas GPU.');
  if (tile.resolution !== undefined)
    throw new Error('Calque à densité propre : pas de projection sur l’atlas uniforme.');
  const full = new Float32Array(layout.size * layout.size);
  for (let y = 0; y < tile.height; y++)
    for (let x = 0; x < tile.width; x++)
      full[(tile.y + y) * layout.size + tile.x + x] = data[tile.offset + y * tile.width + x]!;
  return full;
}
