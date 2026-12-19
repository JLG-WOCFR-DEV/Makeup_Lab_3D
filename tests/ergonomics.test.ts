import { expect, it } from 'vitest';
import { allowedCoverage, easeHighlight } from '../apps/web-studio/src/region-highlight';
import { RADIUS_RANGE, nextView, shortcutAction, stepRadius } from '../apps/web-studio/src/shortcuts';
import { FRAMED_CAMERA, FREE_CAMERA, cameraLimits, pointerBindings } from '../apps/web-studio/src/camera-modes';
import { MOUSE, TOUCH } from 'three';

const key = (k: string, code = '', mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
  shortcutAction({ key: k, code, metaKey: false, ctrlKey: false, altKey: false, ...mods });

it('associe les raccourcis aux outils, produits et réglages en AZERTY comme en QWERTY', () => {
  expect(key('b')).toEqual({ type: 'tool', tool: 'deposit' });
  expect(key('S')).toEqual({ type: 'tool', tool: 'smudge' });
  expect(key('e')).toEqual({ type: 'tool', tool: 'erase' });
  expect(key('r')).toEqual({ type: 'tool', tool: 'orbit' });
  expect(key('1', 'Digit1')).toEqual({ type: 'product', index: 0 });
  expect(key('&', 'Digit1')).toEqual({ type: 'product', index: 0 });
  expect(key('"', 'Digit3')).toEqual({ type: 'product', index: 2 });
  // AZERTY : « - » est sur la touche 6 ; le diamètre l’emporte sur le produit.
  expect(key('-', 'Digit6')).toEqual({ type: 'radius', direction: -1 });
  expect(key('+', 'Equal')).toEqual({ type: 'radius', direction: 1 });
  expect(key(']', 'BracketRight')).toEqual({ type: 'radius', direction: 1 });
  expect(key('f')).toEqual({ type: 'focus' });
  expect(key('a')).toEqual({ type: 'compare' });
  expect(key('v')).toEqual({ type: 'cycleView' });
  expect(key('c')).toEqual({ type: 'freeCamera' });
  expect(key('C')).toEqual({ type: 'freeCamera' });
  expect(key('?')).toEqual({ type: 'help' });
  expect(key('z', 'KeyZ', { metaKey: true })).toBeNull();
  expect(key('b', 'KeyB', { ctrlKey: true })).toBeNull();
  expect(key('x', 'KeyX')).toBeNull();
});

it('borne le diamètre et fait tourner les vues', () => {
  expect(stepRadius(.045, 1)).toBeCloseTo(.049, 9);
  expect(stepRadius(RADIUS_RANGE.max, 1)).toBe(RADIUS_RANGE.max);
  expect(stepRadius(RADIUS_RANGE.min, -1)).toBe(RADIUS_RANGE.min);
  expect(nextView('front')).toBe('right'); expect(nextView('lips')).toBe('front');
});

it('élargit la caméra libre sans changer le cadrage historique ni le clic gauche', () => {
  // Limites historiques du portrait, inchangées.
  expect(cameraLimits(false)).toBe(FRAMED_CAMERA);
  expect(FRAMED_CAMERA).toMatchObject({ minDistance: 14, maxDistance: 65, enablePan: false, zoomToCursor: false });
  expect(FRAMED_CAMERA.maxAzimuthAngle).toBeCloseTo(Math.PI * .49, 12);
  const free = cameraLimits(true);
  expect(free.minDistance).toBeLessThan(FRAMED_CAMERA.minDistance); expect(free.maxDistance).toBeGreaterThan(FRAMED_CAMERA.maxDistance);
  expect([free.minPolarAngle, free.maxPolarAngle, free.minAzimuthAngle, free.maxAzimuthAngle]).toEqual([0, Math.PI, -Infinity, Infinity]);
  expect(free).toMatchObject({ enablePan: true, zoomToCursor: true });
  // Le buste MetaHuman (28,1 unités au plus de l’origine, mesuré dans le studio) reste devant le plan lointain (150).
  expect(FREE_CAMERA.maxDistance + FREE_CAMERA.maxTargetRadius + 28.1).toBeLessThanOrEqual(150);
  for (const free of [false, true]) {
    const paint = pointerBindings({ orbitTool: false, temporaryOrbit: false, free });
    expect(paint.mouseButtons.LEFT).toBeNull(); expect(paint.touches.ONE).toBeNull();
    expect(paint.mouseButtons.RIGHT).toBe(MOUSE.ROTATE); expect(paint.touches.TWO).toBe(TOUCH.DOLLY_ROTATE);
    expect(pointerBindings({ orbitTool: false, temporaryOrbit: true, free }).mouseButtons.LEFT).toBe(MOUSE.ROTATE);
    expect(pointerBindings({ orbitTool: true, temporaryOrbit: false, free }).touches.ONE).toBe(TOUCH.ROTATE);
  }
  expect(pointerBindings({ orbitTool: false, temporaryOrbit: false, free: false }).mouseButtons.MIDDLE).toBe(MOUSE.DOLLY);
  expect(pointerBindings({ orbitTool: false, temporaryOrbit: false, free: true }).mouseButtons.MIDDLE).toBe(MOUSE.PAN);
  expect(pointerBindings({ orbitTool: true, temporaryOrbit: false, free: true }).touches.TWO).toBe(TOUCH.DOLLY_PAN);
});

it('construit une couverture douce des seules régions autorisées, sans toucher au masque', () => {
  const size = 64, mask = new Uint8Array(size * size);
  // Codes : 1 joue droite, 3 lèvre supérieure (ordre REGION_IDS).
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) mask[y * size + x] = 1;
  for (let y = 40; y < 50; y++) for (let x = 20; x < 44; x++) mask[y * size + x] = 3;
  const before = mask.slice();
  const cheeks = allowedCoverage(mask, size, ['rightCheek', 'leftCheek'], 2);
  expect(mask).toEqual(before);
  expect(cheeks[20 * size + 20]).toBe(255);
  expect(cheeks[45 * size + 30]).toBe(0);
  const edge = cheeks[20 * size + 10]!;
  expect(edge).toBeGreaterThan(64); expect(edge).toBeLessThan(192);
  const lips = allowedCoverage(mask, size, ['upperLip', 'lowerLip'], 2);
  expect(lips[45 * size + 30]).toBe(255); expect(lips[20 * size + 20]).toBe(0);
  expect(allowedCoverage(mask, size, [], 2).every(v => v === 0)).toBe(true);
});

it('adoucit la surbrillance indépendamment de la fréquence d’images', () => {
  let a = 0, b = 0;
  for (let i = 0; i < 12; i++) a = easeHighlight(a, 1, 1000 / 60);
  for (let i = 0; i < 6; i++) b = easeHighlight(b, 1, 1000 / 30);
  expect(a).toBeCloseTo(b, 9);
  expect(easeHighlight(.4, 0, 0)).toBe(.4);
  expect(easeHighlight(.4, 0, 1e6)).toBeCloseTo(0, 9);
});
