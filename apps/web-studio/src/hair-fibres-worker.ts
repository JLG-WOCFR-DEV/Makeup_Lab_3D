import { generateFibreData, type FibreSource } from './hair-fibres-data';
self.onmessage = (event: MessageEvent<FibreSource[]>) => {
  try {
    const result = generateFibreData(event.data);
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
