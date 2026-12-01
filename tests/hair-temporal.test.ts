import { expect, it } from 'vitest';
import { HairTemporalState, HAIR_TEMPORAL } from '../apps/web-studio/src/hair-temporal';

it('réinitialise les cheveux temporels au zoom, à la rotation, à la pause et au changement de coupe', () => {
  const state = new HairTemporalState(),
    view = [1, 0, 0, 1];
  expect(state.step('long', 2, view)).toBe(0);
  expect(state.step('long', 2 + 1 / 60, view)).toBeCloseTo(HAIR_TEMPORAL.history, 12);
  expect(state.step('long', 2 + 2 / 60, [1, 0, 0.001, 1])).toBe(0);
  expect(state.step('long', 2 + 3 / 60, [1.001, 0, 0.001, 1])).toBe(0);
  expect(state.step('afro', 2 + 4 / 60, view)).toBe(0);
  expect(state.step('afro', 2 + 5 / 60, view)).toBeGreaterThan(0);
  expect(state.step('afro', 2 + 5 / 60, view)).toBe(0);
  expect(state.step('afro', 0, view)).toBe(0);
  expect(state.step('afro', 20, view)).toBe(0);
  state.reset();
  expect(state.step('afro', 20 + 1 / 60, view)).toBe(0);
});

it('borne la rémanence dans le temps et ne la multiplie pas quand le studio ralentit', () => {
  const retention = (hz: number) => {
    const state = new HairTemporalState();
    state.step('long', 2, [1]);
    let value = 1;
    for (let frame = 1; frame <= hz; frame++) value *= state.step('long', 2 + frame / hz, [1]);
    return value;
  };
  expect(retention(30)).toBeCloseTo(retention(60), 12);
  expect(retention(120)).toBeCloseTo(retention(60), 12);
  expect(retention(60)).toBeCloseTo(HAIR_TEMPORAL.history ** 60, 12);
});
