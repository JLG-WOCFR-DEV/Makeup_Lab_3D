import { generateFibreData, type FibreSource } from './hair-fibres-data';
import { provideScalpRadii } from './hair-scalp-geometry';

// Les rayons du crâne arrivent avec les cartes : ils ne sont pas embarqués une seconde fois dans ce worker.
self.onmessage = (event: MessageEvent<{ sources: FibreSource[]; scalpRadii: readonly number[] }>) => {
  try {
    provideScalpRadii(event.data.scalpRadii);
    const result = generateFibreData(event.data.sources);
    const buffers = result.flatMap(data => [
      data.index.buffer,
      data.binding.indices.buffer,
      data.binding.weights.buffer,
      ...Object.values(data.attributes).map(a => a.array.buffer),
      ...data.bends.map(a => a.buffer),
    ]);
    self.postMessage({ result }, { transfer: buffers });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
