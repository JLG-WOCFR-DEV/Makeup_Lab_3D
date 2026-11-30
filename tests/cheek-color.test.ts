import { describe, expect, it } from 'vitest';
import { pixelLab } from '../apps/web-studio/src/cheek-color';

describe('mesure CIELAB de la pommette', () => {
  it('situe le noir, le blanc D65 et le rouge sRGB', () => {
    expect(pixelLab([0, 0, 0])).toEqual([0, 0, 0]);
    const white = pixelLab([255, 255, 255]);
    expect(white[0]).toBeCloseTo(100, 3);
    expect(white[1]).toBeCloseTo(0, 3);
    expect(white[2]).toBeCloseTo(0, 3);
    const red = pixelLab([255, 0, 0]);
    expect(red[0]).toBeCloseTo(53.24, 2);
    expect(red[1]).toBeCloseTo(80.09, 2);
    expect(red[2]).toBeCloseTo(67.20, 2);
  });
});
