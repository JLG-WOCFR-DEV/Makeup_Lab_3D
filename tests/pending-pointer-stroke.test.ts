import { expect, it } from 'vitest';
import { DeferredStartupPress } from '../apps/web-studio/src/pending-pointer-stroke';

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

it('annule explicitement sur pointercancel, changement ou expiration, et borne à 256 échantillons', () => {
  const press = new DeferredStartupPress();
  press.begin(fakePointer(3, 50, 60, 'pointerdown'), 100, 'deposit|blush-rose');
  for (let i = 0; i < 300; i++) press.append(fakePointer(3, 50 + i, 60), 110 + i);
  expect(press.isExpired(10_000)).toBe(false);
  expect(press.isExpired(10_200)).toBe(true);
  expect(press.end(fakePointer(3, 80, 60, 'pointercancel'))).toBe('cancelled');
  expect(press.active).toBe(false);

  press.begin(fakePointer(4, 10, 10, 'pointerdown'), 500, 'deposit|blush-rose');
  for (let i = 0; i < 300; i++) press.append(fakePointer(4, 10 + i, 10), 510 + i);
  expect(press.take()?.samples.length).toBe(256);
});
