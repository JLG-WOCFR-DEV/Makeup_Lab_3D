import { expect, it } from 'vitest';
import { countPresses, popPress, pressTail, redoGroup } from '../apps/web-studio/src/press-history';
import { previewPresetOrder } from '../apps/web-studio/src/lighting-previews';
import { LIGHTING_PRESETS } from '../apps/web-studio/src/lighting';
import type { BrushStroke, MakeupLook, ToolCleanEvent } from '../packages/domain/src';

const stroke = (id: string, extra: Partial<BrushStroke> = {}) =>
  ({ id, samples: [], layerId: 'L', ...extra }) as unknown as BrushStroke;
const clean = (afterStrokeId: string) =>
  ({ id: `c-${afterStrokeId}`, productId: 'p', afterStrokeId, tick: 0 }) as ToolCleanEvent;

it('regroupe la fin du journal par appui et s’arrête sur un nettoyage ancré', () => {
  const pressOf = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 2],
    ['d', 2],
  ]);
  const strokes = ['a', 'b', 'c', 'd'].map(id => stroke(id));
  expect(pressTail(pressOf, strokes)).toBe(3);
  expect(pressTail(pressOf, strokes, [clean('c')])).toBe(1);
  expect(pressTail(pressOf, [])).toBe(0);
  expect(pressTail(new Map(), strokes)).toBe(1);
});

it('compte les appuis comme Annuler : un glisser rechargé compte une fois, un geste sans appui compte pour un', () => {
  const pressOf = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 2],
    ['d', 2],
    ['f', 3],
  ]);
  const strokes = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => stroke(id));
  expect(countPresses(pressOf, strokes)).toBe(4);
  expect(countPresses(new Map(), strokes)).toBe(6);
  expect(countPresses(pressOf, [])).toBe(0);
});

it('rétablit ensemble les gestes du même appui, jamais au-delà d’un nettoyage', () => {
  const pressOf = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 2],
  ]);
  const stack = [stroke('a'), stroke('c'), stroke('b')];
  expect(redoGroup(pressOf, stack).map(s => s.id)).toEqual(['b', 'c']);
  expect(redoGroup(pressOf, [...stack, clean('b')])).toEqual([]);
  expect(redoGroup(pressOf, [])).toEqual([]);
});

it('retire le dernier appui et rend sa charge au pinceau', () => {
  const pressOf = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 2],
  ]);
  const look = {
    schemaVersion: '0.4.0',
    layers: [{ id: 'L', productId: 'p' }],
    brushReserves: { p: 0 },
    toolCleanEvents: [],
    strokes: [
      stroke('a'),
      stroke('b', { transfer: {}, load: 0.4 } as never),
      stroke('c', { transfer: {}, load: 0.7 } as never),
    ],
  } as unknown as MakeupLook;
  expect(popPress(pressOf, look).map(s => s.id)).toEqual(['c', 'b']);
  expect(look.strokes.map(s => s.id)).toEqual(['a']);
  expect((look as unknown as { brushReserves: Record<string, number> }).brushReserves.p).toBe(0.4);
});

it('visite l’ambiance courante en premier, sans en perdre', () => {
  const current = LIGHTING_PRESETS[3]!.id,
    order = previewPresetOrder(current);
  expect(order[0]!.id).toBe(current);
  expect(order.length).toBe(LIGHTING_PRESETS.length);
  expect(previewPresetOrder(current, [LIGHTING_PRESETS[0]!.id]).map(p => p.id)).toEqual([LIGHTING_PRESETS[0]!.id]);
});
