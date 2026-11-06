import { CATALOG, ROUTINE, type CosmeticProduct } from '../../../packages/domain/src';
import { EYELASH_STYLES, type EyelashStyleId } from './eyelash-styles';

export type Packaging = 'pan' | 'lipstick' | 'bottle' | 'tube' | 'pencil' | 'lashes';
export interface CollectionItem { id: string; label: string; packaging: Packaging; product?: CosmeticProduct; lashStyle?: EyelashStyleId }
export interface ProductCollection { id: string; label: string; items: CollectionItem[] }
const definitions: { id: string; label: string; steps: string[]; packaging: Packaging }[] = [
  { id: 'blush', label: 'Blush', steps: ['blush-poudre', 'blush-creme'], packaging: 'pan' },
  { id: 'lipstick', label: 'Rouges à lèvres', steps: ['rouge-levres', 'encre-levres'], packaging: 'lipstick' },
  { id: 'complexion', label: 'Teint', steps: ['fond-teint', 'base-teint', 'correction-couleur', 'anticernes'], packaging: 'bottle' },
  { id: 'powders', label: 'Poudres & lumière', steps: ['poudre-libre', 'poudre-compacte', 'bronzer-poudre', 'contour-poudre', 'highlighter', 'bronzer-contour-creme'], packaging: 'pan' },
  { id: 'eyes', label: 'Fards & liners', steps: ['fard-coin-externe', 'fard-paupiere-mobile', 'fard-coin-interne', 'fard-transition', 'eyeliner', 'base-paupieres', 'khol-noir', 'khol-beige'], packaging: 'pan' },
  { id: 'gloss', label: 'Gloss & baumes', steps: ['baume-levres', 'contour-levres'], packaging: 'tube' },
  { id: 'brows', label: 'Sourcils', steps: ['crayon-sourcils', 'gel-sourcils'], packaging: 'pencil' },
  { id: 'mascara', label: 'Mascaras', steps: ['mascara'], packaging: 'tube' },
];
export const PRODUCT_COLLECTIONS: ProductCollection[] = definitions.map(definition => {
  const ids = [...new Set(definition.steps.flatMap(id => ROUTINE.steps.find(step => step.id === id)?.options.flatMap(option => option.productId ? [option.productId] : []) ?? []))];
  return { id: definition.id, label: definition.label, items: ids.map(id => {
    const entry = CATALOG.entries.find(entry => entry.product.id === id)!;
    const packaging = entry.kind.toLowerCase().includes('crayon') ? 'pencil' : definition.packaging;
    return { id, label: entry.product.label, product: entry.product, packaging };
  }) };
});
PRODUCT_COLLECTIONS.push({ id: 'lashes', label: 'Faux cils', items: EYELASH_STYLES.filter(style => ['wispy', 'cat-eye', 'volume'].includes(style.id)).map(style => ({ id: `lashes-${style.id}`, label: style.label.replace('Faux cils · ', ''), packaging: 'lashes', lashStyle: style.id })) });
