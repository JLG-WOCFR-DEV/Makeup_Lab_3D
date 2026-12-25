import { expect, it } from 'vitest';
import { DeferredStartupPress, movesOf } from '../apps/web-studio/src/pending-pointer-stroke';

const fakePointer = (pointerId = 1, x = 100, y = 200, type = 'pointermove') =>
  ({ pointerId, clientX: x, clientY: y, type }) as unknown as PointerEvent;

it('capture un appui reçu pendant le chargement et le restitue en un seul geste', () => {
  const press = new DeferredStartupPress();
  expect(press.active).toBe(false);
  press.begin(fakePointer(7, 120, 240, 'pointerdown'), 1000, 'deposit|blush-rose');
  expect(press.active).toBe(true);
  expect(press.pointerId).toBe(7);
  expect(press.append(fakePointer(7, 124, 244), 1016)).toBe(true);
  expect(press.append(fakePointer(9, 130, 250), 1024)).toBe(false);
  expect(press.end(fakePointer(7, 124, 244, 'pointerup'))).toBe('ended');
  expect(press.matchesContext('deposit|blush-rose')).toBe(true);
  expect(press.matchesContext('orbit|blush-rose')).toBe(false);
  const taken = press.take();
  expect(taken?.ended).toBe(true);
  expect(taken?.samples.length).toBe(2);
  expect(press.active).toBe(false);
});

it('annule explicitement sur pointercancel, changement ou expiration, et borne le nombre d’échantillons', () => {
  const press = new DeferredStartupPress();
  press.begin(fakePointer(3, 50, 60, 'pointerdown'), 100, 'deposit|blush-rose');
  for (let i = 0; i < 300; i++) press.append(fakePointer(3, 50 + i, 60), 110 + i);
  expect(press.isExpired(10_000)).toBe(false);
  expect(press.isExpired(10_200)).toBe(true);
  expect(press.end(fakePointer(3, 80, 60, 'pointercancel'))).toBe('cancelled');
  expect(press.active).toBe(false);

  press.begin(fakePointer(4, 10, 10, 'pointerdown'), 500, 'deposit|blush-rose');
  for (let i = 0; i < 2300; i++) press.append(fakePointer(4, 10 + i, 10), 510 + i);
  expect(press.take()?.samples.length).toBe(2048);
});

it('garde un trait lent jusqu’à sa fin', () => {
  const press = new DeferredStartupPress();
  press.begin(fakePointer(4, 0, 10, 'pointerdown'), 0, 'deposit|blush-rose');
  for (let i = 1; i <= 900; i++) press.append(fakePointer(4, i, 10), i * 8);
  press.end(fakePointer(4, 900, 10, 'pointerup'));
  expect(press.take()?.samples.at(-1)?.event.clientX).toBe(900);
});

it('retient plusieurs appuis dans l’ordre, sans écraser le premier', () => {
  const press = new DeferredStartupPress();
  for (const [id, x] of [
    [1, 10],
    [2, 20],
  ] as const) {
    expect(press.begin(fakePointer(id, x, 0, 'pointerdown'), x, 'deposit|blush-rose')).toBe(true);
    expect(press.pointerId).toBe(id);
    press.append(fakePointer(id, x + 5, 0), x + 5);
    expect(press.end(fakePointer(id, x + 5, 0, 'pointerup'))).toBe('ended');
    expect(press.pointerId).toBeNull();
  }
  // Un appui annulé ne retire que lui.
  press.begin(fakePointer(3, 30, 0, 'pointerdown'), 30, 'deposit|blush-rose');
  expect(press.end(fakePointer(3, 30, 0, 'pointercancel'))).toBe('cancelled');
  expect(press.take()?.samples.map(sample => sample.event.clientX)).toEqual([10, 15]);
  expect(press.take()?.samples.map(sample => sample.event.clientX)).toEqual([20, 25]);
  expect(press.take()).toBeNull();
});

it('refuse un appui de trop au lieu d’en perdre un en silence', () => {
  const press = new DeferredStartupPress();
  const accepted = Array.from({ length: 9 }, (_, i) => {
    const done = press.begin(fakePointer(i, i, 0, 'pointerdown'), i, 'deposit|blush-rose');
    press.end(fakePointer(i, i, 0, 'pointerup'));
    return done;
  });
  expect(accepted.filter(Boolean)).toHaveLength(8);
  expect(accepted.at(-1)).toBe(false);
});

/** Un déplacement que le navigateur a fondu à partir de `times` (dernier compris). */
const merged = (times: number[]) => {
  const all = times.map(timeStamp => ({ clientX: timeStamp, clientY: 0, timeStamp }) as PointerEvent);
  return { ...all.at(-1)!, getCoalescedEvents: () => all } as PointerEvent;
};
it('relit les déplacements fondus par le navigateur quand une image a tardé, avec leur heure', () => {
  // 200 ms de gel, un point toutes les 8 ms : la courbe revient, un point par image à peu près.
  const times = Array.from({ length: 26 }, (_, i) => 1000 + i * 8),
    event = merged(times),
    moves = movesOf(event, 1230);
  expect(moves.at(-1)).toEqual({ event, at: 1230 });
  expect(moves.length).toBeGreaterThan(10);
  expect(moves[0]!.at).toBe(1230 - 200);
  for (let i = 1; i < moves.length; i++) {
    const step = moves[i]!.at - moves[i - 1]!.at;
    expect(step).toBeGreaterThanOrEqual(12);
    expect(step).toBeLessThanOrEqual(28);
  }
});
it('sans retard, un événement reste un échantillon', () => {
  for (const event of [
    merged([1000]),
    merged([1000, 1004, 1008, 1012, 1016]),
    merged([1000, 1034]),
    { clientX: 1, timeStamp: 5 } as PointerEvent,
  ])
    expect(movesOf(event, 1100)).toEqual([{ event, at: 1100 }]);
});
