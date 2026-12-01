import { describe, expect, it } from 'vitest';
import { Color } from 'three/webgpu';
import {
  EYE_COLOR,
  EYE_COLOR_V1,
  EYE_COLOR_V2,
  EYE_COLORS,
  EYE_COLORS_V1,
  EYE_COLORS_V2,
  irisLuminanceOf,
  isEyeColor,
} from '../apps/web-studio/src/eye-color';
import { preferredEyeColor } from '../apps/web-studio/src/render-preferences';
import { INITIAL_SNAPSHOT } from '../apps/web-studio/src/studio-types';

/** Square sRGB RGBA image: `value(r)` gives the grey level at a distance r (UV) from the centre. */
function radialImage(size: number, value: (r: number) => number) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5),
        i = (y * size + x) * 4,
        v = value(r);
      data.set([v, v, v, 255], i);
    }
  return data;
}

describe('eye-color-v3 : couleur de l’iris', () => {
  it('conserve la correction bleue v2 et les palettes historiques', () => {
    const luminance = (hex: string) => {
      const c = new Color(hex);
      return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    };
    const ratio = luminance(EYE_COLORS[0].srgb) / luminance(EYE_COLORS_V1[0].srgb);
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.5);
    expect(EYE_COLOR_V2.model).toBe('eye-color-v2');
    expect(EYE_COLOR.model).toBe('eye-color-v3');
    expect({ ...EYE_COLOR, model: EYE_COLOR_V1.model }).toEqual(EYE_COLOR_V1);
    expect(EYE_COLORS_V2.slice(1)).toEqual(EYE_COLORS_V1.slice(1));
    for (const id of ['blue', 'brown', 'native'])
      expect(EYE_COLORS.find(c => c.id === id)).toEqual(EYE_COLORS_V2.find(c => c.id === id));
  });
  it('réduit les trois autres teintes claires sans faire converger leurs couleurs', () => {
    const luminance = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    for (const id of ['grey', 'green', 'hazel']) {
      const old = new Color(EYE_COLORS_V2.find(c => c.id === id)!.srgb!);
      const current = new Color(EYE_COLORS.find(c => c.id === id)!.srgb!);
      expect(luminance(current) / luminance(old)).toBeGreaterThan(0.4);
      expect(luminance(current) / luminance(old)).toBeLessThan(0.7);
      const dominant = (c: Color) => [c.r, c.g, c.b].indexOf(Math.max(c.r, c.g, c.b));
      expect(dominant(current)).toBe(dominant(old));
    }
  });
  it('part en bleu, garde la texture Epic en option et refuse les valeurs inconnues', () => {
    expect(EYE_COLORS[0].id).toBe('blue');
    expect(preferredEyeColor()).toBe('blue');
    expect(INITIAL_SNAPSHOT.eyeColor).toBe('blue');
    expect(EYE_COLORS.some(color => color.id === 'native' && color.srgb === null)).toBe(true);
    expect(isEyeColor('green')).toBe(true);
    expect(isEyeColor('violet')).toBe(false);
  });
  it('mesure la luminance moyenne sur l’anneau de l’iris, hors pupille et hors sclère', () => {
    const { inner, outer } = EYE_COLOR.measure;
    // Black pupil, iris at sRGB 128 (linear ≈ 0.2159), white sclera: only the iris counts.
    const data = radialImage(256, r => (r < inner ? 0 : r < outer ? 128 : 255));
    expect(irisLuminanceOf(data, 256, 256)).toBeCloseTo(0.2159, 3);
  });
  it('garde l’iris recoloré à l’intérieur du limbe mesuré sur les textures Epic', () => {
    expect(EYE_COLOR.measure.inner).toBeGreaterThan(0.04);
    expect(EYE_COLOR.edge.outer).toBeLessThanOrEqual(0.15);
    expect(EYE_COLOR.edge.inner).toBeLessThan(EYE_COLOR.edge.outer);
    expect(EYE_COLOR.rimOuter).toBeGreaterThan(EYE_COLOR.edge.outer);
  });
});
