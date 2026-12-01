import { expect, it } from 'vitest';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bindCanvasPointer } from '../apps/web-studio/src/canvas-pointer';

it('transmet les trois fins de contact et détache tous les écouteurs au démontage', () => {
  const canvas = new EventTarget(),
    controls = new EventTarget(),
    calls: string[] = [];
  const close = bindCanvasPointer(canvas as HTMLCanvasElement, controls as unknown as OrbitControls, {
    down: e => calls.push(e.type),
    move: e => calls.push(e.type),
    end: e => calls.push(e.type),
    leave: () => calls.push('leave'),
    orbit: active => calls.push(active ? 'start' : 'end'),
  });
  const events = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave'];
  const send = () => {
    for (const name of events) canvas.dispatchEvent(new Event(name));
    controls.dispatchEvent(new Event('start'));
    controls.dispatchEvent(new Event('end'));
    return canvas.dispatchEvent(new Event('contextmenu', { cancelable: true }));
  };
  expect(send()).toBe(false);
  close();
  expect(send()).toBe(true);
  expect(calls).toEqual([...events.slice(0, -1), 'leave', 'start', 'end']);
});
