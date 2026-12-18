import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  HAIR_SHADING_V10,
  fibreBack,
  fibreForward,
  volumeBackScattering,
} from '../apps/web-studio/src/hair-dual-scattering';
import { HAIR_TINTS, HAIR_TINTS_V10, melaninAbsorption } from '../apps/web-studio/src/hair-shading';

const fit = JSON.parse(readFileSync('benchmarks/2026-11-04-cheveux-double-diffusion.json', 'utf8')) as {
  table: { sigma: number; forward: number; back: number }[];
};
/** Couleur d'une masse de cheveux selon Chiang 2016, β_n = 0,3. */
const chiang = (sigma: number) => Math.exp(-Math.sqrt(sigma) * 5.888);
const volumeColour = (sigma: number) => 2 * HAIR_SHADING_V10.backDensity * volumeBackScattering(sigma);

it("suit l'intégration du modèle de fibre sur toute la plage de σ", () => {
  for (const { sigma, forward, back } of fit.table) {
    expect(Math.abs(fibreForward(sigma) - forward)).toBeLessThan(0.0015);
    expect(Math.abs(fibreBack(sigma) - back)).toBeLessThan(0.0012);
  }
});
it('retrouve sans réglage la couleur de masse publiée par Chiang', () => {
  for (const sigma of [0.01, 0.03, 0.1, 0.3])
    expect(Math.abs(Math.log(volumeColour(sigma) / chiang(sigma)))).toBeLessThan(0.25);
});
it("conserve l'énergie de la fibre et décroît avec l'absorption", () => {
  for (const { sigma } of fit.table) expect(fibreForward(sigma) + fibreBack(sigma)).toBeLessThanOrEqual(1.002);
  for (let i = 1; i < fit.table.length; i++)
    expect(volumeBackScattering(fit.table[i]!.sigma)).toBeLessThanOrEqual(
      volumeBackScattering(fit.table[i - 1]!.sigma),
    );
});
it('couvre chaque teinte, garde leur ordre de clarté et sort le blond du kaki', () => {
  const colour = (id: keyof typeof HAIR_TINTS_V10) => {
    const { eumelanin, pheomelanin } = HAIR_TINTS_V10[id];
    return melaninAbsorption(eumelanin, pheomelanin).map(volumeColour) as [number, number, number];
  };
  expect(Object.keys(HAIR_TINTS_V10).sort()).toEqual(HAIR_TINTS.map(t => t.id).sort());
  const luminance = (id: keyof typeof HAIR_TINTS_V10) => {
    const [r, g, b] = colour(id);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  expect(luminance('platinum')).toBeGreaterThan(luminance('blond'));
  expect(luminance('blond')).toBeGreaterThan(luminance('chestnut'));
  expect(luminance('chestnut')).toBeGreaterThan(luminance('brown'));
  expect(luminance('brown')).toBeGreaterThan(luminance('black'));
  // v9 rendait 0,76 de vert pour 1 de rouge en blond.
  const [r, g] = colour('blond');
  expect(g / r).toBeLessThan(0.72);
});
