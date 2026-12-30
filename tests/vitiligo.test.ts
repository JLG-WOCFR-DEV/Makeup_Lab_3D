import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { freckleSkinMask } from '../apps/web-studio/src/freckles';
import {
  DEFAULT_VITILIGO,
  VITILIGO,
  vitiligoField,
  vitiligoInside,
  vitiligoMask,
  vitiligoSettings,
  vitiligoThreshold,
} from '../apps/web-studio/src/vitiligo';
import { GRAPHICS, GRAPHICS_LEVELS, graphicsProfile, isGraphicsLevel } from '../apps/web-studio/src/graphics-quality';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const mask = freckleSkinMask(face),
  inside = vitiligoInside(mask);
const on = { ...DEFAULT_VITILIGO, enabled: true };
const area = (plaques: Uint8Array) => {
  let sum = 0;
  for (const value of plaques) sum += value;
  return sum / (255 * plaques.length);
};

describe('skin-vitiligo-v1', () => {
  it('borne les préférences et garde le vitiligo désactivé par défaut', () => {
    expect(vitiligoSettings()).toEqual(DEFAULT_VITILIGO);
    expect(DEFAULT_VITILIGO.enabled).toBe(false);
    expect(
      vitiligoSettings({ enabled: true, coverage: 4, intensity: -1, softness: NaN, symmetry: 'x', seed: 1e9 }),
    ).toEqual({
      enabled: true,
      coverage: 1,
      intensity: 0,
      softness: DEFAULT_VITILIGO.softness,
      symmetry: DEFAULT_VITILIGO.symmetry,
      seed: VITILIGO.maxSeed,
    });
  });
  it('donne un motif déterministe, qui change avec la disposition', () => {
    const field = vitiligoField(on, inside);
    expect(sameBits(field, vitiligoField(on, inside))).toBe(true);
    expect(sameBits(vitiligoMask(on, field, mask), vitiligoMask(on, field, mask))).toBe(true);
    expect(sameBits(field, vitiligoField({ ...on, seed: on.seed + 1 }, inside))).toBe(false);
  });
  it('agrandit les plages avec l’étendue, sans jamais en retirer', () => {
    const field = vitiligoField(on, inside);
    const levels = [0, 0.25, 0.5, 0.75, 1].map(coverage => vitiligoMask({ ...on, coverage }, field, mask));
    let shrunk = 0;
    for (let level = 1; level < levels.length; level++)
      for (let i = 0; i < levels[level]!.length; i++) if (levels[level]![i]! < levels[level - 1]![i]!) shrunk++;
    expect(shrunk).toBe(0);
    const areas = levels.map(area);
    expect(areas[0]).toBeLessThan(0.02);
    // Étendue par défaut : des plages nettes, sans couvrir le visage.
    expect(areas[1]).toBeGreaterThan(0.005);
    expect(areas[2]).toBeLessThan(0.5);
    expect(areas[4]).toBeGreaterThan(areas[2]! + 0.02);
    expect(vitiligoThreshold(1, field)).toBeLessThan(vitiligoThreshold(0, field));
  });
  it('épargne les lèvres, les ouvertures et tout ce qui est hors de la peau maquillable', () => {
    const plaques = vitiligoMask({ ...on, coverage: 1, softness: 1 }, vitiligoField(on, inside), mask);
    let outside = 0,
      lips = 0,
      skin = 0;
    for (let i = 0; i < mask.length; i++) {
      const code = mask[i];
      if (code === 0 && plaques[i]! > 128) outside++;
      if ((code === 3 || code === 4) && plaques[i]! > 128) lips++;
      if (code === 7 && plaques[i]! > 128) skin++;
    }
    expect(outside).toBe(0);
    expect(lips).toBe(0);
    expect(skin).toBeGreaterThan(1000);
  });
  it('rapproche les deux côtés du visage quand la symétrie monte', () => {
    const n = VITILIGO.field;
    const asymmetry = (symmetry: number) => {
      const field = vitiligoField({ ...on, symmetry }, inside);
      let sum = 0;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n / 2; x++) sum += Math.abs(field[y * n + x]! - field[y * n + n - 1 - x]!);
      return sum;
    };
    expect(asymmetry(1)).toBeLessThan(asymmetry(0.5));
    expect(asymmetry(0.5)).toBeLessThan(asymmetry(0));
  });
});

describe('graphics-quality-v1', () => {
  it('garde le rendu historique au niveau élevé et par défaut', () => {
    expect(graphicsProfile()).toEqual(GRAPHICS.high);
    expect(GRAPHICS.high).toEqual({
      pixelRatio: 1.5,
      fibres: 1,
      ambientOcclusion: true,
      skinShading: true,
      shadowMapSize: 2048,
      antialias: true,
    });
  });
  it('ne fait que réduire en descendant de niveau', () => {
    const [low, medium, high] = GRAPHICS_LEVELS.filter(level => level.id !== 'auto').map(level => GRAPHICS[level.id]);
    expect(low!.pixelRatio).toBeLessThan(medium!.pixelRatio);
    expect(medium!.pixelRatio).toBeLessThan(high!.pixelRatio);
    expect(low!.fibres).toBeLessThan(medium!.fibres);
    expect(medium!.fibres).toBeLessThan(high!.fibres);
    expect(low!.shadowMapSize).toBeLessThan(medium!.shadowMapSize);
    expect(medium!.shadowMapSize).toBeLessThan(high!.shadowMapSize);
    expect(low!.antialias).toBe(false);
    expect(high!.antialias).toBe(true);
    expect(isGraphicsLevel('medium')).toBe(true);
    expect(isGraphicsLevel('ultra')).toBe(false);
  });
});
