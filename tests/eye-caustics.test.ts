import { describe, expect, it } from 'vitest';
import { EYE_CAUSTICS, buildEyeCausticsTable } from '../apps/web-studio/src/eye-caustics';

describe('eye-caustics-v1', () => {
  const table = buildEyeCausticsTable(120);
  const { grid: n, angles, halfWidthMm: half } = EYE_CAUSTICS;
  const cell = (k: number, i: number, j: number) => table[k * n * n + j * n + i]!;
  const sample = (angleIdx: number, xMm: number, yMm: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.round(((xMm + half) / (2 * half)) * n - 0.5)));
    const j = Math.min(n - 1, Math.max(0, Math.round(((yMm + half) / (2 * half)) * n - 0.5)));
    return cell(angleIdx, i, j);
  };

  it('produit une table finie, positive et symétrique haut/bas', () => {
    expect(table.length).toBe(n * n * angles);
    for (let i = 0; i < table.length; i++) {
      expect(Number.isFinite(table[i])).toBe(true);
      expect(table[i]).toBeGreaterThanOrEqual(0);
      expect(table[i]).toBeLessThan(EYE_CAUSTICS.maxIrradiance);
    }
    // Symétrie exacte haut/bas (j vs n - 1 - j) pour toute incidence.
    for (const k of [0, 5, 10, 14]) {
      for (const i of [12, 22, 32, 42, 52]) {
        expect(cell(k, i, 18)).toBeCloseTo(cell(k, i, n - 1 - 18), 3);
      }
    }
  });

  it('reste centrée et symétrique en éclairage frontal (0°)', () => {
    const center = sample(0, 0, 0);
    expect(center).toBeGreaterThan(1.0);
    expect(center).toBeLessThan(1.4);
    expect(cell(0, 16, 32)).toBeCloseTo(cell(0, n - 1 - 16, 32), 3);
  });

  it('concentre la lumière sur le bord opposé de l’iris en lumière latérale (croissant caustique)', () => {
    // Indice 12 ≈ 70° depuis +x (cos ≈ 0,34) : la cornée focalise vers -x (très au-dessus du cosinus plat).
    const far70 = sample(12, -2.5, 0),
      near70 = sample(12, 4, 0);
    expect(far70).toBeGreaterThan(0.7);
    expect(far70).toBeGreaterThan(near70 * 1.6);
    // Indice 14 ≈ 82° (cos ≈ 0,14) : fort contraste côté opposé / côté source.
    expect(sample(14, -3, 0)).toBeGreaterThan(sample(14, 4, 0) * 3.5);
  });
});
