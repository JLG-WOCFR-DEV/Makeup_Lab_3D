import { expect, it } from 'vitest';
import {
  boundZoom,
  fittedPortrait,
  FULL_PORTRAIT,
  moveZoom,
  pointerGesture,
} from '../apps/web-studio/src/lighting-zoom';
import { portraitPoint } from '../apps/web-studio/src/lighting-previews';

const frame = { width: 500, height: 500 };
it('garde le point sous le pointeur en place malgré les bandes latérales', () => {
  const image = fittedPortrait(frame),
    anchor = { x: 310, y: 210 };
  const zoom = moveZoom(FULL_PORTRAIT, frame, anchor, anchor, 2);
  expect((anchor.x - 250) / image.width + 0.5).toBeCloseTo(zoom.x + (anchor.x - 250) / (image.width * 2));
  expect((anchor.y - 250) / image.height + 0.5).toBeCloseTo(zoom.y + (anchor.y - 250) / (image.height * 2));
});
it('combine pincement et translation, puis revient exactement au cadrage entier', () => {
  const before = { scale: 2, x: 0.5, y: 0.5 },
    from = { x: 260, y: 240 },
    to = { x: 280, y: 270 };
  const next = moveZoom(before, frame, from, to, 3);
  expect((from.x - 250) / 800 + 0.5).toBeCloseTo((to.x - 250) / 1200 + next.x);
  expect((from.y - 250) / 1000 + 0.5).toBeCloseTo((to.y - 250) / 1500 + next.y);
  expect(moveZoom(next, frame, to, to, 1)).toEqual(FULL_PORTRAIT);
});
it('borne le déplacement et conserve le même point après un redimensionnement proportionnel', () => {
  const view = { scale: 3, x: 0.55, y: 0.65 };
  expect(boundZoom(view, { width: 250, height: 250 })).toEqual(boundZoom(view, frame));
  const edge = moveZoom(view, frame, { x: 0, y: 0 }, { x: 10000, y: -10000 });
  expect(edge.x).toBeCloseTo(500 / (2 * 400 * 3));
  expect(edge.y).toBeCloseTo(1 - 500 / (2 * 500 * 3));
  expect(boundZoom({ scale: 99, x: 0, y: 1 }, frame).scale).toBe(4);
  expect(moveZoom(FULL_PORTRAIT, { width: 0, height: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toEqual(FULL_PORTRAIT);
});
it('suit le centre de deux doigts et revient au doigt restant sans saut de référence', () => {
  expect(pointerGesture([])).toBeNull();
  expect(
    pointerGesture([
      { x: 10, y: 20 },
      { x: 30, y: 20 },
    ]),
  ).toEqual({ center: { x: 20, y: 20 }, distance: 20 });
  expect(pointerGesture([{ x: 30, y: 20 }])).toEqual({ center: { x: 30, y: 20 }, distance: 0 });
});
it('projette les repères dans le portrait recadré ou bordé, et exclut les repères hors champ', () => {
  expect(portraitPoint({ x: 0.5, y: 0.3 }, 1600, 900)).toEqual({ x: 0.5, y: 0.3 });
  expect(portraitPoint({ x: 440 / 1600, y: 0.4 }, 1600, 900)?.x).toBeCloseTo(0);
  expect(portraitPoint({ x: 0, y: 0.4 }, 320, 600)?.x).toBeCloseTo(1 / 6);
  expect(portraitPoint({ x: 0, y: 0.4 }, 1600, 900)).toBeUndefined();
  expect(portraitPoint({ x: 0.5, y: -1 }, 1600, 900)).toBeUndefined();
});
