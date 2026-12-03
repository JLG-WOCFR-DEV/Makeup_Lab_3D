import { validateSurfaceProduct } from './surface-cosmetics';
import { catalog as validateCatalogSchema } from './catalog-validators.generated.mjs';
import catalogData from '../catalog/makeup-catalog.v2.json';
import type { CosmeticProduct } from './types';
import { validateBrowProduct } from './brow-cosmetics';

/**
 * makeup-catalog-v2 : generic products, no brand. v2 adds eyelid and face-skin regions (complexion,
 * eyeshadows, a satin highlighter) and keeps every v1 entry unchanged. A look copies `product` verbatim and keeps it;
 * the catalog only feeds new studies, so editing it never reinterprets a saved look.
 * `base`, `finish` and `coverage` are descriptive: the solver reads only family and parameters.
 */
export interface CatalogEntry {
  product: CosmeticProduct;
  kind: string;
  description: string;
  base: 'pressed-powder' | 'loose-powder' | 'wax-oil' | 'oil-polymer' | 'water-silicone';
  finish: 'matte' | 'satin' | 'shiny';
  coverage: 'sheer' | 'buildable' | 'opaque';
}
export interface ProductCatalog {
  catalogVersion: 'makeup-catalog-v2';
  kitLimit: number;
  defaultKit: string[];
  entries: CatalogEntry[];
}

export const BASE_LABELS: Record<CatalogEntry['base'], string> = {
  'pressed-powder': 'Poudre compacte',
  'loose-powder': 'Poudre libre',
  'wax-oil': 'Cires et huiles',
  'oil-polymer': 'Huiles et polymères',
  'water-silicone': 'Émulsion eau-silicone',
};
export const FINISH_LABELS: Record<CatalogEntry['finish'], string> = {
  matte: 'Mat',
  satin: 'Satiné',
  shiny: 'Brillant',
};
export const COVERAGE_LABELS: Record<CatalogEntry['coverage'], string> = {
  sheer: 'Légère',
  buildable: 'Modulable',
  opaque: 'Couvrante',
};
/** A look may hold 32 layers; each product contributes one layer per allowed region. */
export const MAX_LOOK_LAYERS = 32;
/** Products reaching the face-skin region in one kit (see kitFrom). */
export const MAX_SKIN_PRODUCTS = 3;

export function parseCatalog(value: unknown): ProductCatalog {
  if (!validateCatalogSchema(value))
    throw new Error(
      `Catalogue invalide : ${validateCatalogSchema.errors?.map(error => `${error.instancePath} ${error.message}`).join(' ; ')}`,
    );
  const catalog = value as ProductCatalog,
    ids = catalog.entries.map(entry => entry.product.id);
  if (new Set(ids).size !== ids.length) throw new Error('Catalogue invalide : identifiants de produits dupliqués.');
  const seeds = catalog.entries.map(entry => entry.product.parameters.seed);
  if (new Set(seeds).size !== seeds.length) throw new Error('Catalogue invalide : graines de grain dupliquées.');
  for (const entry of catalog.entries) checkCatalogProduct(entry.product);
  if (catalog.defaultKit.length > catalog.kitLimit)
    throw new Error('Catalogue invalide : trousse par défaut trop grande.');
  kitFrom(catalog, catalog.defaultKit);
  return catalog;
}

/** Contrôles communs à chaque produit d'un catalogue (principal ou créatif). */
export function checkCatalogProduct(product: CosmeticProduct) {
  validateBrowProduct(product);
  validateSurfaceProduct(product);
  const { family, parameters } = product;
  if (
    family === 'gloss' &&
    (parameters.pigmentStrength !== 0 || parameters.opticalTintLinear.some(value => value !== 1))
  )
    throw new Error(`Catalogue invalide : ${product.id} est un gloss teinté, que surface-film-v1 ne compose pas.`);
  if (family === 'powder' && parameters.wetness !== 0)
    throw new Error(`Catalogue invalide : ${product.id} est une poudre humide.`);
}

/** Products of a kit, in the requested order, as fresh copies for a new look. */
export function kitFrom(catalog: ProductCatalog, ids: readonly string[]): CosmeticProduct[] {
  if (!ids.length || ids.length > catalog.kitLimit)
    throw new Error(`Une trousse contient de 1 à ${catalog.kitLimit} produits.`);
  if (new Set(ids).size !== ids.length) throw new Error('Un produit est présent deux fois dans la trousse.');
  const products = ids.map(id => {
    const entry = catalog.entries.find(entry => entry.product.id === id);
    if (!entry) throw new Error(`Produit absent du catalogue : ${id}.`);
    return structuredClone(entry.product);
  });
  if (products.reduce((layers, product) => layers + product.allowedRegions.length, 0) > MAX_LOOK_LAYERS)
    throw new Error('Cette trousse dépasse le nombre de calques d’une étude.');
  // The face-skin tile covers most of the atlas; at half density (atlas-density-v1) it holds about
  // 218 000 cells at 1024², so a few complexion products stay well within the checkpoint budget.
  if (products.filter(product => product.allowedRegions.includes('faceSkin')).length > MAX_SKIN_PRODUCTS)
    throw new Error(`Au plus ${MAX_SKIN_PRODUCTS} produits pour la zone teint par trousse.`);
  return products;
}

// Pur : un module qui ne lit pas le catalogue (worker d’encodage) n’embarque ni ses données ni ses validateurs.
export const CATALOG: ProductCatalog = /* @__PURE__ */ parseCatalog(catalogData);
export const catalogEntry = (id: string) => CATALOG.entries.find(entry => entry.product.id === id);
export const defaultKit = () => kitFrom(CATALOG, CATALOG.defaultKit);
