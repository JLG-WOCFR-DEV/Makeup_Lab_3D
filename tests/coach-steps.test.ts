import { describe, expect, it } from 'vitest';
import { COACH_GOALS, COACH_PLANS } from '../apps/web-studio/src/coach-goals';
import { COACH_STEPS } from '../apps/web-studio/src/coach-steps';

describe('coach-steps', () => {
  it('copie exactement les étapes de COACH_GOALS et COACH_PLANS', () => {
    const goals = new Set(COACH_GOALS.map(goal => goal.step)),
      plans = new Set(COACH_PLANS.map(plan => plan.step));
    expect([...COACH_STEPS].sort()).toEqual([...goals].sort());
    expect([...COACH_STEPS].sort()).toEqual([...plans].sort());
  });
});
