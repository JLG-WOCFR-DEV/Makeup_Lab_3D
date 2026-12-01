export type TryOnFrames = { before: ImageData; after: ImageData };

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
  const amount = intensity / 100;
  // Les deux rendus ont le même alpha. Le mélange n’altère que la couleur affichée.
  for (let i = 0; i < mixed.data.length; i++)
    mixed.data[i] = before.data[i]! + (after.data[i]! - before.data[i]!) * amount;
  context.putImageData(mixed, 0, 0);
  return mixed;
}
