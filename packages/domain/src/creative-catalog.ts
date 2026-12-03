import { creative as validateCreativeSchema } from './creative-validators.generated.mjs';
import creativeData from '../catalog/makeup-catalog-fx.v1.json';
import { CATALOG, checkCatalogProduct, type CatalogEntry, type ProductCatalog } from './catalog';

/**
 * makeup-catalog-fx-v1 (lot 30) : catalogue créatif de l'Atelier FX. Ses produits portent un fini `makeup-fx-v1`
 * (duochrome, paillettes, fluorescence), restent hors de la trousse par défaut et ne s'ajoutent qu'à une étude
 * récente, qui passe alors en v0.25. Fichier séparé du catalogue principal : il n'est chargé qu'avec l'Atelier (ou les
 * preuves), ni ses données ni son validateur n'entrent dans le chunk de démarrage. Un look copie le produit tel quel :
 * modifier ce catalogue ne réinterprète aucune étude enregistrée.
 */
export interface CreativeCatalog {
  catalogVersion: 'makeup-catalog-fx-v1';
  entries: CatalogEntry[];
}

export function parseCreativeCatalog(value: unknown, base: ProductCatalog = CATALOG): CreativeCatalog {
  if (!validateCreativeSchema(value))
    throw new Error(
      `Catalogue créatif invalide : ${validateCreativeSchema.errors?.map(error => `${error.instancePath} ${error.message}`).join(' ; ')}`,
    );
  const catalog = value as CreativeCatalog,
    all = [...base.entries, ...catalog.entries];
  const ids = all.map(entry => entry.product.id),
    seeds = all.map(entry => entry.product.parameters.seed);
  if (new Set(ids).size !== ids.length)
    throw new Error('Catalogue créatif invalide : identifiants de produits dupliqués.');
  if (new Set(seeds).size !== seeds.length)
    throw new Error('Catalogue créatif invalide : graines de grain dupliquées.');
  for (const entry of catalog.entries) checkCatalogProduct(entry.product);
  return catalog;
}

export const CREATIVE_CATALOG: CreativeCatalog = /* @__PURE__ */ parseCreativeCatalog(creativeData);
export const creativeEntry = (id: string) => CREATIVE_CATALOG.entries.find(entry => entry.product.id === id);
