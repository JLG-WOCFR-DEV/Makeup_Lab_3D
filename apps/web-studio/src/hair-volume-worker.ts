import type { ScalpCards, ScalpCoverage } from './hair-scalp-map';
import { computeHairVolume, type HairVolumeSkin } from './hair-volume-map';

/** Measures hair-volume-v1 off the main thread; inputs are copies, the grids are transferred back. */
self.onmessage = (event: MessageEvent<{ skin: HairVolumeSkin; cards: ScalpCards[]; coverage: ScalpCoverage }>) => {
  try {
    const { skin, cards, coverage } = event.data, volume = computeHairVolume(skin, cards, coverage);
    (self as unknown as Worker).postMessage({ volume }, [volume.positive.buffer, volume.negative.buffer]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
