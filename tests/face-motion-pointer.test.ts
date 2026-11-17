import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Studio } from '../apps/web-studio/src/studio';
import { FaceMotionDirector } from '../apps/web-studio/src/face-motion';

function fixture() {
  let lastPose: number[] = [];
  const clock = { seconds: 0, step() { return this.seconds += 1 / 60; }, suspend() {} };
  const director = new FaceMotionDirector(7);
  const studio = Object.assign(Object.create(Studio.prototype), {
    pointerId: 1, facePinned: null, faceClock: clock, faceDirector: director, faceActivity: 0,
    faceZone: 'eyes', hovering: true, temporaryOrbit: false, lipFinishAt: null,
    options: { productId: 'fard-or-rose', tool: 'deposit', view: 'material', faceMotion: { eyeSteps: true, intensity: 1 } },
    look: { products: [{ id: 'fard-or-rose' }] }, snapshot: { faceMotionEnabled: true },
    surface: { faceRig: {}, animateFace(weights: Float32Array) { lastPose = [...weights]; } },
    coarsePointer: { matches: false },
  }) as { stepFace(time: number): void; pointerId: number | null; layerJob?: Promise<void> | null };
  return { studio, clock, director, pose: () => lastPose };
}

describe('pose immobile pendant le geste de peinture', () => {
  beforeEach(() => vi.stubGlobal('document', { hidden: false }));
  afterEach(() => vi.unstubAllGlobals());
  it.each(['appui', 'allocation'])('ne déplace pas la paupière pendant %s et reprend ensuite', mode => {
    const { studio, director, pose } = fixture();
    if (mode === 'allocation') { studio.pointerId = null; studio.layerJob = new Promise(() => {}); }
    const initial = [...director.weights];
    for (let i = 0; i < 60; i++) studio.stepFace(i * 1000 / 60);
    expect([...director.weights]).toEqual(initial);
    studio.pointerId = null; studio.layerJob = null;
    for (let i = 60; i < 120; i++) studio.stepFace(i * 1000 / 60);
    expect(pose()[0]).toBe(1); expect(pose()[1]).toBe(1);
  });
});
