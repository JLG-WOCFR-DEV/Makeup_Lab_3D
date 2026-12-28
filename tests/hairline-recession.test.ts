import { describe, expect, it } from 'vitest';
import {
  HAIRLINE_DEFAULTS,
  HAIRLINE_PRESETS,
  HAIRLINE_RECESSION,
  evaluateHairlineMask,
  isDefaultHairline,
  measureHairlineProfile,
  normalizeHairlineSettings,
  recessionDepthMm,
} from '../apps/web-studio/src/hairline-recession';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';

/** Calotte synthétique de racines couvrant tout le front, les tempes et la nuque. */
function scalpCap() {
  const starts = [0],
    points: number[] = [],
    r = 0.092;
  for (let ai = -32; ai <= 32; ai++) {
    const az = (ai / 32) * Math.PI;
    for (let pi = 2; pi <= 18; pi++) {
      const polar = (pi / 18) * 1.15;
      const x = HEAD_CENTRE.x + Math.sin(polar) * Math.sin(az) * r,
        y = HEAD_CENTRE.y + Math.cos(polar) * r,
        z = HEAD_CENTRE.z + Math.sin(polar) * Math.cos(az) * r;
      points.push(x, y, z, x, y - 0.04, z);
      starts.push(starts.at(-1)! + 2);
    }
  }
  return { count: starts.length - 1, starts: Uint32Array.from(starts), points: Float32Array.from(points) };
}

describe('hairline-recession-v1', () => {
  it('retourne null aux réglages d’origine (aucune mèche retirée)', () => {
    expect(HAIRLINE_RECESSION.model).toBe('hairline-recession-v1');
    expect(isDefaultHairline(HAIRLINE_DEFAULTS)).toBe(true);
    const profile = measureHairlineProfile(scalpCap());
    expect(evaluateHairlineMask(profile, HAIRLINE_DEFAULTS)).toBeNull();
  });

  it('recule symétriquement ou asymétriquement le front et chaque tempe, sans toucher la nuque', () => {
    const profile = measureHairlineProfile(scalpCap());
    // Forme en M : tempes reculées, centre du front presque intact.
    const mShape = HAIRLINE_PRESETS.find(p => p.id === 'm-shape')!.settings;
    expect(recessionDepthMm(0.6, mShape)).toBeGreaterThan(recessionDepthMm(0, mShape) + 10);
    expect(recessionDepthMm(-0.6, mShape)).toBeCloseTo(recessionDepthMm(0.6, mShape), 5);
    expect(recessionDepthMm(Math.PI, mShape)).toBe(0);

    // Asymétrie tempe gauche seule : seules les mèches à azimut > 0 reculent.
    const leftOnly = normalizeHairlineSettings({ leftTempleMm: 22, softEdgeMm: 0 });
    const mask = evaluateHairlineMask(profile, leftOnly)!;
    let droppedLeft = 0,
      droppedRight = 0,
      droppedNape = 0;
    for (let i = 0; i < profile.count; i++) {
      if (mask[i]) continue;
      if (Math.abs(profile.azimuth[i]!) > 1.5) droppedNape++;
      else if (profile.azimuth[i]! > 0.1) droppedLeft++;
      else if (profile.azimuth[i]! < -0.1) droppedRight++;
    }
    expect(droppedLeft).toBeGreaterThan(15);
    expect(droppedRight).toBe(0);
    expect(droppedNape).toBe(0);
  });

  it('adoucit progressivement la lisière avec softEdgeMm et applique la densité globale', () => {
    const profile = measureHairlineProfile(scalpCap());
    const half = evaluateHairlineMask(profile, normalizeHairlineSettings({ density: 50 }))!;
    const keptShare = half.reduce((sum, v) => sum + v, 0) / half.length;
    expect(keptShare).toBeGreaterThan(0.42);
    expect(keptShare).toBeLessThan(0.58);

    const crisp = evaluateHairlineMask(profile, normalizeHairlineSettings({ frontMm: 15, softEdgeMm: 0 }))!;
    const soft = evaluateHairlineMask(profile, normalizeHairlineSettings({ frontMm: 15, softEdgeMm: 10 }))!;
    let diffs = 0;
    for (let i = 0; i < crisp.length; i++) if (crisp[i] !== soft[i]) diffs++;
    expect(diffs).toBeGreaterThan(0);
  });
});
