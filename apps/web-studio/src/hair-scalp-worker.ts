import { computeScalpMap, type ScalpCards, type ScalpCoverage, type ScalpSkin } from './hair-scalp-map';

/** Measures hair-scalp-v1 off the main thread; inputs are copies, the map's buffers are transferred back. */
self.onmessage = (event: MessageEvent<{ skin: ScalpSkin; cards: ScalpCards[]; coverage: ScalpCoverage }>) => {
  try {
    const { skin, cards, coverage } = event.data,
      map = computeScalpMap(skin, cards, coverage);
    (self as unknown as Worker).postMessage({ map }, [map.roots.buffer, map.occlusion.buffer]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
