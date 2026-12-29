import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bareStudio } from './bare-studio';
import type { PressIntake } from '../apps/web-studio/src/press-intake';
import { PaintingFaceMotion } from '../apps/web-studio/src/painting-face-motion';
import { FaceMotionDirector, lidClosure } from '../apps/web-studio/src/face-motion';
import { WorkPoseGate } from '../apps/web-studio/src/work-pose-gate';
import { HeadPoise, WORK_POSE } from '../apps/web-studio/src/head-poise';

/** `reduced` simule `prefers-reduced-motion`, lu par `stepFace` via `this.reducedMotion.matches` (MediaQueryList). */
function fixture(reduced = false) {
  let lastPose: number[] = [];
  const clock = {
    seconds: 0,
    step() {
      return (this.seconds += 1 / 60);
    },
    suspend() {},
  };
  const director = new FaceMotionDirector(7);
  const studio = bareStudio({
    facePinned: null,
    faceClock: clock,
    faceDirector: director,
    paintingFace: new PaintingFaceMotion(),
    faceZone: 'eyes',
    hovering: true,
    temporaryOrbit: false,
    options: {
      productId: 'fard-or-rose',
      tool: 'deposit',
      view: 'material',
      faceMotion: { eyeSteps: true, intensity: 1 },
    },
    look: { products: [{ id: 'fard-or-rose' }] },
    snapshot: { faceMotionEnabled: true },
    surface: {
      faceRig: { matchesPose: () => false },
      animateFace(weights: Float32Array) {
        lastPose = [...weights];
      },
    },
    coarsePointer: { matches: false },
    reducedMotion: { matches: reduced },
    headPoise: new HeadPoise(),
    poseGate: null,
    flushed: [] as boolean[],
    directPointer: false,
  }) as {
    stepFace(time: number): void;
    intake: PressIntake;
    headPoise: HeadPoise;
    paintingFace: PaintingFaceMotion;
    hovering: boolean;
    directPointer: boolean;
    poseGate: WorkPoseGate | null;
    flushed: boolean[];
    workPoseInput(): Parameters<WorkPoseGate['ready']>[0];
    completePose(): void;
    faceZone: string | null;
  };
  studio.intake.pointerId = 1;
  studio.intake.flush = deposit => {
    studio.flushed.push(deposit);
    studio.poseGate = null;
  };
  return { studio, clock, director, pose: () => lastPose };
}

describe('pose immobile pendant le geste de peinture', () => {
  beforeEach(() => vi.stubGlobal('document', { hidden: false }));
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    ['appui', false],
    ['allocation', false],
    ['appui', true],
    ['allocation', true],
  ] as const)('ne déplace pas la paupière pendant %s et reprend ensuite (mouvement réduit : %s)', (mode, reduced) => {
    const { studio, director, pose } = fixture(reduced);
    if (mode === 'allocation') {
      studio.intake.pointerId = null;
      studio.intake.gate.layer = new Promise(() => {});
    }
    const initial = [...director.weights];
    for (let i = 0; i < 60; i++) studio.stepFace((i * 1000) / 60);
    expect([...director.weights]).toEqual(initial);
    studio.intake.pointerId = null;
    studio.intake.gate.layer = null;
    for (let i = 60; i < 120; i++) studio.stepFace((i * 1000) / 60);
    expect(pose()[0]).toBe(1);
    expect(pose()[1]).toBe(1);
  });
});

describe('work-pose-v1', () => {
  beforeEach(() => vi.stubGlobal('document', { hidden: false }));
  afterEach(() => vi.unstubAllGlobals());
  it('retient un appui hâtif jusqu’à la paupière close et la tête au centre, puis ne bouge plus', () => {
    const { studio, director } = fixture();
    for (let i = 0; i < 60; i++) studio.headPoise.followGaze(0.3, 1 / 60, WORK_POSE.glanceYaw);
    expect(studio.headPoise.centred).toBe(false);
    studio.poseGate = new WorkPoseGate(true, director, studio.headPoise);
    expect(studio.poseGate.ready(studio.workPoseInput(), false)).toBe(false);
    let frames = 0;
    while (studio.poseGate && frames < 60) studio.stepFace((++frames * 1000) / 60);
    expect(studio.flushed).toEqual([true]);
    expect(frames).toBeLessThan(WORK_POSE.gate * 0.06);
    expect(lidClosure(director.weights)).toBe(1);
    expect(studio.headPoise.centred).toBe(true);
    const frozen = [...director.weights];
    for (let i = 0; i < 30; i++) studio.stepFace(((frames + i) * 1000) / 60);
    expect([...director.weights]).toEqual(frozen);
  });
  it('atteint la pose sans délai pour un appui plus court que la transition', () => {
    const { studio, director } = fixture();
    studio.headPoise.followGaze(0.3, 0.05);
    studio.poseGate = new WorkPoseGate(true, director, studio.headPoise);
    studio.completePose();
    expect(lidClosure(director.weights)).toBe(1);
    expect(studio.headPoise.centred).toBe(true);
  });
  it('délai dépassé sous un doigt immobile : la pose s’achève sans déposer', () => {
    const { studio, director } = fixture(),
      finger = { type: 'pointerdown', clientX: 5, clientY: 5, pointerId: 1, pointerType: 'touch' } as PointerEvent;
    studio.intake.pending.begin(finger, 0, () => {}, 10);
    studio.poseGate = new WorkPoseGate(true, director, studio.headPoise);
    studio.stepFace(0);
    studio.stepFace(WORK_POSE.gate + 1);
    expect(studio.flushed).toEqual([]);
    expect(studio.poseGate).toBe(null);
    expect(lidClosure(director.weights)).toBe(1);
    expect(studio.intake.pending.still).toBe(true);
    studio.intake.pending.take();
  });
  it('garde la pose entre deux contacts tactiles et la rend à la souris après son retrait', () => {
    for (const [direct, reduced] of [
      [true, false],
      [false, false],
      [true, true],
      [false, true],
    ]) {
      const { studio, director } = fixture(reduced);
      Object.assign(studio, { hovering: false, directPointer: direct });
      studio.intake.pointerId = null;
      studio.paintingFace.strokeReleased = 0;
      for (let i = 0; i < 300; i++) studio.stepFace((i * 1000) / 60);
      expect(lidClosure(director.weights), `${direct} ${reduced}`).toBe(direct ? 1 : 0);
    }
  });
  it('tourne la tête sans dépassement et revient exactement au repos', () => {
    const head = new HeadPoise();
    let last = 0;
    for (let i = 0; i < 120; i++) {
      head.followGaze(0.3, 1 / 60, 4);
      expect(head.rotation.y).toBeGreaterThanOrEqual(last - 1e-12);
      last = head.rotation.y;
    }
    expect((last * 180) / Math.PI).toBeLessThanOrEqual(4 + 1e-9);
    expect((last * 180) / Math.PI).toBeGreaterThan(3.99);
    for (let i = 0; i < 60; i++) head.recentre(1 / 60);
    expect(head.centred).toBe(true);
    expect(head.position.length()).toBe(0);
  });
});
