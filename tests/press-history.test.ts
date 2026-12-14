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

it('retire d’un seul Annuler un appui fond de teint découpé par 25 recharges REDIP et son miroir, puis les rétablit ensemble', () => {
  const pressOf = new Map<string, number>();
  const base = stroke('init', { transfer: {}, load: 0.5 } as never);
  pressOf.set('init', 1);
  const redipSegments: BrushStroke[] = [];
  for (let i = 0; i < 25; i++) {
    const seg = stroke(`redip-${i}`, { transfer: {}, load: i === 0 ? 0.65 : 0.64 } as never);
    const mirror = stroke(`mirror-${i}`, { transfer: {}, load: 0.64 } as never);
    pressOf.set(seg.id, 2);
    pressOf.set(mirror.id, 2);
    redipSegments.push(seg, mirror);
  }
  const look = {
    schemaVersion: '0.25.0',
    layers: [{ id: 'L', productId: 'p' }],
    brushReserves: { p: 0.12 },
    toolCleanEvents: [],
    strokes: [base, ...redipSegments],
  } as unknown as MakeupLook;

  expect(countPresses(pressOf, look.strokes)).toBe(2);
  const undone = popPress(pressOf, look);
  expect(undone.length).toBe(50);
  expect(look.strokes.map(s => s.id)).toEqual(['init']);
  expect((look as unknown as { brushReserves: Record<string, number> }).brushReserves.p).toBe(0.65);

  const restored = redoGroup(pressOf, undone);
  expect(restored.length).toBe(50);
  expect(restored[0]!.id).toBe('redip-0');
  expect(restored.at(-1)!.id).toBe('mirror-24');

  // Un journal hérité (sans entrée dans pressOf) reste annulé tracé par tracé.
  const legacyLook = {
    schemaVersion: '0.4.0',
    layers: [{ id: 'L', productId: 'p' }],
    brushReserves: { p: 0.1 },
    toolCleanEvents: [],
    strokes: [stroke('legacy-1'), stroke('legacy-2')],
  } as unknown as MakeupLook;
  expect(countPresses(new Map(), legacyLook.strokes)).toBe(2);
  expect(popPress(new Map(), legacyLook).map(s => s.id)).toEqual(['legacy-2']);
});

it('visite l’ambiance courante en premier, sans en perdre', () => {
  const current = LIGHTING_PRESETS[3]!.id,
    order = previewPresetOrder(current);
  expect(order[0]!.id).toBe(current);
  expect(order.length).toBe(LIGHTING_PRESETS.length);
  expect(previewPresetOrder(current, [LIGHTING_PRESETS[0]!.id]).map(p => p.id)).toEqual([LIGHTING_PRESETS[0]!.id]);
});
