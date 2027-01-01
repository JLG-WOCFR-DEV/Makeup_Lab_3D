import { computeHairDepth, type DepthStrands } from './hair-depth-map';

/** hair-depth-v1 hors du fil de rendu ; les entrées sont des copies. */
self.onmessage = (event: MessageEvent<DepthStrands>) => {
  try {
    const depth = computeHairDepth(event.data);
    (self as unknown as Worker).postMessage({ depth }, [depth.buffer]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
