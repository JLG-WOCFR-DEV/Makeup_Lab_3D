import { describe, expect, it } from 'vitest';
import { creativeEntry } from '../packages/domain/src/creative-catalog';
import {
  DUOCHROME_GLOSS,
  duochromeGlossColour,
  duochromeGlossWeight,
  duochromeShiftColor,
  fxProfile,
} from '../packages/paint-engine/src/makeup-fx';

describe('duochrome-gloss-v1', () => {
  it('suit Schlick : faible de face, fort aux angles rasants, nul sans duochrome', () => {
    const { f0, gain } = DUOCHROME_GLOSS;
    expect(duochromeGlossWeight(1, 0.6)).toBeCloseTo(f0 * 0.6 * gain, 12);
    expect(duochromeGlossWeight(0, 0.6)).toBeCloseTo(0.6 * gain, 12);
    let previous = 0;
    for (let nv = 1; nv >= 0; nv -= 0.05) {
      const weight = duochromeGlossWeight(nv, 0.6);
      expect(weight).toBeGreaterThanOrEqual(previous);
      previous = weight;
    }
    expect(duochromeGlossWeight(0.4, 0)).toBe(0);
  });

  it('colore le reflet par la teinte décalée et une irisation qui tourne avec l’angle', () => {
    const shift = [0.2, 0.35, 0.9];
    const front = duochromeGlossColour(shift, 1),
      side = duochromeGlossColour(shift, 0.7);
    expect(front).not.toEqual(side);
    // Jamais de vert dominant de face à mi-profil : le vert reste sous le bleu entre N·V = 0,4 et 1.
    for (let nv = 0.4; nv <= 1; nv += 0.05) {
      const colour = duochromeGlossColour(shift, nv);
      expect(colour[1], `N·V ${nv.toFixed(2)}`).toBeLessThan(colour[2]);
    }
    // De face, la teinte décalée (bleue) et le violet de l'irisation dominent.
    expect(front[2]).toBeGreaterThan(front[0]);
    expect(front[0]).toBeGreaterThan(front[1]);
    for (const channel of [...front, ...side]) expect(channel).toBeGreaterThan(0);
  });

  it('ajoute au catalogue FX un highlighter glass irisé lilas qui vire au bleu', () => {
    const entry = creativeEntry('highlighter-glass-irise')!;
    expect(entry.product.family).toBe('cream');
    expect(entry.finish).toBe('shiny');
    const profile = fxProfile(entry.product);
    expect(profile.strength).toBe(0.8);
    expect(profile.glitter).toBe(0);
    const shifted = duochromeShiftColor(entry.product.parameters.opticalTintLinear, -70);
    expect(profile.shift).toEqual(shifted);
    // Lilas de face, bleu en biais : le bleu passe devant le rouge.
    expect(shifted[2] - shifted[0]).toBeGreaterThan(
      entry.product.parameters.opticalTintLinear[2]! - entry.product.parameters.opticalTintLinear[0]!,
    );
  });
});
