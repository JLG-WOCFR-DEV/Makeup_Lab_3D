import { describe, expect, it } from 'vitest';
import { FACE_MOTION_CHANNELS, FACE_SMILE, FaceMotionDirector, type FaceMotionInput } from '../apps/web-studio/src/face-motion';

const at = (id: typeof FACE_MOTION_CHANNELS[number]) => FACE_MOTION_CHANNELS.indexOf(id);
const LIVE: FaceMotionInput = { live: true, intensity: 1, pose: null, holdEyes: false, holdMouth: false };
const run = (director: FaceMotionDirector, seconds: number, input: FaceMotionInput = LIVE) => {
  for (let t = 0; t < seconds; t += 1 / 60) director.step(1 / 60, input);
  return director.weights;
};

describe('face-smile-v1 : grand sourire à la demande', () => {
  it('la micro-vie ne déclenche jamais le grand sourire', () => {
    const director = new FaceMotionDirector(7);
    let peak = 0;
    for (let t = 0; t < 120; t += 1 / 60) peak = Math.max(peak, director.step(1 / 60, LIVE)[at('broadSmile')]!);
    expect(peak).toBe(0);
  });
  it('les seize canaux v1 ne dépendent pas du sourire tant qu’il est absent', () => {
    const a = new FaceMotionDirector(11), b = new FaceMotionDirector(11);
    for (let i = 0; i < 3000; i++) {
      const wa = a.step(1 / 60, LIVE), wb = b.step(1 / 60, { ...LIVE, smile: false });
      expect(Array.from(wa)).toEqual(Array.from(wb));
    }
  });
  it('un sourire joué monte, tient, puis revient exactement à zéro', () => {
    const director = new FaceMotionDirector(3);
    director.playSmile();
    expect(run(director, .8)[at('broadSmile')]).toBeGreaterThan(.95);
    expect(run(director, FACE_SMILE.hold - .8 - .05)[at('broadSmile')]).toBeGreaterThan(.99);
    expect(run(director, 2)[at('broadSmile')]).toBe(0);
    expect(director.smiling).toBe(false);
  });
  it('efface le petit sourire et la moue, lève les joues', () => {
    const plain = new FaceMotionDirector(5), smiling = new FaceMotionDirector(5);
    run(plain, 3); smiling.playLips(); run(smiling, .2, { ...LIVE, smile: true }); run(smiling, 2.8, { ...LIVE, smile: true });
    const w = smiling.weights;
    expect(w[at('broadSmile')]).toBeGreaterThan(.99);
    expect(w[at('softSmile')]).toBeLessThan(.002);
    expect(w[at('lipsPout')]).toBeLessThan(.002);
    expect(w[at('softSquint')]! - plain.weights[at('softSquint')]!).toBeCloseTo(FACE_SMILE.squint, 2);
  });
  it('maintenu, il reste ; sous le pinceau, la bouche ne bouge plus', () => {
    const director = new FaceMotionDirector(9);
    expect(run(director, 6, { ...LIVE, smile: true })[at('broadSmile')]).toBeGreaterThan(.99);
    const before = director.weights[at('broadSmile')];
    expect(run(director, 2, { ...LIVE, holdMouth: true })[at('broadSmile')]).toBe(before);
    expect(run(director, 2)[at('broadSmile')]).toBe(0);
  });
  it('la moue interrompt un sourire joué et rest() rend le neutre', () => {
    const director = new FaceMotionDirector(2);
    director.playSmile(); run(director, .5); director.playLips();
    expect(run(director, 1.5)[at('broadSmile')]).toBeLessThan(.002);
    director.playSmile(); run(director, .5);
    expect(Array.from(director.rest()).every(value => value === 0)).toBe(true);
    expect(director.smiling).toBe(false);
  });
});
