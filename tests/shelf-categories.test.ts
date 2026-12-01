import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../packages/domain/src';
import { PRODUCT_COLLECTIONS, packagingOf } from '../apps/web-studio/src/product-collections';
import layout from '../apps/web-studio/src/data/shelf-layout.json';
import manifest from '../pipeline/shelf/atelier-shelf-v1.json';
import {
  BRUSH_CELL,
  KIT_CELL,
  SHELF_CELLS,
  SHELF_COLUMNS,
  SHELF_ROWS,
  kitCollection,
  shelfCellOf,
} from '../apps/web-studio/src/shelf-categories';

describe('étagère', () => {
  it('range chaque collection, les pinceaux et la trousse une seule fois', () => {
    const ids = SHELF_CELLS.map(cell => cell.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(
      [...PRODUCT_COLLECTIONS.map(collection => collection.id), BRUSH_CELL, KIT_CELL].sort(),
    );
  });
  it('remplit la grille sans chevauchement ni trou', () => {
    const taken = new Set<string>();
    for (const cell of SHELF_CELLS)
      for (let i = 0; i < cell.span; i++) {
        const key = `${cell.column + i}/${cell.row}`;
        expect(taken.has(key)).toBe(false);
        taken.add(key);
        expect(cell.column + i).toBeLessThan(SHELF_COLUMNS);
        expect(cell.row).toBeLessThan(SHELF_ROWS);
      }
    expect(taken.size).toBe(SHELF_COLUMNS * SHELF_ROWS);
  });
  it('partage sa grille avec le meuble Blender et livre le GLB du manifeste', () => {
    expect([layout.columns, layout.rows]).toEqual([SHELF_COLUMNS, SHELF_ROWS]);
    for (const special of layout.cells)
      expect(
        SHELF_CELLS.some(
          cell => cell.column === special.column && cell.row === special.row && cell.span === special.span,
        ),
      ).toBe(true);
    const path = `apps/web-studio/public${layout.url}`,
      entry = (manifest.files as Record<string, { sha256: string }>)[path]!;
    expect(createHash('sha256').update(readFileSync(path)).digest('hex')).toBe(entry.sha256);
  });
  it('donne à chaque type de produit son emballage, pas celui de son rayon', () => {
    const expected = {
      'Fond de teint': 'bottle',
      'Base de teint': 'dropper',
      Anticernes: 'wand',
      'Blush crème': 'pot',
      'Blush poudre': 'pan',
      'Fard à paupières': 'shadow',
      'Poudre libre': 'loose',
      'Rouge mat': 'lipstick',
      'Rouge crème': 'lipstick',
      'Crayon sourcils': 'pencil',
      'Gel sourcils': 'mascara',
      'Gloss transparent': 'wand',
      'Baume à lèvres teinté': 'pot',
      'Eyeliner crème': 'pot',
    };
    for (const [kind, packaging] of Object.entries(expected)) expect(packagingOf(kind)).toBe(packaging);
  });
  it('présente la trousse comme une collection et retrouve le rayon de chaque produit', () => {
    const kit = kitCollection(PRODUCTS);
    expect(kit.items.map(item => item.product?.id)).toEqual(PRODUCTS.map(product => product.id));
    for (const item of kit.items) if (item.group) expect(SHELF_CELLS.some(cell => cell.id === item.group)).toBe(true);
    expect(shelfCellOf(undefined)).toBeUndefined();
  });
});
