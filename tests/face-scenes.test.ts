import { describe, expect, it, vi } from 'vitest';
import { FACE_CHANNELS, FaceMotionDirector, type FaceMotionInput } from '../apps/web-studio/src/face-motion';
import {
  FACE_SCENES,
  FACE_SCENE_LIST,
  FaceHold,
  FaceScene,
  REST_POSE,
  faceScene,
  sceneFrame,
} from '../apps/web-studio/src/face-scenes';

const at = (channel: (typeof FACE_CHANNELS)[number]) => FACE_CHANNELS.indexOf(channel);
const still: FaceMotionInput = {
    live: false,
    intensity: 1,
    pose: null,
    holdEyes: false,
    holdMouth: false,
    stage: true,
  },
  live: FaceMotionInput = { ...still, live: true };
const HEAD = { yaw: 0, pitch: 0 },
  DT = 1 / 60,
  RAD = Math.PI / 180;
/** Un zéro négatif de la micro-vie ne déplace rien. */
const values = (weights: Float32Array) => Array.from(weights, v => v + 0);
const run = (director: FaceMotionDirector, seconds: number, input: FaceMotionInput) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) director.step(DT, input);
  return director.weights;
};

describe('face-scenes-v1 (OP-30)', () => {
  it('fait partir les yeux avant la tête, puis garde la cible pendant qu’elle tourne', () => {
    for (const scene of FACE_SCENE_LIST)
      for (const [start, yaw, , share] of scene.looks) {
        const before = sceneFrame(scene, start - 0.01),
          jump = yaw - before.gazeYaw;
        if (Math.abs(jump) < FACE_SCENES.blinkFrom) continue;
        const eyes = sceneFrame(scene, start + FACE_SCENES.headDelay - 0.005);
        // Regard arrivé, tête encore immobile.
        expect(Math.abs(eyes.gazeYaw - yaw)).toBeLessThan(0.01);
        expect(Math.abs(eyes.headYaw - before.headYaw)).toBeLessThan(0.2);
        // Un clignement accompagne ce grand changement.
        const lids = Array.from({ length: 20 }, (_, i) => sceneFrame(scene, start + i * 0.012).lid);
        expect(Math.max(...lids)).toBeGreaterThan(0.9);
        const settled = sceneFrame(scene, start + 1);
        expect(Math.abs(settled.x * 16 + settled.headYaw - yaw)).toBeLessThan(0.01);
        expect(Math.sign(settled.headYaw || 1)).toBe(Math.sign(yaw * share || 1));
      }
    // Au miroir, la tête tourne de 14° de chaque côté et les yeux ne quittent pas le reflet.
    const mirror = faceScene('mirror');
    for (let t = 0.5; t < 5.4; t += 0.05) {
      const f = sceneFrame(mirror, t);
      expect(f.x * 16 + f.headYaw).toBeCloseTo(0, 6);
    }
  });

  it('reste dans les bornes, sans saut, et rend le visage et la tête au repos exact', () => {
    for (const spec of FACE_SCENE_LIST) {
      const director = new FaceMotionDirector(5),
        ended = vi.fn(),
        scene = new FaceScene(spec, { yaw: 0.02, pitch: -0.01 }, ended);
      director.perform(scene);
      let previous = new Float32Array(FACE_CHANNELS.length),
        head = { yaw: 0.02, pitch: -0.01 },
        turn = 0,
        smile = 0;
      for (let t = 0; t < spec.duration - DT * 2; t += DT) {
        const w = director.step(DT, still);
        for (let c = 0; c < w.length; c++) {
          expect(w[c]).toBeGreaterThanOrEqual(0);
          expect(w[c]).toBeLessThanOrEqual(1);
          // Seuls les yeux et les paupières vont vite.
          if (c > 7) expect(Math.abs(w[c]! - previous[c]!)).toBeLessThan(0.12);
        }
        previous = w.slice();
        smile = Math.max(smile, w[at('softSmile')]!);
        const next = director.stageHead!;
        // 60°/s au plus : une tête, pas un ressort.
        expect(Math.hypot(next.yaw - head.yaw, next.pitch - head.pitch) / DT / RAD).toBeLessThan(60);
        expect(Math.abs(next.yaw)).toBeLessThanOrEqual(0.36);
        expect(Math.abs(next.pitch)).toBeLessThanOrEqual(0.1);
        turn = Math.max(turn, Math.abs(next.yaw));
        head = next;
      }
      expect(smile).toBeGreaterThan(0.4);
      expect(Math.hypot(head.yaw, head.pitch) / RAD).toBeLessThan(0.1);
      run(director, 0.2, still);
      expect(ended).toHaveBeenCalledTimes(1);
      expect(director.stageHead).toBeNull();
      expect([...director.weights].every(v => v === 0)).toBe(true);
    }
  });

  it('cède au pinceau : une scène s’arrête pour de bon, une pose revient ensuite', () => {
    const director = new FaceMotionDirector(5),
      ended = vi.fn();
    director.perform(new FaceScene(faceScene('look-around'), HEAD, ended));
    run(director, 5, still);
    expect(director.weights[at('softSmile')]).toBeGreaterThan(0.8);
    run(director, 0.5, { ...still, stage: false });
    expect(ended).toHaveBeenCalledTimes(1);
    expect([...director.weights].every(v => v === 0)).toBe(true);
    run(director, 0.5, still);
    expect([...director.weights].every(v => v === 0)).toBe(true);

    const hold = new FaceHold();
    hold.set({ ...REST_POSE, smile: 0.7, gazeX: -0.5 });
    director.perform(hold);
    run(director, 2, still);
    const posed = director.weights.slice();
    expect(posed[at('softSmile')]).toBeCloseTo(0.7, 6);
    expect(posed[at('lookRight')]).toBeCloseTo(0.5, 6);
    expect(director.settled(null)).toBe(false);
    // Appui pendant la transition : la pose de travail est rendue d'un coup, exactement.
    director.settle(1e-4, { ...still, stage: undefined });
    expect(director.settled(null)).toBe(true);
    expect([...director.weights].every(v => v === 0)).toBe(true);
    expect(values(run(director, 2, still))).toEqual(values(posed));
    // Un export au repos ne perd pas la pose.
    director.rest();
    expect(values(director.step(DT, still))).toEqual(values(posed));
  });

  it('curseurs à zéro, garde la micro-vie au bit près et rend la parole', () => {
    const plain = new FaceMotionDirector(9),
      held = new FaceMotionDirector(9),
      hold = new FaceHold();
    held.perform(hold);
    const talk = { ...live, salonTalk: true };
    for (let i = 0; i < 600; i++) expect([...held.step(DT, talk)]).toEqual([...plain.step(DT, talk)]);
    hold.set({ ...REST_POSE, brows: 1 });
    run(held, 1, talk);
    expect(held.salonTalkLevel).toBe(0);
    expect(held.weights[at('browRaise')]).toBe(1);
  });

  it('sourire à dents : efface les autres gestes des lèvres à mesure qu’il monte, et eux seuls', () => {
    const lips = ['softSmile', 'jawRelax', 'lipsPress', 'lipsPout', 'lipsRub'] as const,
      plain = new FaceMotionDirector(9),
      held = new FaceMotionDirector(9),
      hold = new FaceHold();
    held.perform(hold);
    hold.set({ ...REST_POSE, teeth: 0.6 });
    run(plain, 2, live);
    run(held, 2, live);
    held.playLips();
    plain.playLips();
    run(plain, 0.4, live);
    run(held, 0.4, live);
    expect(held.weights[at('openSmile')]).toBeCloseTo(0.6, 6);
    expect(plain.weights[at('openSmile')]).toBe(0);
    expect(plain.weights[at('lipsPress')]).toBeGreaterThan(0.5);
    FACE_CHANNELS.forEach((channel, i) => {
      if (channel === 'openSmile') return;
      const kept = (lips as readonly string[]).includes(channel) ? 0.4 : 1;
      expect(held.weights[i]).toBeCloseTo(plain.weights[i]! * kept, 6);
    });
    // Grand sourire franc : rien d'autre ne tire sur les lèvres. Relâché, tout revient exactement.
    hold.set({ ...REST_POSE, smile: 1, teeth: 1 });
    run(held, 3, still);
    expect(lips.map(channel => held.weights[at(channel)]! + 0)).toEqual([0, 0, 0, 0, 0]);
    hold.set(REST_POSE);
    run(held, 3, still);
    expect(held.weights[at('openSmile')]).toBe(0);
    // Sans micro-vie avant lui, le visage entier retrouve un repos exact.
    const calm = new FaceMotionDirector(9),
      pose = new FaceHold();
    calm.perform(pose);
    pose.set({ ...REST_POSE, teeth: 1 });
    run(calm, 2, still);
    pose.set(REST_POSE);
    run(calm, 3, still);
    expect([...calm.weights].every(v => v === 0)).toBe(true);
  });

  it('laisse les yeux forcés clos, et les valeurs folles hors du visage', () => {
    const director = new FaceMotionDirector(3),
      closed: FaceMotionInput = { ...still, pose: 'closed' };
    run(director, 1, closed);
    director.perform(new FaceScene(faceScene('mirror'), HEAD));
    for (let t = 0; t < 8.7; t += DT) {
      const w = director.step(DT, closed);
      expect(w[at('blinkLeftClosed')]).toBe(1);
      expect(w[at('lookLeft')]! + w[at('lookRight')]! + w[at('lookDown')]! + w[at('lookUp')]!).toBe(0);
    }
    const hold = new FaceHold();
    hold.set({ smile: 9, teeth: 0, brows: -3, squint: Number.NaN, gazeX: 4, gazeY: -4 });
    const open = new FaceMotionDirector(3);
    open.perform(hold);
    const w = run(open, 2, still);
    expect([...w].every(v => v >= 0 && v <= 1)).toBe(true);
    expect(w[at('softSmile')]).toBe(1);
    expect(w[at('browRaise')]! + w[at('softSquint')]!).toBe(0);
  });
});
