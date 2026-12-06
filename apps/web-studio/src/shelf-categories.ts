import { sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { PRODUCT_COLLECTIONS, type CollectionItem, type ProductCollection } from './product-collections';

export const BRUSH_CELL = 'brushes',
  KIT_CELL = 'kit';
export interface ShelfCell {
  id: string;
  label: string;
  column: number;
  row: number;
  span: number;
}

// Ordre d'une routine : le teint en haut, puis les yeux, les lèvres, et les outils en bas.
const ROWS = [
  ['complexion', 'powders', 'blush'],
  ['eyes', 'brows', 'mascara'],
  ['lashes', 'lipstick', 'gloss'],
];
export const SHELF_COLUMNS = 3,
  SHELF_ROWS = ROWS.length + 1;
const labelOf = (id: string) => PRODUCT_COLLECTIONS.find(collection => collection.id === id)!.label;
export const SHELF_CELLS: readonly ShelfCell[] = [
  ...ROWS.flatMap((ids, row) => ids.map((id, column) => ({ id, label: labelOf(id), column, row, span: 1 }))),
  { id: BRUSH_CELL, label: 'Pinceaux', column: 0, row: ROWS.length, span: 1 },
  { id: KIT_CELL, label: 'La trousse', column: 1, row: ROWS.length, span: 2 },
];

const findItem = (id: string) => {
  for (const collection of PRODUCT_COLLECTIONS) {
    const item = collection.items.find(item => item.id === id);
    if (item) return { collection, item };
  }
};
const CUSTOM_SHADE_RE = /^custom-shade-(complexion|powders|blush|eyes|brows|lipstick|gloss)-[0-9a-f]{6}$/;
/** Le rayon qui porte ce produit, pour le repérer sur l'étagère. */
export const shelfCellOf = (product?: CosmeticProduct) => {
  if (!product) return undefined;
  const source = sourceProductId(product);
  return findItem(source)?.collection.id ?? CUSTOM_SHADE_RE.exec(source)?.[1];
};

/** La trousse se présente comme une collection : mêmes emballages, mêmes actions. */
export function kitCollection(products: readonly CosmeticProduct[]): ProductCollection {
  const items = products.map((product): CollectionItem => {
    const id = sourceProductId(product),
      found = findItem(id);
    return found
      ? { ...found.item, group: found.collection.id }
      : { id, label: product.label, packaging: 'pan', product };
  });
  return { id: KIT_CELL, label: 'La trousse', items };
}
