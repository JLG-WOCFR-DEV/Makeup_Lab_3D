import { CATALOG, catalogEntry, kitFrom, routineStepOf, type CosmeticProduct } from '../../../packages/domain/src';
import { skinApplicationProduct, sourceProductId, MAX_LOOK_LAYERS, MAX_SKIN_PRODUCTS } from '../../../packages/domain/src';

const FAMILY_KINDS: Record<CosmeticProduct['family'], string> = { powder: 'Blush poudre', cream: 'Rouge crème', gloss: 'Gloss transparent' };
/** Cellules des îlots immuables p1-regions-v4 / atlas-density-v3 à 1024² ; qualifiées par skin-application.test. */
export const SKIN_APPLICATION_CELLS = { skin: 608634, lips: 86460, mascara: 684279, maximum: 2_000_000 } as const;
/** Catalog kind when known; a product saved in an older look falls back to its family. */
export const productKind = (product: CosmeticProduct) => catalogEntry(sourceProductId(product))?.kind ?? FAMILY_KINDS[product.family];

/** Nouvelle trousse seulement : les produits archivés et le catalogue restent inchangés. */
export function applicationKit(ids: readonly string[]) {
  const products = kitFrom(CATALOG, ids).map(skinApplicationProduct);
  if (products.filter(product => product.allowedRegions.includes('faceSkin')).length > MAX_SKIN_PRODUCTS)
    throw new Error(`La pose libre permet au plus ${MAX_SKIN_PRODUCTS} produits de peau par étude, en plus des lèvres.`);
  if (products.reduce((sum, product) => sum + product.allowedRegions.length, 0) > MAX_LOOK_LAYERS)
    throw new Error('Cette combinaison dépasse les 32 calques disponibles. Retirez un produit.');
  if (products.reduce((sum, product) => sum + SKIN_APPLICATION_CELLS[product.application!.zone], 0) > SKIN_APPLICATION_CELLS.maximum)
    throw new Error('Cette combinaison dépasse la capacité de l’étude. Retirez un produit de peau ou de lèvres.');
  return products;
}

/** Display swatch: the layer tint at full coverage in sRGB. Gloss is colourless and keeps its glass style. */
export function productSwatch(product: CosmeticProduct): string | undefined {
  if (product.family === 'gloss') return undefined;
  const encode = (v: number) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055));
  return `rgb(${product.parameters.opticalTintLinear.map(encode).join(' ')})`;
}

const STORAGE_KEY = 'makeup-lab.kit.v1';
/** Per-viewer convenience for new studies; a saved look always keeps its own products. */
export function preferredKit(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as unknown;
    if (Array.isArray(saved) && saved.every(id => typeof id === 'string')) { kitFrom(CATALOG, saved); return saved; }
  } catch { /* unreadable or outdated preference: default kit */ }
  return [...CATALOG.defaultKit];
}
export function rememberKit(ids: readonly string[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch { /* storage unavailable: kit stays for this session */ }
}
export const isDefaultKit = (ids: readonly string[]) => ids.join() === CATALOG.defaultKit.join();

export type KitGroup = 'Teint' | 'Joues' | 'Yeux' | 'Sourcils' | 'Lèvres';
/** Where a product goes on the face, for grouping the catalog. */
export function productGroup(product: CosmeticProduct): KitGroup {
  if (product.surfaceCosmetic?.kind === 'mascara') return 'Yeux';
  if (product.surfaceCosmetic?.kind === 'fuzz') return 'Teint';
  if (product.browCosmetic) return 'Sourcils';
  const regions = product.allowedRegions;
  if (regions.some(region => region === 'upperLip' || region === 'lowerLip')) return 'Lèvres';
  if (regions.every(region => region === 'leftEyelid' || region === 'rightEyelid')) return 'Yeux';
  if (regions.includes('faceSkin') && product.family !== 'powder') return 'Teint';
  return 'Joues';
}
/** Starting brush radius in UV units: the routine step's (fine for a liner, wide for complexion), else by zone. */
export function defaultRadius(product: CosmeticProduct) {
  const step = routineStepOf(sourceProductId(product))?.radiusUV;
  if (step !== undefined) return step;
  const group = productGroup(product);
  return group === 'Sourcils' ? product.browCosmetic?.kind === 'gel' ? .02 : .008 : group === 'Teint' ? .07 : group === 'Yeux' ? .016 : product.family === 'powder' ? .045 : .018;
}
