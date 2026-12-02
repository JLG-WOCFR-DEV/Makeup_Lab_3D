import { expect, it } from 'vitest';
import { FaceProfileHistory } from '../apps/web-studio/src/face-history';
import { FrameStats } from '../apps/web-studio/src/frame-stats';
import { FACE_CONTROLS, neutralFaceProfile, type FaceProfile } from '../packages/domain/src/face-profile';

const profile = (value: number): FaceProfile => {
  const neutral = neutralFaceProfile();
  return { ...neutral, parameters: { ...neutral.parameters, [FACE_CONTROLS[0].id]: value } };
};

it('enregistre une prévisualisation une seule fois, à la validation, et seulement si elle change', () => {
  const history = new FaceProfileHistory();
  history.preview(profile(0));
  history.preview(profile(0.2));
  expect(history.canUndo).toBe(true);
  history.commit(profile(0));
  expect(history.canUndo).toBe(false);
  history.preview(profile(0));
  history.commit(profile(0.5));
  expect(history.undo(profile(0.5))).toEqual(profile(0));
  expect(history.canRedo).toBe(true);
  expect(history.redo(profile(0))).toEqual(profile(0.5));
  expect(history.redo(profile(0.5))).toBeUndefined();
});

it('vide le rétablissement à chaque nouvelle forme et garde cent étapes', () => {
  const history = new FaceProfileHistory();
  for (let i = 0; i < 120; i++) history.record(profile(i / 200));
  history.undo(profile(0.9));
  history.record(profile(0.1));
  expect(history.canRedo).toBe(false);
  let count = 0;
  while (history.undo(profile(0))) count++;
  expect(count).toBe(100);
  history.reset();
  expect([history.canUndo, history.canRedo]).toEqual([false, false]);
});

it('rapporte la médiane et le p95 des images visibles, au plus toutes les 750 ms', () => {
  const stats = new FrameStats();
  let time = 1000,
    report = null;
  expect(stats.elapsed(time)).toBe(0);
  for (let i = 0; i < 12; i++) {
    report = stats.record(time, false) ?? report;
    time += i === 11 ? 0 : 16;
  }
  expect(stats.times.length).toBe(11);
  expect(report).not.toBeNull();
  expect(report!.fps).toBeCloseTo(62.5, 5);
  expect(stats.record(time + 100, false)).toBeNull();
  stats.record(time + 5000, true);
  expect(stats.times.length).toBe(12);
  expect(stats.times.at(-1)).toBe(100);
  stats.record(time + 5016, false);
  stats.suspend();
  stats.record(time + 30000, false);
  stats.record(time + 30016, false);
  expect(stats.times.slice(-2)).toEqual([100, 16]);
});
