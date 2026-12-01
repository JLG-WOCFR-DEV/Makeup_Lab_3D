export type TryOnFrames = { before: ImageData; after: ImageData };

/** Mélange les deux rendus, qui partagent le même canal alpha. `output` peut être `before`. */
export function mixTryOnIntensity({ before, after }: TryOnFrames, intensity: number, output: ImageData) {
  const amount = intensity / 100;
  const raw = before.data;
  const painted = after.data;
  const mixed = output.data;
  for (let i = 0; i < mixed.length; i++) mixed[i] = raw[i]! + (painted[i]! - raw[i]!) * amount;
}

/** Mélange les couleurs affichées et réutilise le tampon tant que la taille du portrait reste la même. */
export function drawTryOnIntensity(
  canvas: HTMLCanvasElement,
  { before, after }: TryOnFrames,
  intensity: number,
  preview: ImageData | null,
) {
  const context = canvas.getContext('2d');
  if (!context) return preview;
  if (intensity === 0 || intensity === 100) {
    context.putImageData(intensity === 0 ? before : after, 0, 0);
    return preview;
  }
  const mixed = preview ?? new ImageData(before.width, before.height);
  mixTryOnIntensity({ before, after }, intensity, mixed);
  context.putImageData(mixed, 0, 0);
  return mixed;
}
