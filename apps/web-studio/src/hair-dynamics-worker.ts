import { HAIR_DYNAMICS, buildHairRig, type HairRigInput } from './hair-dynamics';
import { measureSkin, shirtThickness } from './hair-salon-skin';

self.onmessage = (event: MessageEvent<HairRigInput>) => {
  try {
    const { skin, index, cloth } = event.data,
      rig = buildHairRig(
        event.data,
        measureSkin(skin, index, cloth ? shirtThickness : undefined, HAIR_DYNAMICS.cell, HAIR_DYNAMICS.margin),
      );
    (self as unknown as Worker).postMessage({ rig }, [
      ...Object.values(rig).flatMap(value => (ArrayBuffer.isView(value) ? [value.buffer as ArrayBuffer] : [])),
      rig.field.distances.buffer,
    ]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
