import { describe, expect, it } from 'vitest';
import { CATALOG, kitFrom, type MakeupLook } from '../packages/domain/src';
import { COACH_PLANS, coachProgress, objectiveMet, strokeMotion } from '../apps/web-studio/src/coach-goals';
import { makeupStepOf } from '../apps/web-studio/src/workflow-steps';

// coach-goals-v2 : objectifs ordonnés, sens du geste, zigzag et couverture de plusieurs régions.
const [blush, mascara, pencil] = kitFrom(CATALOG, ['blush-rose', 'mascara-brun', 'crayon-sourcils-brun']);
const layers = [
  ['l-cheek', 'rightCheek', blush!.id],
  ['l-lash-r', 'rightEyelashes', mascara!.id],
  ['l-lash-l', 'leftEyelashes', mascara!.id],
  ['brow-left', 'leftEyebrow', pencil!.id],
  ['brow-right', 'rightEyebrow', pencil!.id],
].map(([id, region, productId]) => ({ id, region, productId }));
const stroke = (layerId: string, mode: string, points: [number, number][]) => ({
  id: `s-${Math.random()}`,
  layerId,
  mode,
  radiusUV: 0.02,
  samples: points.map(([u, v], i) => ({ uv: { u, v }, pressure: 1, angleRad: 0, tMs: i * 16 })),
});
const look = (...strokes: ReturnType<typeof stroke>[]) =>
  ({ products: [blush, mascara, pencil], layers, strokes }) as unknown as MakeupLook;
const plan = (step: string) => COACH_PLANS.find(item => item.step === step)!;

describe('coach-goals-v2', () => {
  it('a des étapes du parcours et des objectifs distincts', () => {
    expect(makeupStepOf(blush!)).toBe('sculpt');
    expect(makeupStepOf(mascara!)).toBe('mascara');
    for (const item of COACH_PLANS) {
      expect(item.objectives.length).toBeGreaterThan(0);
      expect(new Set(item.objectives.map(o => o.title)).size).toBe(item.objectives.length);
    }
  });
  it('blush : remonter puis estomper, dans cet ordre et avec le bon outil', () => {
    const [pose, blend] = plan('sculpt').objectives;
    const down = look(
        stroke('l-cheek', 'deposit', [
          [0.3, 0.5],
          [0.29, 0.47],
        ]),
      ),
      up = look(
        stroke('l-cheek', 'deposit', [
          [0.3, 0.47],
          [0.28, 0.5],
        ]),
      );
    expect(objectiveMet(down, 0, 1, pose!, 'sculpt')).toBe(false);
    expect(objectiveMet(up, 0, 1, pose!, 'sculpt')).toBe(true);
    expect(objectiveMet(up, 0, 1, blend!, 'sculpt')).toBe(false);
    expect(
      objectiveMet(
        look(
          stroke('l-cheek', 'smudge', [
            [0.3, 0.47],
            [0.28, 0.5],
          ]),
        ),
        0,
        1,
        blend!,
        'sculpt',
      ),
    ).toBe(false);
  });
  it('accepte le bord du blush et refuse le centre, la peau nue et un bord recouvert', () => {
    const deposit = stroke('l-cheek', 'deposit', [
      [0.3, 0.46],
      [0.3, 0.54],
    ]);
    const blend = (u: number) =>
      stroke('l-cheek', 'smudge', [
        [u, 0.48],
        [u, 0.52],
      ]);
    const planSculpt = plan('sculpt'),
      fresh = new Set<string>();
    expect(coachProgress(look(deposit, blend(0.316)), planSculpt, fresh)).toBe(2);
    expect(coachProgress(look(deposit, blend(0.3)), planSculpt, fresh)).toBe(1);
    expect(coachProgress(look(deposit, blend(0.34)), planSculpt, fresh)).toBe(1);
    const overlay = stroke('l-cheek', 'deposit', [
      [0.316, 0.46],
      [0.316, 0.54],
    ]);
    expect(coachProgress(look(deposit, overlay, blend(0.316)), planSculpt, fresh)).toBe(1);
    expect(coachProgress(look(deposit, blend(0.316)), planSculpt, new Set([deposit.id]))).toBe(0);
  });
  it('compte le premier œil du zigzag, conserve l’ordre et suit annuler/rétablir', () => {
    const first = stroke('l-lash-r', 'deposit', [
      [0.83, 0.036],
      [0.832, 0.0362],
      [0.828, 0.0364],
      [0.832, 0.0366],
      [0.828, 0.0368],
      [0.831, 0.039],
    ]);
    const other = stroke('l-lash-l', 'deposit', [
      [0.86, 0.11],
      [0.86, 0.114],
    ]);
    const earlier = new Set([other.id]);
    const progress = (...strokes: ReturnType<typeof stroke>[]) =>
      coachProgress(look(...strokes), plan('mascara'), earlier);
    const finish = { ...other, id: 'nouveau-trait' };
    expect(progress(other, first)).toBe(1);
    expect(progress(other, finish, first)).toBe(1);
    expect(progress(first, { ...finish, layerId: first.layerId })).toBe(1);
    expect(progress(other, first, finish)).toBe(2);
    expect(progress(first)).toBe(1);
    expect(progress(other)).toBe(0);
    expect(progress(first, finish)).toBe(2);
  });
  it('valide les deux sourcils après le relâchement du deuxième trait', () => {
    const study = look(
      stroke('brow-left', 'deposit', [
        [0.6, 0.5],
        [0.64, 0.5],
      ]),
      stroke('brow-right', 'deposit', [
        [0.4, 0.5],
        [0.36, 0.5],
      ]),
    );
    const exercise = plan('brow-makeup'),
      existing = new Set<string>();
    expect(coachProgress(study, exercise, existing, 0)).toBe(0);
    expect(coachProgress(study, exercise, existing, 1)).toBe(1);
    expect(coachProgress(study, exercise, existing, 2)).toBe(2);
  });
  it('mascara : un zigzag à la racine, puis les deux yeux', () => {
    const [zigzag, both] = plan('mascara').objectives;
    const straight = stroke('l-lash-r', 'deposit', [
      [0.83, 0.036],
      [0.832, 0.039],
    ]);
    const wiggle = stroke('l-lash-r', 'deposit', [
      [0.83, 0.036],
      [0.832, 0.0362],
      [0.828, 0.0364],
      [0.832, 0.0366],
      [0.828, 0.0368],
      [0.831, 0.039],
    ]);
    expect(strokeMotion(look(straight), 0, 'zigzag')).toBe(false);
    expect(strokeMotion(look(wiggle), 0, 'zigzag')).toBe(true);
    expect(objectiveMet(look(wiggle), 0, 1, zigzag!, 'mascara')).toBe(true);
    expect(objectiveMet(look(straight), 0, 1, both!, 'mascara')).toBe(false);
    expect(
      objectiveMet(
        look(
          straight,
          stroke('l-lash-l', 'deposit', [
            [0.86, 0.11],
            [0.86, 0.114],
          ]),
        ),
        0,
        2,
        both!,
        'mascara',
      ),
    ).toBe(true);
    // Un geste d'un autre produit ou un effacement ne compte pas.
    expect(
      objectiveMet(
        look(
          stroke('l-cheek', 'deposit', [
            [0.3, 0.47],
            [0.28, 0.5],
          ]),
        ),
        0,
        1,
        zigzag!,
        'mascara',
      ),
    ).toBe(false);
    expect(
      objectiveMet(
        look(
          stroke('l-lash-r', 'erase', [
            [0.83, 0.036],
            [0.832, 0.039],
          ]),
        ),
        0,
        1,
        both!,
        'mascara',
      ),
    ).toBe(false);
  });
});
