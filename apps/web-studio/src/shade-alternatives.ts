import {
  CATALOG,
  catalogEntry,
  shadeSwapRefusal,
  skinApplicationProduct,
  sourceProductId,
  type CosmeticProduct,
} from '../../../packages/domain/src';

export interface ShadeAlternative {
  shade: CosmeticProduct;
  label: string;
  refusal: string | null;
}

/**
 * Teintes proposées pour remplacer un produit posé (shade-swap-v1) : les autres entrées du catalogue de la même sorte
 * (« Fond de teint », « Blush poudre »…). Une teinte que le remplacement refuserait reste listée, désactivée, avec sa raison.
 */
export function shadeAlternatives(product: CosmeticProduct, study: readonly CosmeticProduct[]): ShadeAlternative[] {
  const source = sourceProductId(product),
    kind = catalogEntry(source)?.kind;
  if (!kind) return [];
  const present = new Set(study.map(entry => entry.id));
  return CATALOG.entries
    .filter(entry => entry.kind === kind && entry.product.id !== source)
    .map(entry => {
      const replacement = product.application ? skinApplicationProduct(entry.product) : entry.product;
      const refusal =
        shadeSwapRefusal(product, replacement) ?? (present.has(replacement.id) ? 'Déjà dans l’étude.' : null);
      return { shade: entry.product, label: entry.product.label, refusal };
    });
}
