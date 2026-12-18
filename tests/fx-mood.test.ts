import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyFxMood,
  FX_MOOD,
  FX_MOOD_GLINT,
  fxMood,
  fxMoodAt,
  MOOD_RIG,
  moodRig,
  subscribeFxMood,
  type FxMoodTarget,
} from '../apps/web-studio/src/fx-mood';

const luminance = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

describe('fx-mood-v4', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passe d’argent à rose, or, bleu nuit puis rubis sans changer la luminance', () => {
    expect(FX_MOOD.model).toBe('fx-mood-v4');
    expect([0, 0.25, 0.5, 0.75, 1].map(t => fxMoodAt(t).label)).toEqual(['Argent', 'Rose', 'Or', 'Bleu nuit', 'Rubis']);
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const mood = fxMoodAt(t);
      expect(luminance(mood.light)).toBeCloseTo(1, 12);
      expect(luminance(mood.glint)).toBeCloseTo(1, 12);
      expect(luminance(mood.rim)).toBeCloseTo(1, 12);
      expect(mood.stops).toHaveLength(3);
      for (const hex of [...mood.stops, ...mood.bokeh]) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    // Argent et bleu nuit : bleu au-dessus du rouge ; rose et rubis : rouge au-dessus du vert ; or : bleu sous le vert.
    expect(fxMoodAt(0).glint[2]).toBeGreaterThan(fxMoodAt(0).glint[0]);
    expect(fxMoodAt(0.25).glint[0]).toBeGreaterThan(fxMoodAt(0.25).glint[1]);
    expect(fxMoodAt(0.5).glint[2]).toBeLessThan(fxMoodAt(0.5).glint[1]);
    expect(fxMoodAt(0.75).rim[2]).toBeGreaterThan(fxMoodAt(0.75).rim[0]);
    expect(fxMoodAt(1).rim[0]).toBeGreaterThan(fxMoodAt(1).rim[1]);
    // Décor de soirée : chaque teinte du dégradé reste sombre (canal ≤ 0x20).
    for (const stop of FX_MOOD.stops)
      for (const hex of stop.stops)
        for (const i of [1, 3, 5]) expect(parseInt(hex.slice(i, i + 2), 16)).toBeLessThanOrEqual(0x20);
    expect(fxMoodAt(-1)).toEqual(fxMoodAt(0));
    expect(fxMoodAt(2)).toEqual(fxMoodAt(1));
  });

  it('est continue aux arrêts', () => {
    for (const t of [0.25, 0.5, 0.75]) {
      const before = fxMoodAt(t - 1e-9),
        after = fxMoodAt(t + 1e-9);
      for (let i = 0; i < 3; i++) {
        expect(before.light[i]).toBeCloseTo(after.light[i]!, 6);
        expect(before.glint[i]).toBeCloseTo(after.glint[i]!, 6);
        expect(before.rim[i]).toBeCloseTo(after.rim[i]!, 6);
      }
      expect(before.stops).toEqual(after.stops);
    }
  });

  it('remplace l’éclairage par un portrait de soirée : clé de trois quarts, contre-jours teintés, sources devant', () => {
    const rig = moodRig(0.251);
    // Clé de cache au centième : le curseur ne crée pas un environnement par pixel.
    expect(rig.id).toBe('fx-mood-v4:0.25');
    expect(moodRig(0.2549).id).toBe(rig.id);
    expect(moodRig(-3).id).toBe('fx-mood-v4:0');
    expect(rig.exposureEV).toBe(MOOD_RIG.exposureEV);
    expect(rig.key.direction).toEqual([...MOOD_RIG.key.direction]);
    expect(rig.panels).toHaveLength(2 + MOOD_RIG.rims.length + MOOD_RIG.sparks.length + MOOD_RIG.tubes.length);
    const { rim, glint } = fxMoodAt(0.25);
    const rims = rig.panels.filter(panel => panel.direction[2] < 0);
    expect(rims).toHaveLength(MOOD_RIG.rims.length);
    for (const panel of rims) expect(panel.tint).toEqual([...rim]);
    const sparks = rig.panels.filter(panel => panel.shape === 'disc');
    expect(sparks).toHaveLength(MOOD_RIG.sparks.length);
    for (const panel of sparks) {
      expect(panel.tint).toEqual([...glint]);
      expect(panel.direction[2]).toBeGreaterThan(0.7);
    }
    // fx-mood-v3 : deux tubes blancs, hauts et fins, de part et d'autre de la caméra, que le film mouillé des
    // pommettes (normale à ~45° de côté) renvoie vers la caméra.
    const tubes = rig.panels.filter(panel => panel.height >= 5 * panel.width && panel.direction[2] > 0);
    expect(tubes).toHaveLength(2);
    expect(tubes.map(panel => Math.sign(panel.direction[0])).sort()).toEqual([-1, 1]);
    for (const panel of tubes) {
      expect(panel.tint).toBeUndefined();
      const [x, y, z] = panel.direction;
      expect(Math.abs(Math.atan2(Math.abs(x), z) - Math.PI / 4)).toBeLessThan(0.1);
      expect(Math.abs(y)).toBeLessThan(0.15);
    }
    // Salle presque noire : le visage n'est plus éclairé de face par les murs.
    expect(rig.room.walls).toBeLessThan(0.05);
    // fx-mood-v4 : vrai contre-jour directionnel, derrière la tête, en hauteur, teinté comme les contre-jours
    // de l'environnement (les cheveux lisent l'environnement vers la caméra et ne voyaient pas ces panneaux).
    expect(rig.back.direction).toEqual([...MOOD_RIG.back.direction]);
    expect(rig.back.direction[2]).toBeLessThan(0);
    expect(rig.back.direction[1]).toBeGreaterThan(0);
    expect(rig.back.intensity).toBe(1);
    expect(rig.back.tint).toEqual([...rim]);
    // Copie indépendante : modifier un éclairage ne touche ni les constantes ni un autre éclairage.
    rig.panels[0]!.direction[0] = 9;
    expect(MOOD_RIG.softbox.direction[0]).not.toBe(9);
    expect(moodRig(0.25).panels[0]!.direction[0]).not.toBe(9);
    rig.back.direction[0] = 9;
    expect(MOOD_RIG.back.direction[0]).not.toBe(9);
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
    let notified = 0;
    const unsubscribe = subscribeFxMood(() => notified++);
    applyFxMood(target, 0.5);
    applyFxMood(target, 1);
    expect(notified).toBe(2);
    const [rose, amber] = calls;
    expect(rose!.backdrop).not.toBe(amber!.backdrop);
    expect(rose!.backdrop.image).toBe(amber!.backdrop.image);
    expect(rose!.blur).toBe(FX_MOOD.blur);
    expect(amber!.light).toEqual(fxMoodAt(1).light);
    expect(rose!.rig).toEqual(moodRig(0.5));
    expect(amber!.rig!.id).toBe('fx-mood-v4:1');
    expect(FX_MOOD_GLINT.value.toArray()).toEqual([...fxMoodAt(1).glint]);
    expect(fxMood()).toBe(1);
    expect(drawn).toContain(FX_MOOD.stops[2]!.stops[0]);
    applyFxMood(target, null);
    expect(calls.at(-1)).toBeNull();
    expect(notified).toBe(3);
    unsubscribe();
    expect(fxMood()).toBeNull();
    expect(FX_MOOD_GLINT.value.toArray()).toEqual([1, 1, 1]);
  });
});
