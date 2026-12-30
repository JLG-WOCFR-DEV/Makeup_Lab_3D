import { describe, expect, it } from 'vitest';
import {
  EYE_PUPIL,
  MOOD_LUX,
  PupilReflex,
  SCENE_LUX,
  drawnPupil,
  eyeLux,
  pupilDiameter,
  pupilSource,
  type EyeLightState,
} from '../apps/web-studio/src/eye-pupil';
import {
  LIGHTING_PRESETS,
  NO_TOUCH,
  lightingPreset,
  onlySources,
  type LightingPreset,
} from '../apps/web-studio/src/lighting';
import { moodRig } from '../apps/web-studio/src/fx-mood';

const state = (id: LightingPreset, patch: Partial<EyeLightState> = {}): EyeLightState => ({
  lit: lightingPreset(id),
  preset: lightingPreset(id),
  mood: false,
  toward: null,
  touch: NO_TOUCH,
  ...patch,
});
const FACES = ['makeup-neutral', 'ada', 'aera', 'aoi', 'asha', 'lani', 'tuya', 'vivian', 'zuri'];

describe('eye-pupil-v1', () => {
  it('donne à chaque ambiance intacte son éclairement exact', () => {
    for (const { id } of LIGHTING_PRESETS) expect(eyeLux(state(id))).toBe(SCENE_LUX[id]);
    expect(eyeLux(state('neutral', { lit: moodRig(0.4), mood: true }))).toBe(MOOD_LUX);
  });
  it('se resserre du noir au plein soleil, dans les bornes humaines', () => {
    const diameters = [1, 5, 40, 500, 8000, 60000].map(pupilDiameter);
    for (let i = 1; i < diameters.length; i++) expect(diameters[i]).toBeLessThan(diameters[i - 1]!);
    expect(diameters[5]).toBeGreaterThanOrEqual(EYE_PUPIL.least);
    expect(pupilDiameter(0)).toBe(EYE_PUPIL.most);
    expect(pupilDiameter(SCENE_LUX.evening) - pupilDiameter(SCENE_LUX.sun)).toBeGreaterThan(1.5);
  });
  it('ignore les expositions du préréglage et de la caméra', () => {
    for (const { id } of LIGHTING_PRESETS) {
      const preset = { ...lightingPreset(id), exposureEV: 3 };
      expect(eyeLux(state(id, { lit: preset }))).toBe(SCENE_LUX[id]);
    }
  });
  it('suit ce que l’utilisateur change : orientation, source seule, débouchage', () => {
    const own = SCENE_LUX.softbox,
      softbox = lightingPreset('softbox');
    expect(eyeLux(state('softbox', { toward: [0, 0, 1] }))).toBeGreaterThan(own);
    expect(eyeLux(state('softbox', { toward: [0, 0.2, -1] }))).toBeLessThan(own);
    expect(eyeLux(state('softbox', { lit: onlySources(softbox, { without: 0 }) }))).toBeLessThan(own);
    expect(eyeLux(state('softbox', { touch: { softness: 0, fill: 1 } }))).toBeGreaterThan(own);
  });
  it('fixe le bord de l’iris et garde l’ordre des fibres', () => {
    for (const face of FACES)
      for (const mm of [EYE_PUPIL.least, 3, 4, 5, EYE_PUPIL.most]) {
        const drawn = drawnPupil(face),
          radius = (mm / 2) * EYE_PUPIL.uvPerMm;
        expect(radius).toBeLessThan(EYE_PUPIL.outerUV);
        expect(pupilSource(radius, radius, drawn)).toBeCloseTo(drawn, 12);
        for (const r of [EYE_PUPIL.outerUV, 0.14, 0.17, 0.4]) expect(pupilSource(r, radius, drawn)).toBe(r);
        let before = 0;
        for (let r = 0.001; r < 0.15; r += 0.001) {
          const at = pupilSource(r, radius, drawn);
          expect(at).toBeGreaterThan(before);
          before = at;
        }
      }
  });
  it('attend le délai du réflexe, se ferme plus vite qu’elle ne s’ouvre et s’arrête exactement', () => {
    const run = (from: number, to: number) => {
      const reflex = new PupilReflex(from);
      reflex.aim(to);
      let frames = 0,
        still = 0,
        last = reflex.diameter;
      while (reflex.step(1 / 60) && frames < 2000) {
        frames++;
        if (reflex.diameter === last && !(frames > 60)) still++;
        const forward = to > from ? last - reflex.diameter : reflex.diameter - last;
        expect(forward).toBeGreaterThanOrEqual(0);
        last = reflex.diameter;
      }
      expect(reflex.diameter).toBe(pupilDiameter(to));
      return { seconds: frames / 60, still: still / 60 };
    };
    const closing = run(SCENE_LUX.evening, SCENE_LUX.sun),
      opening = run(SCENE_LUX.sun, SCENE_LUX.evening);
    expect(closing.still).toBeGreaterThan(0.15);
    expect(closing.seconds).toBeGreaterThan(1);
    expect(opening.seconds).toBeGreaterThan(closing.seconds * 2);
  });
});
