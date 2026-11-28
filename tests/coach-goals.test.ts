import { describe, expect, it } from 'vitest';
import { CATALOG, kitFrom, type MakeupLook } from '../packages/domain/src';
import { COACH_PLANS, objectiveMet, strokeMotion } from '../apps/web-studio/src/coach-goals';
import { makeupStepOf } from '../apps/web-studio/src/workflow-steps';

// coach-goals-v2 : objectifs ordonnés, sens du geste, zigzag et couverture de plusieurs régions.
const [blush, mascara] = kitFrom(CATALOG, ['blush-rose', 'mascara-brun']);
const layers = [['l-cheek', 'rightCheek', blush!.id], ['l-lash-r', 'rightEyelashes', mascara!.id], ['l-lash-l', 'leftEyelashes', mascara!.id]]
  .map(([id, region, productId]) => ({ id, region, productId }));
const stroke = (layerId: string, mode: string, points: [number, number][]) => ({ id: `s-${Math.random()}`, layerId, mode,
  samples: points.map(([u, v], i) => ({ uv: { u, v }, pressure: 1, angleRad: 0, tMs: i * 16 })) });
const look = (...strokes: ReturnType<typeof stroke>[]) => ({ products: [blush, mascara], layers, strokes }) as unknown as MakeupLook;
const plan = (step: string) => COACH_PLANS.find(item => item.step === step)!;

describe('coach-goals-v2', () => {
  it('a des étapes du parcours et des objectifs distincts', () => {
    expect(makeupStepOf(blush!)).toBe('sculpt'); expect(makeupStepOf(mascara!)).toBe('mascara');
    for (const item of COACH_PLANS) { expect(item.objectives.length).toBeGreaterThan(0); expect(new Set(item.objectives.map(o => o.title)).size).toBe(item.objectives.length); }
  });
  it('blush : remonter puis estomper, dans cet ordre et avec le bon outil', () => {
    const [pose, blend] = plan('sculpt').objectives;
    const down = look(stroke('l-cheek', 'deposit', [[.3, .5], [.29, .47]])), up = look(stroke('l-cheek', 'deposit', [[.3, .47], [.28, .5]]));
    expect(objectiveMet(down, 0, 1, pose!, 'sculpt')).toBe(false);
    expect(objectiveMet(up, 0, 1, pose!, 'sculpt')).toBe(true);
    expect(objectiveMet(up, 0, 1, blend!, 'sculpt')).toBe(false);
    expect(objectiveMet(look(stroke('l-cheek', 'smudge', [[.3, .47], [.28, .5]])), 0, 1, blend!, 'sculpt')).toBe(true);
  });
  it('mascara : un zigzag à la racine, puis les deux yeux', () => {
    const [zigzag, both] = plan('mascara').objectives;
    const straight = stroke('l-lash-r', 'deposit', [[.83, .036], [.832, .039]]);
    const wiggle = stroke('l-lash-r', 'deposit', [[.83, .036], [.832, .0362], [.828, .0364], [.832, .0366], [.828, .0368], [.831, .039]]);
    expect(strokeMotion(look(straight), 0, 'zigzag')).toBe(false);
    expect(strokeMotion(look(wiggle), 0, 'zigzag')).toBe(true);
    expect(objectiveMet(look(wiggle), 0, 1, zigzag!, 'mascara')).toBe(true);
    expect(objectiveMet(look(straight), 0, 1, both!, 'mascara')).toBe(false);
    expect(objectiveMet(look(straight, stroke('l-lash-l', 'deposit', [[.86, .11], [.86, .114]])), 0, 2, both!, 'mascara')).toBe(true);
    // Un geste d'un autre produit ou un effacement ne compte pas.
    expect(objectiveMet(look(stroke('l-cheek', 'deposit', [[.3, .47], [.28, .5]])), 0, 1, zigzag!, 'mascara')).toBe(false);
    expect(objectiveMet(look(stroke('l-lash-r', 'erase', [[.83, .036], [.832, .039]])), 0, 1, both!, 'mascara')).toBe(false);
  });
});
