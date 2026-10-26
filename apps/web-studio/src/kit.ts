import { CATALOG, catalogEntry, kitFrom, type CosmeticProduct } from '../../../packages/domain/src';

const FAMILY_KINDS: Record<CosmeticProduct['family'], string> = { powder: 'Blush poudre', cream: 'Rouge crème', gloss: 'Gloss transparent' };
/** Catalog kind when known; a product saved in an older look falls back to its family. */
export const productKind = (product: CosmeticProduct) => catalogEntry(product.id)?.kind ?? FAMILY_KINDS[product.family];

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
