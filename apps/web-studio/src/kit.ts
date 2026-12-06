import { readJSONPreference, writeJSONPreference } from './preference-store';
import { CATALOG, catalogEntry, kitFrom, routineStepOf, type CosmeticProduct } from '../../../packages/domain/src';
import { skinApplicationProduct, sourceProductId } from '../../../packages/domain/src';

const FAMILY_KINDS: Record<CosmeticProduct['family'], string> = {
  powder: 'Blush poudre',
  cream: 'Rouge crème',
  gloss: 'Gloss transparent',
};
/** Catalog kind when known; a product saved in an older look falls back to its family. */
export const productKind = (product: CosmeticProduct) =>
  catalogEntry(sourceProductId(product))?.kind ?? FAMILY_KINDS[product.family];

/** Nouvelle trousse seulement : les produits archivés et le catalogue restent inchangés. */
export function applicationKit(ids: readonly string[]) {
  return kitFrom(CATALOG, ids).map(skinApplicationProduct);
}

/** Display swatch: the layer tint at full coverage in sRGB. Gloss is colourless and keeps its glass style. */
export function productSwatch(product: CosmeticProduct): string | undefined {
  if (product.family === 'gloss') return undefined;
  const encode = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  return `rgb(${product.parameters.opticalTintLinear.map(encode).join(' ')})`;
}

/** Fini visuel du nuancier vivant (lot 34), déduit des seuls paramètres optiques du produit (zéro texture GPU). */
export type SwatchFinish = 'matte' | 'satin' | 'gloss' | 'glitter';
export function swatchFinish(product: CosmeticProduct): SwatchFinish {
  if (product.fx?.glitter || product.fx?.duochrome) return 'glitter';
  if (product.family === 'gloss' || (product.parameters.roughness <= 0.25 && product.parameters.specular >= 0.45))
    return 'gloss';
  if (product.parameters.roughness <= 0.58) return 'satin';
  return 'matte';
}
export function swatchClass(base: string, product: CosmeticProduct): string {
  return `${base} swatch-${product.family} swatch-finish-${swatchFinish(product)}`;
}

const STORAGE_KEY = 'makeup-lab.kit.v1';
/** Per-viewer convenience for new studies; a saved look always keeps its own products. */
export function preferredKit(): string[] {
  return readJSONPreference(
    STORAGE_KEY,
    saved => {
      if (Array.isArray(saved) && saved.every(id => typeof id === 'string')) {
        kitFrom(CATALOG, saved);
        return saved;
      }
      return [...CATALOG.defaultKit];
    },
    () => [...CATALOG.defaultKit],
  );
}
export function rememberKit(ids: readonly string[]) {
  writeJSONPreference(STORAGE_KEY, ids);
}
export const isDefaultKit = (ids: readonly string[]) => ids.join() === CATALOG.defaultKit.join();

export type KitGroup = 'Teint' | 'Joues' | 'Yeux' | 'Sourcils' | 'Lèvres';
/** Where a product goes on the face, for grouping the catalog. */
export function productGroup(product: CosmeticProduct): KitGroup {
  if (product.surfaceCosmetic?.kind === 'mascara') return 'Yeux';
  if (product.surfaceCosmetic?.kind === 'fuzz') return 'Teint';
  if (product.browCosmetic) return 'Sourcils';
  const source = sourceProductId(product);
  if (source.startsWith('custom-shade-eyes-')) return 'Yeux';
  if (source.startsWith('custom-shade-blush-') || source.startsWith('custom-shade-powders-')) return 'Joues';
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
  return group === 'Sourcils'
    ? product.browCosmetic?.kind === 'gel'
      ? 0.02
      : 0.008
    : group === 'Teint'
      ? 0.07
      : group === 'Yeux'
        ? 0.016
        : product.family === 'powder'
          ? 0.045
          : 0.018;
}
