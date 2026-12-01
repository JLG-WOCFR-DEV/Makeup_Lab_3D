import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import {
  DEFAULT_FRECKLES,
  FRECKLES,
  frecklePixels,
  freckleSettings,
  freckleSkinMask,
} from '../apps/web-studio/src/freckles';
import { preferredFreckles, rememberFreckles } from '../apps/web-studio/src/render-preferences';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const mask = freckleSkinMask(face);
afterEach(() => vi.unstubAllGlobals());

describe('skin-freckles-v1', () => {
  it('ne change pas la peau par défaut et borne les préférences invalides', () => {
    expect(freckleSettings()).toEqual(DEFAULT_FRECKLES);
    expect(
      freckleSettings({
        enabled: 'yes',
        density: NaN,
        intensity: Infinity,
        size: 8,
        spread: -1,
        tint: 'pink',
        seed: 1e9,
      }),
    ).toEqual({ ...DEFAULT_FRECKLES, size: 1, spread: 0, seed: FRECKLES.maxSeed });
  });
  it('mémorise les réglages et supporte un stockage absent ou corrompu', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
    const settings = { ...DEFAULT_FRECKLES, enabled: true, seed: 42, density: 0.81 };
    rememberFreckles(settings);
    expect(preferredFreckles()).toEqual(settings);
    data.set('makeup-lab.freckles.v1', '{invalid');
    expect(preferredFreckles()).toEqual(DEFAULT_FRECKLES);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(preferredFreckles()).toEqual(DEFAULT_FRECKLES);
    expect(() => rememberFreckles(settings)).not.toThrow();
  });
  it('reproduit le motif et ajoute des taches sans déplacer les précédentes', () => {
    const uv = face.uv.slice(),
      low = frecklePixels({ ...DEFAULT_FRECKLES, density: 0.25 }, mask);
    const repeat = frecklePixels({ ...DEFAULT_FRECKLES, density: 0.25 }, mask);
    const high = frecklePixels({ ...DEFAULT_FRECKLES, density: 0.8 }, mask);
    let removed = 0,
      added = 0;
    for (let i = 0; i < low.length; i += 4) {
      if (high[i]! < low[i]!) removed++;
      if (high[i]! > low[i]!) added++;
    }
    expect(sameBits(low, repeat)).toBe(true);
    expect(removed).toBe(0);
    expect(added).toBeGreaterThan(1000);
    expect(sameBits(face.uv, uv)).toBe(true);
    expect(sameBits(low, frecklePixels({ ...DEFAULT_FRECKLES, density: 0.25, seed: 42 }, mask))).toBe(false);
  });
  it('exclut les lèvres, paupières, ouvertures et extérieur même au maximum', () => {
    const pixels = frecklePixels({ ...DEFAULT_FRECKLES, density: 1, spread: 1, size: 1 }, mask);
    let forbidden = 0,
      skin = 0,
      forehead = 0;
    for (let i = 0; i < mask.length; i++)
      if (pixels[i * 4]) {
        if (![1, 2, 7].includes(mask[i]!)) forbidden++;
        else skin++;
        if (Math.floor(i / FRECKLES.resolution) < FRECKLES.resolution * 0.3) forehead++;
      }
    expect(forbidden).toBe(0);
    expect(skin).toBeGreaterThan(1000);
    expect(forehead).toBeGreaterThan(100);
    expect(frecklePixels({ ...DEFAULT_FRECKLES, density: 0 }, mask).some(Boolean)).toBe(false);
  });
});
