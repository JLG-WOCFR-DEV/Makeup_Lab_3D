import { CATALOG, MAX_SKIN_PRODUCTS, catalogEntry } from '../../../packages/domain/src';
import { deltaE2000, linearToLab } from '../../../packages/paint-engine/src/challenge-score';
import { CARNATION_NAMES, faceCarnation, shadeFit, type Carnation, type ShadeFit } from './carnation-advice';
import { productGroup, productSwatch, type KitGroup } from './kit';
import { lightingPreset, type LightingPreset } from './lighting';
import { LOOK_STYLES, styleProducts } from './look-styles';

export type Lab = [number, number, number];
export interface ExtractedColor {
  readonly hex: string;
  readonly rgb: readonly [number, number, number];
  readonly lab: readonly [number, number, number];
  readonly share: number;
}
export interface PaletteMatch {
  readonly color: ExtractedColor;
  readonly productId: string;
  readonly label: string;
  readonly kind: string;
  readonly group: KitGroup;
  readonly swatch: string;
  readonly deltaE: number;
  readonly fit: ShadeFit;
}
export interface PaletteProposal {
  readonly carnation: Carnation;
  readonly carnationLabel: string;
  readonly matches: readonly PaletteMatch[];
  readonly kitIds: readonly string[];
  readonly durationMs: number;
}
export interface SurpriseProposal {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly styleId: string;
  readonly styleLabel: string;
  readonly lighting: LightingPreset;
  readonly lightingLabel: string;
  readonly accentLabel: string;
  readonly accentProductId: string;
  readonly products: readonly string[];
  readonly carnation: Carnation;
  readonly carnationLabel: string;
}

const lin = (b: number) => {
  const s = Math.max(0, Math.min(255, b)) / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
export const srgbToLab = (r: number, g: number, b: number): Lab => linearToLab(lin(r), lin(g), lin(b));
const hex = (r: number, g: number, b: number) =>
  '#' +
  [r, g, b]
    .map(v =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** Quantification k-means déterministe rapide en espace CIELAB (< 150 ms même sur photo 4K). */
export function extractPhotoPalette(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  k = 5,
): ExtractedColor[] {
  const count = Math.max(1, Math.min(8, Math.floor(k)));
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) return [];
  const sx = Math.max(1, Math.floor(width / 64)),
    sy = Math.max(1, Math.floor(height / 64)),
    labs: number[] = [],
    rgbs: number[] = [];
  for (let y = 0; y < height; y += sy) {
    for (let x = 0; x < width; x += sx) {
      const o = (y * width + x) * 4;
      if ((rgba[o + 3] ?? 255) < 128) continue;
      labs.push(...srgbToLab(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!));
      rgbs.push(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!);
    }
  }
  const n = labs.length / 3;
  if (!n) return [];
  const K = Math.min(count, n),
    centers = new Float64Array(K * 3),
    dist = (i: number, c: number) =>
      (labs[i * 3]! - centers[c * 3]!) ** 2 +
      (labs[i * 3 + 1]! - centers[c * 3 + 1]!) ** 2 +
      (labs[i * 3 + 2]! - centers[c * 3 + 2]!) ** 2;
  let first = 0,
    bestC = -1;
  for (let i = 0; i < n; i++) {
    const ch = labs[i * 3 + 1]! ** 2 + labs[i * 3 + 2]! ** 2;
    if (ch > bestC) {
      bestC = ch;
      first = i;
    }
  }
  for (let j = 0; j < 3; j++) centers[j] = labs[first * 3 + j]!;
  const minD = new Float64Array(n).fill(Infinity);
  for (let c = 1; c < K; c++) {
    let far = 0,
      maxD = -1;
    for (let i = 0; i < n; i++) {
      const d = dist(i, c - 1);
      if (d < minD[i]!) minD[i] = d;
      if (minD[i]! > maxD) {
        maxD = minD[i]!;
        far = i;
      }
    }
    for (let j = 0; j < 3; j++) centers[c * 3 + j] = labs[far * 3 + j]!;
  }
  const assign = new Int32Array(n).fill(-1),
    sumL = new Float64Array(K * 3),
    sumR = new Float64Array(K * 3),
    sizes = new Int32Array(K);
  for (let it = 0; it < 12; it++) {
    let moved = false;
    sumL.fill(0);
    sumR.fill(0);
    sizes.fill(0);
    for (let i = 0; i < n; i++) {
      let best = 0,
        bestD = Infinity;
      for (let c = 0; c < K; c++) {
        const d = dist(i, c);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assign[i] !== best) {
        assign[i] = best;
        moved = true;
      }
      sizes[best] = sizes[best]! + 1;
      for (let j = 0; j < 3; j++) {
        sumL[best * 3 + j] = sumL[best * 3 + j]! + labs[i * 3 + j]!;
        sumR[best * 3 + j] = sumR[best * 3 + j]! + rgbs[i * 3 + j]!;
      }
    }
    for (let c = 0; c < K; c++)
      if (sizes[c]!) for (let j = 0; j < 3; j++) centers[c * 3 + j] = sumL[c * 3 + j]! / sizes[c]!;
    if (!moved) break;
  }
  const out: ExtractedColor[] = [];
  for (let c = 0; c < K; c++) {
    const s = sizes[c]!;
    if (!s) continue;
    const r = Math.round(sumR[c * 3]! / s),
      g = Math.round(sumR[c * 3 + 1]! / s),
      b = Math.round(sumR[c * 3 + 2]! / s);
    out.push({
      hex: hex(r, g, b),
      rgb: [r, g, b],
      lab: [centers[c * 3]!, centers[c * 3 + 1]!, centers[c * 3 + 2]!],
      share: s / n,
    });
  }
  return out.sort((a, b) => b.share - a.share || a.hex.localeCompare(b.hex));
}

/** Charge localement une photo (0 réseau) et extrait 5 teintes adaptées à la carnation ouverte. */
export async function extractPaletteFromPhotoFile(file: Blob, face?: string): Promise<PaletteProposal> {
  const t0 = performance.now(),
    c = document.createElement('canvas');
  let bmp: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('Décodage image indisponible.');
    bmp = await createImageBitmap(file);
    const s = Math.min(1, 96 / Math.max(1, bmp.width, bmp.height));
    c.width = Math.max(1, Math.round(bmp.width * s));
    c.height = Math.max(1, Math.round(bmp.height * s));
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canevas indisponible.');
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    return matchPaletteToCatalog(extractPhotoPalette(img.data, img.width, img.height, 5), face, performance.now() - t0);
  } finally {
    bmp?.close();
    c.width = c.height = 0;
  }
}

/** Apparie les couleurs extraites aux teintes du catalogue via CIELAB ΔE2000, filtrées pour la carnation. */
export function matchPaletteToCatalog(
  colors: readonly ExtractedColor[],
  face?: string,
  durationMs = 0,
): PaletteProposal {
  const carnation = faceCarnation(face);
  const pool = CATALOG.entries
    .filter(({ product: p }) => {
      if (p.family === 'gloss' || p.browCosmetic || p.surfaceCosmetic || p.parameters.pigmentStrength <= 0.08)
        return false;
      return !/^(base|correcteur|poudre-libre)-/.test(p.id) && shadeFit(p.id, carnation) !== 'autre';
    })
    .map(entry => ({
      entry,
      lab: linearToLab(...entry.product.parameters.opticalTintLinear),
      group: productGroup(entry.product),
      fit: shadeFit(entry.product.id, carnation),
      skin: entry.product.allowedRegions.includes('faceSkin'),
    }));
  const used = new Set<string>(),
    matches: PaletteMatch[] = [];
  let skinCount = 0;
  for (const color of colors) {
    let best: { c: (typeof pool)[number]; de: number; score: number } | null = null;
    for (const c of pool) {
      if (used.has(c.entry.product.id) || (c.skin && skinCount >= MAX_SKIN_PRODUCTS)) continue;
      const de = deltaE2000([color.lab[0], color.lab[1], color.lab[2]], c.lab);
      const score = de - (c.fit === 'adapte' ? 1.5 : 0);
      if (!best || score < best.score) best = { c, de, score };
    }
    if (!best) continue;
    const p = best.c.entry.product;
    used.add(p.id);
    if (best.c.skin) skinCount++;
    matches.push({
      color,
      productId: p.id,
      label: p.label,
      kind: best.c.entry.kind,
      group: best.c.group,
      swatch: productSwatch(p) ?? color.hex,
      deltaE: Math.round(best.de * 10) / 10,
      fit: best.c.fit,
    });
  }
  return {
    carnation,
    carnationLabel: CARNATION_NAMES[carnation],
    matches,
    kitIds: matches.map(m => m.productId),
    durationMs: Math.round(durationMs * 10) / 10,
  };
}

/** Accords lumière + accent par famille de style (réutilise les recettes carnation de `look-styles.ts`). */
const STYLE_MOODS: Readonly<Record<string, [LightingPreset, string]>> = {
  latte: ['golden', 'Camaïeu bronze solaire'],
  'old-hollywood': ['butterfly', 'Bouche carmin & aile graphique'],
  smoky: ['stage', 'Dégradé fumé & khôl intense'],
  'soft-glam': ['clamshell', 'Sculpture satinée & éclat'],
  'clean-girl': ['daylight', 'Peau fraîche & gloss miroir'],
  douyin: ['ringlight', 'Point lumineux & lèvres dégradées'],
};

/** Génère une proposition « Surprends-moi » cohérente avec la carnation ouverte et les règles du studio. */
export function generateSurpriseProposal(face?: string, seed?: number, previousId?: string): SurpriseProposal {
  const carnation = faceCarnation(face);
  const pool = previousId ? LOOK_STYLES.filter(s => s.id !== previousId) : LOOK_STYLES;
  const style =
    pool[(seed !== undefined ? Math.abs(Math.trunc(seed)) : Math.floor(Math.random() * pool.length)) % pool.length]!;
  const [lighting, accentLabel] = STYLE_MOODS[style.id] ?? ['clamshell', 'Accent studio'];
  const products: string[] = [];
  let skin = 0;
  for (const id of styleProducts(style, face)) {
    const entry = catalogEntry(id);
    if (!entry || shadeFit(id, carnation) === 'autre') continue;
    const isSkin = entry.product.allowedRegions.includes('faceSkin');
    if (isSkin && skin >= MAX_SKIN_PRODUCTS) continue;
    if (isSkin) skin++;
    products.push(id);
  }
  const light = lightingPreset(lighting);
  return {
    id: style.id,
    title: `${style.label} · ${light.label}`,
    summary: style.summary,
    styleId: style.id,
    styleLabel: style.label,
    lighting,
    lightingLabel: light.label,
    accentLabel,
    accentProductId: products.at(-1) ?? products[0] ?? '',
    products,
    carnation,
    carnationLabel: CARNATION_NAMES[carnation],
  };
}
