import { describe, expect, it } from 'vitest';
import { HAIR_STRAND_COVERAGE, pixelFootprint, unbiasedStrandAlpha } from '../apps/web-studio/src/hair-strand-coverage';
import { stableHairCoverage } from '../apps/web-studio/src/hair-antialias';

describe('hair-strand-coverage-v1', () => {
  it('calcule l’emprise directionnelle exacte du carré pixel entre 1 et √2', () => {
    expect(HAIR_STRAND_COVERAGE.model).toBe('hair-strand-coverage-v1');
    expect(pixelFootprint(1, 0)).toBeCloseTo(1, 7);
    expect(pixelFootprint(0, 1)).toBeCloseTo(1, 7);
    expect(pixelFootprint(1, 1)).toBeCloseTo(Math.SQRT2, 7);
    expect(pixelFootprint(-3, 4)).toBeCloseTo(1.4, 7);
    expect(pixelFootprint(0, 0)).toBe(1);
    for (let deg = 0; deg <= 360; deg += 5) {
      const r = (deg * Math.PI) / 180,
        f = pixelFootprint(Math.cos(r), Math.sin(r));
      expect(f).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(f).toBeLessThanOrEqual(Math.SQRT2 + 1e-9);
    }
  });

  it('conserve exactement la couverture moyenne E[alpha] = fraction pour toute largeur de rampe', () => {
    const n = 4000;
    for (const ramp of [0.12, 0.25, 0.3, 0.5, 1]) {
      for (const f of [0, 0.05, 0.15, 0.35, 0.5, 0.72, 0.93, 1]) {
        let sum = 0;
        for (let i = 0; i < n; i++) sum += unbiasedStrandAlpha(f, (i + 0.5) / n, ramp);
        expect(sum / n).toBeCloseTo(f, 3);
      }
      for (const seed of [0, 0.1, 0.5, 0.9, 1]) {
        expect(unbiasedStrandAlpha(0, seed, ramp)).toBeCloseTo(0, 12);
        expect(unbiasedStrandAlpha(1, seed, ramp)).toBeCloseTo(1, 12);
      }
    }
  });

  it('coïncide avec stableHairCoverage (hair-antialias.ts) lorsque ramp = 1', () => {
    for (const f of [0, 0.1, 0.3, 0.5, 0.75, 0.95, 1]) {
      for (const seed of [0.05, 0.25, 0.5, 0.75, 0.95]) {
        expect(unbiasedStrandAlpha(f, seed, 1)).toBeCloseTo(stableHairCoverage(f, seed), 7);
      }
    }
  });
});
