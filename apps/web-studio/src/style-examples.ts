import { allocationRefusal, canAllocateLayers, cellTable, parseLook, primaryRegions, studyCapacity, withProductLayers } from '../../../packages/domain/src';
import { LOOK_STYLES, type LookStyle } from './look-styles';

// Vite publie chaque journal séparément. Seul le style choisi est téléchargé.
const sources = import.meta.glob<string>('./assets/style-examples/*.look.json', { eager: true, query: '?url', import: 'default' });

export function requestedStyleExample(search: string) {
  const id = new URLSearchParams(search).get('example');
  return LOOK_STYLES.find(style => style.id === id);
}

export async function loadStyleExample(style: LookStyle, signal: AbortSignal) {
  const url = sources[`./assets/style-examples/${style.id}.look.json`];
  if (!url) throw new Error('Le fichier de cet exemple est introuvable.');
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Téléchargement impossible (HTTP ${response.status}).`);
  const look = parseLook(await response.text());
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
