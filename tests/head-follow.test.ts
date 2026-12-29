import { afterEach, describe, expect, it, vi } from 'vitest';
import { FaceMotionDirector, faceMotionSettings, preferredFaceMotion } from '../apps/web-studio/src/face-motion';
import { HEAD_FOLLOW, HeadPoise, headToward } from '../apps/web-studio/src/head-poise';
import { PaintingFaceMotion } from '../apps/web-studio/src/painting-face-motion';
import { WorkPoseGate } from '../apps/web-studio/src/work-pose-gate';

const DEG = 180 / Math.PI;
type Frame = Parameters<PaintingFaceMotion['step']>[2];
const frame = (now: number, more: Partial<Frame> = {}): Frame => ({
  now,
  delta: 1 / 60,
  settings: faceMotionSettings({ eyeContact: true }),
  live: true,
  painting: false,
  wanted: null,
  stroking: false,
  hovering: false,
  zone: null,
  eyeApproach: false,
  orbiting: false,
  keepsPose: false,
  stage: true,
  ...more,
});
function rig(seed = 4) {
  const head = new HeadPoise(),
    director = new FaceMotionDirector(seed),
    motion = new PaintingFaceMotion();
  let now = 0;
  return {
    head,
    director,
    motion,
    play(seconds: number, more: Partial<Frame> = {}, each?: () => void) {
      for (let i = 0; i < seconds * 60; i++) {
        motion.step(director, head, frame((now += 1 / 60), more));
        each?.();
      }
    },
  };
}

describe('head-follow-v1', () => {
  it('laisse les yeux commencer, relaie jusqu’à 10°, puis revient de profil, sans à-coup', () => {
    expect(headToward(HEAD_FOLLOW.yaw.from, 0).yaw).toBe(0);
    expect(headToward(24.5, 0).yaw * DEG).toBeCloseTo(10, 6);
    expect(headToward(-40, 0).yaw * DEG).toBeCloseTo(-10, 6);
    // Caméra en haut : la tête se lève, angle négatif autour de x.
    expect(headToward(0, 12).pitch * DEG).toBeCloseTo(-2, 6);
    expect(headToward(0, -40).pitch * DEG).toBeCloseTo(3, 6);
    expect(headToward(90, 0).yaw).toBe(0);
    expect(headToward(Number.NaN, 0)).toEqual({ yaw: 0, pitch: 0 });
    for (let yaw = -180; yaw < 180; yaw++)
      expect(Math.abs(headToward(yaw + 1, 0).yaw - headToward(yaw, 0).yaw) * DEG).toBeLessThanOrEqual(0.8 + 1e-9);
  });
  it('rend une direction de la tête dans le repère du corps', () => {
    const head = new HeadPoise();
    head.pose(0.15);
    const at = head.fromHead(10, 0);
    expect(at.yaw).toBeCloseTo(10 + 0.15 * DEG, 0);
  });
  it('tourne la tête vers la caméra, même pendant le glisser, puis revient exactement au regard d’avant', () => {
    const { head, motion, play } = rig();
    let last = 0;
    play(2, { towards: headToward(30, 0), orbiting: true }, () => {
      expect(Math.abs(head.rotation.y - last) * DEG).toBeLessThan(0.7);
      last = head.rotation.y;
    });
    expect(head.rotation.y * DEG).toBeGreaterThan(9);
    expect(head.rotation.y * DEG).toBeLessThan(10.8);
    expect(motion.turned).toBe(true);
    play(4, { towards: headToward(0, 0) });
    expect(motion.turned).toBe(false);
    expect(Math.abs(head.rotation.y) * DEG).toBeLessThan(0.7);
  });
  it('coupé, ne change rien au bit près', () => {
    const plain = rig(),
      off = rig();
    const states: number[][] = [[], []];
    plain.play(20, { settings: faceMotionSettings(), towards: null }, () => states[0]!.push(plain.head.rotation.y));
    off.play(20, { settings: faceMotionSettings({ eyeContact: false }), towards: headToward(30, 0) }, () =>
      states[1]!.push(off.head.rotation.y),
    );
    expect(states[1]).toEqual(states[0]);
    expect(states[0]!.some(yaw => yaw !== 0)).toBe(true);
  });
  it('cède au pinceau, même déjà sur le visage, et ne suit plus', () => {
    const { head, motion, play } = rig();
    play(2, { towards: headToward(30, 0) });
    const brush = { towards: headToward(30, 0), stage: false, painting: true, hovering: true };
    play(1, brush);
    expect(motion.turned).toBe(false);
    const held = head.rotation.y;
    expect(Math.abs(held) * DEG).toBeLessThan(1.1);
    play(2, brush, () => expect(head.rotation.y).toBe(held));
  });
  it('un trait posé trop tôt attend la tête au centre', () => {
    const { head, director, motion, play } = rig();
    play(2, { towards: headToward(30, 0) });
    const gate = new WorkPoseGate(false, director, head, motion.turned),
      input = { live: true, intensity: 1, pose: null, holdEyes: true, holdMouth: false };
    expect(gate.ready(input, false)).toBe(false);
    gate.advance(input, false, 1 / 60);
    expect(gate.ready(input, false)).toBe(false);
    gate.finish(input, false);
    expect(gate.ready(input, false)).toBe(true);
    expect(head.centred).toBe(true);
  });
});

describe('regard allumé d’office', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stored = (value: unknown) =>
    vi.stubGlobal('localStorage', { getItem: () => (value === null ? null : JSON.stringify(value)), setItem() {} });
  it('sans choix enregistré il est allumé ; un « non » reste un non', () => {
    stored(null);
    expect(preferredFaceMotion().eyeContact).toBe(true);
    stored({ intensity: 0.5 });
    expect(preferredFaceMotion()).toMatchObject({ intensity: 0.5, eyeContact: true });
    stored({ eyeContact: false });
    expect(preferredFaceMotion().eyeContact).toBe(false);
  });
});
