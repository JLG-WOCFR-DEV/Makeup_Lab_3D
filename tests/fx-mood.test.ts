import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyFxMood,
  FX_MOOD,
  FX_MOOD_GLINT,
  fxMood,
  fxMoodAt,
  type FxMoodTarget,
} from '../apps/web-studio/src/fx-mood';

const luminance = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

describe('fx-mood-v1', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passe d’argent à rose puis ambre sans changer la luminance', () => {
    expect(fxMoodAt(0).label).toBe('Argent');
    expect(fxMoodAt(0.5).label).toBe('Rose');
    expect(fxMoodAt(1).label).toBe('Ambre');
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const mood = fxMoodAt(t);
      expect(luminance(mood.light)).toBeCloseTo(1, 12);
      expect(luminance(mood.glint)).toBeCloseTo(1, 12);
      expect(mood.stops).toHaveLength(3);
      for (const hex of [...mood.stops, ...mood.bokeh]) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    // Rose : rouge au-dessus du vert ; ambre : bleu sous le vert ; argent : bleu au-dessus du rouge.
    expect(fxMoodAt(0).glint[2]).toBeGreaterThan(fxMoodAt(0).glint[0]);
    expect(fxMoodAt(0.5).glint[0]).toBeGreaterThan(fxMoodAt(0.5).glint[1]);
    expect(fxMoodAt(1).glint[2]).toBeLessThan(fxMoodAt(1).glint[1]);
    expect(fxMoodAt(-1)).toEqual(fxMoodAt(0));
    expect(fxMoodAt(2)).toEqual(fxMoodAt(1));
  });

  it('est continue aux arrêts', () => {
    const before = fxMoodAt(0.5 - 1e-9),
      after = fxMoodAt(0.5 + 1e-9);
    for (let i = 0; i < 3; i++) {
      expect(before.light[i]).toBeCloseTo(after.light[i]!, 6);
      expect(before.glint[i]).toBeCloseTo(after.glint[i]!, 6);
    }
    expect(before.stops).toEqual(after.stops);
  });

  it('pose puis retire l’ambiance sur le studio, avec une nouvelle texture de décor sur la même toile', () => {
    const drawn: string[] = [];
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          createLinearGradient: () => ({ addColorStop: (_: number, c: string) => drawn.push(c) }),
          createRadialGradient: () => ({ addColorStop: () => {} }),
          fillRect: () => {},
          beginPath: () => {},
          arc: () => {},
          fill: () => {},
        }),
      }),
    });
    const calls: Parameters<FxMoodTarget['setFxMood']>[0][] = [];
    const target: FxMoodTarget = { setFxMood: mood => void calls.push(mood) };
    applyFxMood(target, 0.5);
    applyFxMood(target, 1);
    const [rose, amber] = calls;
    expect(rose!.backdrop).not.toBe(amber!.backdrop);
    expect(rose!.backdrop.image).toBe(amber!.backdrop.image);
    expect(rose!.blur).toBe(FX_MOOD.blur);
    expect(amber!.light).toEqual(fxMoodAt(1).light);
    expect(FX_MOOD_GLINT.value.toArray()).toEqual([...fxMoodAt(1).glint]);
    expect(fxMood()).toBe(1);
    expect(drawn).toContain(FX_MOOD.stops[1]!.stops[0]);
    applyFxMood(target, null);
    expect(calls.at(-1)).toBeNull();
    expect(fxMood()).toBeNull();
    expect(FX_MOOD_GLINT.value.toArray()).toEqual([1, 1, 1]);
  });
});
