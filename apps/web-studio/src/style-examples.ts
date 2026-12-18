import {
  allocationRefusal,
  canAllocateLayers,
  cellTable,
  primaryRegions,
  studyCapacity,
  withProductLayers,
} from '../../../packages/domain/src';
import type { EyelashSettings } from './eyelash-styles';

/** Métadonnées légères des exemples de styles : évite de charger look-templates.json (71 Ko) dans le bundle initial. */
export interface StyleExample {
  id: string;
  label: string;
  eyelashes?: EyelashSettings;
}
export const STYLE_EXAMPLES: readonly StyleExample[] = [
  { id: 'clean-girl', label: 'Clean girl' },
  { id: 'smoky', label: 'Smoky classique' },
  { id: 'old-hollywood', label: 'Old Hollywood' },
  { id: 'latte', label: 'Latte' },
  { id: 'soft-glam', label: 'Soft glam' },
  { id: 'douyin', label: 'Douyin', eyelashes: { upper: { style: 'wispy', density: 0.7, length: 1.05, curl: 1.15 } } },
  { id: 'euphoria-glitter-tears', label: 'Euphoria · Larmes pailletées' },
  {
    id: 'euphoria-neon-liner',
    label: 'Euphoria · Liner graphique',
    eyelashes: { upper: { style: 'full', density: 1.05, length: 1.15, curl: 1.1 } },
  },
  {
    id: 'euphoria-rhinestone-cat',
    label: 'Euphoria · Cat-eye & éclats',
    eyelashes: { upper: { style: 'cat-eye', density: 1.15, length: 1.2, curl: 1.15 } },
  },
  {
    id: 'euphoria-chrome-pearls',
    label: 'Euphoria · Nuit nacrée',
    eyelashes: { upper: { style: 'wispy', density: 0.9, length: 1.15, curl: 1.25 } },
  },
  { id: 'eclats-de-verre', label: 'Éclats de verre' },
  { id: 'larmes-de-verre', label: 'Larmes de verre' },
];

// Vite publie chaque journal séparément. Seul le style choisi est téléchargé.
const sources = import.meta.glob<string>('./assets/style-examples/*.look.json', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Adresse publiée du journal d'un exemple (rejoué par le mode Défi comme cible). */
export const styleExampleUrl = (id: string) => sources[`./assets/style-examples/${id}.look.json`];

export function requestedStyleExample(search: string): StyleExample | undefined {
  const id = new URLSearchParams(search).get('example');
  return STYLE_EXAMPLES.find(style => style.id === id);
}

export async function loadStyleExample(style: StyleExample, signal: AbortSignal) {
  const url = sources[`./assets/style-examples/${style.id}.look.json`];
  if (!url) throw new Error('Le fichier de cet exemple est introuvable.');
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Téléchargement impossible (HTTP ${response.status}).`);
  const [{ parseLook }, text] = await Promise.all([import('../../../packages/domain/src/parse-look'), response.text()]);
  signal.throwIfAborted();
  const look = parseLook(text);
  look.title = style.label;
  // L’exemple s’ouvre avec le produit du premier geste. Sur écran tactile, il n’y a
  // aucun survol pour réserver ses zones usuelles avant la première retouche.
  const firstLayer = look.layers.find(layer => layer.id === look.strokes[0]?.layerId);
  const product = look.products.find(entry => entry.id === firstLayer?.productId);
  if (product && canAllocateLayers(look)) {
    const regions = primaryRegions(product);
    if (!allocationRefusal(look.layers, product.id, regions, cellTable(look), studyCapacity(look))) {
      return withProductLayers(look, product, regions);
    }
  }
  return look;
}
