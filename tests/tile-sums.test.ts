import { describe, expect, it } from 'vitest';
import { TileSums, sumMaterialTiles, sumScalarTiles, tileSumsApply } from '../packages/paint-engine/src/film';
import type { PaintLayout } from '../packages/paint-engine/src/layout';

const tile = (id: string, offset: number, width: number, height: number, resolution: number) => ({
  id,
  region: 'lipsUpper',
  regionCode: 3,
  offset,
  x: 0,
  y: 0,
  width,
  height,
  resolution,
});
const layout = {
  size: 64,
  count: 24 + 35 + 12,
  tiles: [tile('a', 0, 6, 4, 128), tile('b', 24, 7, 5, 32), tile('c', 59, 4, 3, 128)],
} as unknown as PaintLayout;
const scalar = Float32Array.from({ length: layout.count }, (_, i) => Math.abs(Math.sin(i * 12.9)) * 3e-3);
const material = Float32Array.from(
  { length: layout.count * 4 },
  (_, i) => Math.abs(Math.cos(i * 7.3)) * 1e-2 + (i % 4 === 3 ? 1e-2 : 0),
);

describe('Totaux par tranches', () => {
  it.each([1, 7, 24, 30, 1000])('tranches de %i cellules : identiques au bit près', size => {
    const sums = new TileSums(layout);
    for (let from = 0; from < layout.count; from += size)
      sums.add(from, scalar.subarray(from, from + size), material.subarray(from * 4, (from + size) * 4));
    expect(sums.totals()).toEqual({
      scalar: sumScalarTiles(scalar, layout),
      material: sumMaterialTiles(material, layout),
    });
  });
  it('refuse une valeur invalide et une tranche hors séquence', () => {
    const broken = material.slice();
    broken[9] = NaN;
    expect(() => new TileSums(layout).add(0, scalar, broken)).toThrow('Champ matière invalide');
    expect(() => new TileSums(layout).add(3, scalar, material)).toThrow('Tranche');
  });
  it('ne s’applique pas à une disposition historique ou discontinue', () => {
    expect(tileSumsApply(layout)).toBe(true);
    expect(tileSumsApply({ ...layout, tiles: layout.tiles.slice(1) })).toBe(false);
    expect(
      tileSumsApply({
        ...layout,
        tiles: layout.tiles.map(t => ({ ...t, resolution: undefined })),
      } as unknown as PaintLayout),
    ).toBe(false);
  });
});
