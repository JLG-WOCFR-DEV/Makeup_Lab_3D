import type { CanonicalUV } from '../../../packages/domain/src';
import type { LookImagePair } from './look-images';

// Trois repères canoniques de la recette couleur, et leurs homologues sur l'autre joue.
const sites = [
  [0.29, 0.548],
  [0.33, 0.545],
  [0.36, 0.54],
] as const;
type RGB = [number, number, number];
export interface CheekReading {
  side: string;
  before: string;
  after: string;
  lightness: number;
  deltaE: number;
}

/** Conversion sRGB → CIELAB, blanc D65, puis écart de couleur CIE76. */
export function pixelLab(rgb: RGB): RGB {
  const [r, g, b] = rgb.map(channel => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as RGB;
  const f = (v: number) => (v > 216 / 24389 ? Math.cbrt(v) : ((24389 / 27) * v + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function cheekReadings(
  pair: LookImagePair,
  visiblePoint: (uv: CanonicalUV) => { x: number; y: number } | null,
): CheekReading[] {
  const { width, height } = pair.after;
  const before = pair.before.getContext('2d')!,
    after = pair.after.getContext('2d')!;
  const readings: CheekReading[] = [];
  for (const mirror of [false, true]) {
    const a: RGB = [0, 0, 0],
      b: RGB = [0, 0, 0];
    let count = 0;
    for (const [u, v] of sites) {
      const point = visiblePoint({ u: mirror ? 1 - u : u, v });
      if (!point) continue;
      const x = Math.floor(point.x * width),
        y = Math.floor(point.y * height);
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
      const bare = before.getImageData(x - 1, y - 1, 3, 3).data,
        painted = after.getImageData(x - 1, y - 1, 3, 3).data;
      for (let i = 0; i < bare.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          a[c]! += bare[i + c]!;
          b[c]! += painted[i + c]!;
        }
        count++;
      }
    }
    if (!count) continue;
    const mean = (sum: RGB) => sum.map(value => value / count) as RGB;
    const hex = (rgb: RGB) => '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('');
    const bare = mean(a),
      painted = mean(b),
      start = pixelLab(bare),
      end = pixelLab(painted);
    readings.push({
      side: mirror ? 'Joue gauche' : 'Joue droite',
      before: hex(bare),
      after: hex(painted),
      lightness: end[0] - start[0],
      deltaE: Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]),
    });
  }
  return readings;
}
