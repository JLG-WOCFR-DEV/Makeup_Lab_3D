import { describe, expect, it } from 'vitest';
import { EYE_COLOR, EYE_COLORS, irisLuminanceOf, isEyeColor } from '../apps/web-studio/src/eye-color';
import { preferredEyeColor } from '../apps/web-studio/src/render-preferences';
import { INITIAL_SNAPSHOT } from '../apps/web-studio/src/studio-types';

/** Square sRGB RGBA image: `value(r)` gives the grey level at a distance r (UV) from the centre. */
function radialImage(size: number, value: (r: number) => number) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot((x + .5) / size - .5, (y + .5) / size - .5), i = (y * size + x) * 4, v = value(r);
    data.set([v, v, v, 255], i);
  }
  return data;
}

describe('eye-color-v1 : couleur de l’iris', () => {
  it('part en bleu, garde la texture Epic en option et refuse les valeurs inconnues', () => {
    expect(EYE_COLORS[0].id).toBe('blue');
    expect(preferredEyeColor()).toBe('blue');
    expect(INITIAL_SNAPSHOT.eyeColor).toBe('blue');
    expect(EYE_COLORS.some(color => color.id === 'native' && color.srgb === null)).toBe(true);
    expect(isEyeColor('green')).toBe(true); expect(isEyeColor('violet')).toBe(false);
  });
  it('mesure la luminance moyenne sur l’anneau de l’iris, hors pupille et hors sclère', () => {
    const { inner, outer } = EYE_COLOR.measure;
    // Black pupil, iris at sRGB 128 (linear ≈ 0.2159), white sclera: only the iris counts.
    const data = radialImage(256, r => r < inner ? 0 : r < outer ? 128 : 255);
    expect(irisLuminanceOf(data, 256, 256)).toBeCloseTo(.2159, 3);
  });
  it('garde l’iris recoloré à l’intérieur du limbe mesuré sur les textures Epic', () => {
    expect(EYE_COLOR.measure.inner).toBeGreaterThan(.04);
    expect(EYE_COLOR.edge.outer).toBeLessThanOrEqual(.15);
    expect(EYE_COLOR.edge.inner).toBeLessThan(EYE_COLOR.edge.outer);
    expect(EYE_COLOR.rimOuter).toBeGreaterThan(EYE_COLOR.edge.outer);
  });
});
