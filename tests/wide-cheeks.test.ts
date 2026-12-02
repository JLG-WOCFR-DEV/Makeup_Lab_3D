import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, canAllocateLayers, createStudyLook, skinApplicationProduct } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import {
  WIDE_CHEEKS,
  buildMask,
  landmarkUV,
  parseCanonicalOBJ,
  regionAt,
  regionCode,
} from '../packages/face-canonical/src/model';
import { densityResolution } from '../packages/paint-engine/src/density';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const old = buildMask(face, 512, 'p1-regions-v4'),
  wide = buildMask(face, 512, 'p1-regions-v5');
const count = (mask: Uint8Array, region: Parameters<typeof regionCode>[0]) => {
  let n = 0;
  for (const code of mask) if (code === regionCode(region)) n++;
  return n;
};
const blush = CATALOG.entries.find(entry => entry.product.id === 'blush-rose')!.product;

describe('joues élargies', () => {
  it('couvrent au moins cinq fois l’ancienne joue, et la contiennent presque toute', () => {
    for (const region of ['rightCheek', 'leftCheek'] as const) {
      expect(count(wide, region)).toBeGreaterThan(count(old, region) * 5);
      let kept = 0;
      for (let i = 0; i < old.length; i++) if (old[i] === regionCode(region) && wide[i] === regionCode(region)) kept++;
      expect(kept / count(old, region)).toBeGreaterThan(0.98);
    }
  });
  it('ne prennent rien aux lèvres, aux paupières, aux sourcils, aux cils ni au cou', () => {
    for (const region of [
      'upperLip',
      'lowerLip',
      'rightEyelid',
      'leftEyelid',
      'rightEyebrow',
      'leftEyebrow',
      'neck',
      'rightEyelashes',
      'leftEyelashes',
    ] as const)
      expect(count(wide, region), region).toBe(count(old, region));
  });
  it('gardent la joue pour chaque repère de leur bord intérieur', () => {
    const inside = { u: 0, v: 0 },
      ids = WIDE_CHEEKS.rightCheek;
    for (const id of ids) {
      const point = landmarkUV(face, id);
      inside.u += point.u / ids.length;
      inside.v += point.v / ids.length;
    }
    expect(regionAt(face, inside, 'p1-regions-v5')).toBe('rightCheek');
    expect(regionAt(face, inside, 'p1-regions-v4')).not.toBe('leftCheek');
  });
  it('sont réservées aux nouvelles études libres, sans changer les études existantes', () => {
    const study = createStudyLook([skinApplicationProduct(blush)]);
    expect(study.atlas.regionMaskVersion).toBe('p1-regions-v5');
    expect('atlasDensity' in study && study.atlasDensity.model).toBe('atlas-density-v4');
    expect(densityResolution(study, 1024, 'rightCheek')).toBe(768);
    expect(canAllocateLayers(study)).toBe(true);
    expect(parseLook(JSON.stringify(study)).atlas.regionMaskVersion).toBe('p1-regions-v5');
    const previous = {
      ...structuredClone(study),
      atlas: { ...study.atlas, regionMaskVersion: 'p1-regions-v4' },
      atlasDensity: { model: 'atlas-density-v3' },
    };
    expect(parseLook(JSON.stringify(previous)).atlas.regionMaskVersion).toBe('p1-regions-v4');
    expect(createStudyLook([blush]).atlas.regionMaskVersion).toBe('p0-polygons-v1');
    expect(() =>
      parseLook(
        JSON.stringify({ ...structuredClone(study), atlas: { ...study.atlas, regionMaskVersion: 'p1-regions-v4' } }),
      ),
    ).toThrow();
  });
});
