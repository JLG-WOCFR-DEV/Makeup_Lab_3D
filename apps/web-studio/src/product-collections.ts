import { CATALOG, ROUTINE, type CosmeticProduct } from '../../../packages/domain/src';
import { EYELASH_STYLES, type EyelashStyleId } from './eyelash-styles';

export type Packaging =
  | 'pan'
  | 'shadow'
  | 'lipstick'
  | 'bottle'
  | 'dropper'
  | 'wand'
  | 'pot'
  | 'loose'
  | 'mascara'
  | 'pencil'
  | 'lashes';
const KINDS: readonly [RegExp, Packaging][] = [
  [/^crayon/i, 'pencil'],
  [/^fond de teint/i, 'bottle'],
  [/^base (de teint|enlumineur)/i, 'dropper'],
  [/^poudre (libre|sur duvet)/i, 'loose'],
  [/^rouge/i, 'lipstick'],
  [/crème$|^baume|^eyeliner/i, 'pot'],
  [/^fard/i, 'shadow'],
  [/^mascara|^gel sourcils/i, 'mascara'],
  [/^anticernes|^correcteur|^base paupières|^gloss|^encre/i, 'wand'],
];
/** L'emballage suit le type réel du produit, pas son rayon : un rayon mélange plusieurs formes. */
export const packagingOf = (kind: string): Packaging => KINDS.find(([pattern]) => pattern.test(kind))?.[1] ?? 'pan';
export interface CollectionItem {
  id: string;
  label: string;
  packaging: Packaging;
  product?: CosmeticProduct;
  lashStyle?: EyelashStyleId;
  group?: string;
}
export interface ProductCollection {
  id: string;
  label: string;
  items: CollectionItem[];
}
const definitions: { id: string; label: string; steps: string[] }[] = [
  { id: 'blush', label: 'Blush', steps: ['blush-poudre', 'blush-creme'] },
  { id: 'lipstick', label: 'Rouges à lèvres', steps: ['rouge-levres', 'encre-levres'] },
  { id: 'complexion', label: 'Teint', steps: ['fond-teint', 'base-teint', 'correction-couleur', 'anticernes'] },
  {
    id: 'powders',
    label: 'Poudres & lumière',
    steps: [
      'poudre-libre',
      'poudre-compacte',
      'bronzer-poudre',
      'contour-poudre',
      'highlighter',
      'bronzer-contour-creme',
    ],
  },
  {
    id: 'eyes',
    label: 'Fards & liners',
    steps: [
      'fard-coin-externe',
      'fard-paupiere-mobile',
      'fard-coin-interne',
      'fard-transition',
      'eyeliner',
      'base-paupieres',
      'khol-noir',
      'khol-beige',
    ],
  },
  { id: 'gloss', label: 'Gloss & baumes', steps: ['baume-levres', 'contour-levres'] },
  { id: 'brows', label: 'Sourcils', steps: ['crayon-sourcils', 'gel-sourcils'] },
  { id: 'mascara', label: 'Mascaras', steps: ['mascara'] },
];
export const PRODUCT_COLLECTIONS: ProductCollection[] = definitions.map(definition => {
  const ids = [
    ...new Set(
      definition.steps.flatMap(
        id =>
          ROUTINE.steps
            .find(step => step.id === id)
            ?.options.flatMap(option => (option.productId ? [option.productId] : [])) ?? [],
      ),
    ),
  ];
  return {
    id: definition.id,
    label: definition.label,
    items: ids.map(id => {
      const entry = CATALOG.entries.find(entry => entry.product.id === id)!;
      return { id, label: entry.product.label, product: entry.product, packaging: packagingOf(entry.kind) };
    }),
  };
});
PRODUCT_COLLECTIONS.push({
  id: 'lashes',
  label: 'Faux cils',
  items: EYELASH_STYLES.filter(style => ['wispy', 'cat-eye', 'volume'].includes(style.id)).map(style => ({
    id: `lashes-${style.id}`,
    label: style.label.replace('Faux cils · ', ''),
    packaging: 'lashes',
    lashStyle: style.id,
  })),
});
