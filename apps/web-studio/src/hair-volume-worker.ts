import type { ScalpCards, ScalpCoverage } from './hair-scalp-map';
import { computeHairVolume, type HairVolumeCone, type HairVolumeSkin } from './hair-volume-map';
import { computeHairFlow, type HairTangentAtlas } from './hair-flow-map';

interface FlowInput {
  frames: { normals: Float32Array; tangents: Float32Array }[];
  atlas: HairTangentAtlas;
}
/** Measures hair-volume-v1 (and hair-flow-v1 on its grid) off the main thread; inputs are copies, the grids are transferred back. */
self.onmessage = (
  event: MessageEvent<{
    skin: HairVolumeSkin;
    cards: ScalpCards[];
    coverage: ScalpCoverage;
    cone?: HairVolumeCone | null;
    flow?: FlowInput | null;
  }>,
) => {
  try {
    const { skin, cards, coverage, cone, flow: input } = event.data,
      volume = computeHairVolume(skin, cards, coverage, cone);
    const flow = input
      ? computeHairFlow(
          cards.map((part, i) => ({ ...part, ...input.frames[i]! })),
          input.atlas,
          coverage,
          volume,
        )
      : null;
    (self as unknown as Worker).postMessage({ volume, flow }, [
      volume.positive.buffer,
      volume.negative.buffer,
      ...(flow ? [flow.buffer] : []),
    ]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
