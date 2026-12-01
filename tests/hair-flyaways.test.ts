import { expect, it } from 'vitest';
import {
  HAIR_SHADING_V14,
  hasBlenderHairColor,
  hasThinnedFlyaways,
  hasVolumetricHair,
  thinnedFlyaway,
} from '../apps/web-studio/src/hair-shading';

it('v14 retire deux frisottis décollés sur trois, sans toucher aux fibres proches des cartes', () => {
  const { liftSeed, keepEvery } = HAIR_SHADING_V14.flyaways;
  let near = 0,
    far = 0,
    kept = 0;
  for (let k = 0; k <= 65535; k++) {
    const seed = k / 65535;
    if (k < Math.round(liftSeed * 65535)) {
      if (thinnedFlyaway(seed)) near++;
      continue;
    }
    far++;
    if (!thinnedFlyaway(seed)) kept++;
  }
  expect(near).toBe(0);
  expect(Math.abs(kept / far - 1 / keepEvery)).toBeLessThan(1e-3);
});
it('la règle est exacte sur la graine quantifiée du tube et stable d’un appel à l’autre', () => {
  for (const k of [36044, 36045, 36046, 65535]) expect(thinnedFlyaway(k / 65535)).toBe(thinnedFlyaway(k / 65535));
  expect(thinnedFlyaway(36045 / 65535)).toBe(36045 % 3 !== 0);
});
it('v14 garde la lumière volumique, la couleur façon Blender et seul retire les frisottis', () => {
  expect(hasVolumetricHair('hair-shading-v14')).toBe(true);
  expect(hasBlenderHairColor('hair-shading-v14')).toBe(true);
  expect(hasBlenderHairColor('hair-shading-v12')).toBe(false);
  expect(hasThinnedFlyaways('hair-shading-v14')).toBe(true);
  expect(hasThinnedFlyaways('hair-shading-v15')).toBe(true);
  expect(hasThinnedFlyaways('hair-shading-v13')).toBe(false);
});
