import { ATLAS } from '../../../packages/domain/src';
import { regionPolygons, type CanonicalFace, type RegionMaskVersion } from '../../../packages/face-canonical/src/model';

/** Linear byte → sRGB byte. The atlas preview is shown independently of studio lighting. */
const SRGB = Uint8Array.from({ length: 256 }, (_, n) => {
  const v = n / 255;
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
});

// La table couvre toutes les paires teinte/transmittance RGBA8 et conserve l'arrondi de l'aperçu.
const OVERLAY_SRGB = Uint8Array.from(
  { length: 256 * 256 },
  (_, pair) => SRGB[Math.min(255, Math.round((pair >> 8) + 0.32 * (pair & 255)))]!,
);

function strokeRegions(context: CanvasRenderingContext2D, face: CanonicalFace, version: RegionMaskVersion) {
  context.lineWidth = 3;
  context.strokeStyle = '#8b4056';
  for (const [, poly] of regionPolygons(face, version)) {
    context.beginPath();
    poly.forEach((p, i) => {
      if (i) context.lineTo(p.u * ATLAS.width, (1 - p.v) * ATLAS.height);
      else context.moveTo(p.u * ATLAS.width, (1 - p.v) * ATLAS.height);
    });
    context.closePath();
    context.stroke();
  }
}

/** CPU composition preview; over native skin the film's transmittance is shown on a mid grey. */
export function drawCpuAtlasPreview(
  canvas: HTMLCanvasElement,
  image: ImageData,
  composed: { color: Uint8Array; transmit: Uint8Array },
  mask: Uint8Array,
  overlay: boolean,
  face: CanonicalFace,
  version: RegionMaskVersion,
) {
  const { data } = image;
  const { color, transmit } = composed;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const j = i + c;
      data[j] = overlay ? OVERLAY_SRGB[(color[j]! << 8) | transmit[j]!]! : SRGB[color[j]!]!;
    }
    data[i + 3] = mask[i >> 2] ? 255 : 35;
  }
  const context = canvas.getContext('2d');
  if (!context) return;
  context.putImageData(image, 0, 0);
  strokeRegions(context, face, version);
}

/** Reduced GPU preview read back from the compute composition, upscaled to the atlas canvas. */
export function drawGpuAtlasPreview(
  canvas: HTMLCanvasElement,
  pixels: Uint8Array,
  size: number,
  face: CanonicalFace,
  version: RegionMaskVersion,
) {
  const small = document.createElement('canvas');
  small.width = small.height = size;
  const context = small.getContext('2d');
  if (!context) return;
  const bytes = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < bytes.length; i += 4) {
    bytes[i] = SRGB[pixels[i]!]!;
    bytes[i + 1] = SRGB[pixels[i + 1]!]!;
    bytes[i + 2] = SRGB[pixels[i + 2]!]!;
    bytes[i + 3] = pixels[i + 3]!;
  }
  context.putImageData(new ImageData(bytes, size, size), 0, 0);
  const target = canvas.getContext('2d');
  if (!target) return;
  target.clearRect(0, 0, ATLAS.width, ATLAS.height);
  target.drawImage(small, 0, 0, ATLAS.width, ATLAS.height);
  strokeRegions(target, face, version);
}
