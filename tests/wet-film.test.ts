import { describe, expect, it } from 'vitest';
import { WET_FILM, wetFilmFilterCpu } from '../apps/web-studio/src/wet-film';

describe('wet-film-v1', () => {
  it('laisse intacte la rugosité de base sans gloss (peau nue ou fini mat)', () => {
    expect(WET_FILM.model).toBe('wet-film-v1');
    for (const deriv of [0, 0.05, 0.5, 4]) {
      const out = wetFilmFilterCpu(0, deriv);
      expect(out.roughness).toBeCloseTo(WET_FILM.baseRoughness, 7);
      expect(out.blur).toBe(0);
    }
  });

  it('élargit de façon monotone la rugosité GGX et le lissage normal lorsque la courbure écran augmente sous gloss', () => {
    const flat = wetFilmFilterCpu(0.8, 0),
      mild = wetFilmFilterCpu(0.8, 0.08),
      curved = wetFilmFilterCpu(0.8, 0.5),
      extreme = wetFilmFilterCpu(0.8, 10);
    expect(flat.roughness).toBeCloseTo(WET_FILM.baseRoughness, 7);
    expect(flat.blur).toBe(0);
    expect(mild.roughness).toBeGreaterThan(flat.roughness);
    expect(curved.roughness).toBeGreaterThan(mild.roughness);
    expect(extreme.roughness).toBeGreaterThanOrEqual(curved.roughness);
    // Plafond borné : même sur une silhouette extrême, le vernis reste cohérent (< 0,60).
    expect(extreme.roughness).toBeLessThan(0.6);
    expect(extreme.blur).toBeCloseTo(WET_FILM.maxBlur, 6);
  });
});
