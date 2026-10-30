import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { landmarkUV, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { SKIN_TYPE, SKIN_TYPES, isSkinType, tZoneMask } from '../apps/web-studio/src/skin-type';

const face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
const size = SKIN_TYPE.tZone.size, mask = tZoneMask(face, size);
/** Mask weight at a landmark, rows from the top like the studio textures. */
const at = (id: number) => {
  const { u, v } = landmarkUV(face, id);
  return mask[Math.min(size - 1, Math.floor((1 - v) * size)) * size + Math.min(size - 1, Math.floor(u * size))]! / 255;
};

it('couvre front, nez et menton, pas les joues ni les yeux', () => {
  // Mid forehead, nose bridge and tip, chin.
  for (const id of [151, 168, 1, 199]) expect(at(id)).toBeGreaterThan(.9);
  // Cheeks, outer eye corners, mouth corners.
  for (const id of [117, 346, 33, 263, 61, 291]) expect(at(id)).toBeLessThan(.1);
});

it('« Normale » ne change rien et chaque type reste dans des bornes visuelles', () => {
  expect(SKIN_TYPES.map(entry => entry.id).sort()).toEqual(Object.keys(SKIN_TYPE.types).sort());
  expect(isSkinType('normal')).toBe(true);
  expect(isSkinType('greasy')).toBe(false);
  const normal = SKIN_TYPE.types.normal;
  expect([...normal.roughness, ...normal.specular, ...normal.pores, normal.relief, normal.fuzz].every(value => value === 1)).toBe(true);
  for (const values of Object.values(SKIN_TYPE.types)) {
    const factors = [...values.roughness, ...values.specular, ...values.pores, values.relief, values.fuzz];
    expect(Math.min(...factors)).toBeGreaterThanOrEqual(.5);
    expect(Math.max(...factors)).toBeLessThanOrEqual(1.5);
  }
  // Oily and combination skins shine more on the T-zone than elsewhere.
  for (const type of ['oily', 'combination'] as const) expect(SKIN_TYPE.types[type].roughness[1]).toBeLessThan(SKIN_TYPE.types[type].roughness[0]);
});
