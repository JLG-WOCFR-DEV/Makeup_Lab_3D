import { expect, it } from 'vitest';
import { TouchHistory } from '../apps/web-studio/src/touch-history';

const touch = (pointerId: number, timeStamp: number, clientX = 30 * pointerId) => ({
  pointerId,
  timeStamp,
  clientX,
  clientY: 20,
});

it.each([
  [2, 'undo'],
  [3, 'redo'],
] as const)('un tap à %i doigts agit une fois au dernier relâchement', (count, action) => {
  const tap = new TouchHistory();
  for (let i = 1; i <= count; i++) tap.down(touch(i, i * 10), true);
  for (let i = count; i > 1; i--) {
    expect(tap.end(touch(i, 90), true)).toBeNull();
    expect(tap.end(touch(i, 91), false)).toBeNull();
  }
  expect(tap.end(touch(1, 120), true)).toBe(action);
  expect(tap.end(touch(1, 121), false)).toBeNull();
});

it.each(['mouvement', 'annulé', 'tardif', 'long', 'peint', 'occupé', 'remplacé', 'quatrième'])(
  'écarte un geste %s',
  reason => {
    const tap = new TouchHistory();
    tap.down(touch(1, 0), reason !== 'occupé');
    tap.down(touch(2, reason === 'tardif' ? 81 : 20), true);
    if (reason === 'mouvement') tap.move(touch(2, 30, 70));
    if (reason === 'peint') tap.invalidate();
    if (reason === 'remplacé') {
      tap.end(touch(2, 40), true);
      tap.down(touch(2, 45), true);
    }
    if (reason === 'quatrième') {
      tap.down(touch(3, 30), true);
      tap.down(touch(4, 35), true);
      tap.end(touch(4, 40), true);
      tap.end(touch(3, 45), true);
    }
    expect(tap.end(touch(2, 100), reason !== 'annulé')).toBeNull();
    expect(tap.end(touch(1, reason === 'long' ? 251 : 110), true)).toBeNull();
    expect(tap.size).toBe(0);
  },
);
