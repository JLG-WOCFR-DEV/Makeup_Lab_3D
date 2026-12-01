import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { applyMakeupToPhoto, type MakeupOverlay } from '../apps/web-studio/src/photo-tryon';
import {
  CAMERA_TRYON,
  CameraFrameComposer,
  LandmarkFilter,
  LightSmoother,
  cameraErrorMessage,
  processingSize,
} from '../apps/web-studio/src/camera-tryon';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 64;
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
function photo(width: number, height: number, seed = 3) {
  const next = random(seed),
    data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const shade = 40 + 170 * ((p % width) / width);
    data.set([shade + 20 * next(), shade * 0.8, shade * 0.7, 255], p * 4);
  }
  return { width, height, data, colorSpace: 'srgb' } as unknown as ImageData;
}
function overlay(model: MakeupOverlay['model'] = 'alpha'): MakeupOverlay {
  const next = random(5),
    color = new Uint8Array(size * size * 4),
    transmit = new Uint8Array(size * size * 4);
  for (let i = 0; i < color.length; i++) {
    color[i] = Math.floor(next() * 150);
    transmit[i] = Math.floor(next() * 256);
  }
  return { size, color, transmit, model };
}
const frontal = Array.from({ length: 478 }, (_, i) =>
  i < 468 ? { x: face.uv[i * 2]!, y: 1 - face.uv[i * 2 + 1]!, z: 0 } : { x: 0.5, y: 0.5, z: 0 },
);

describe('essayage caméra (camera-tryon-v1)', () => {
  it('première image : la composition est exactement celle de l’essayage photo v1 et v2', () => {
    for (const model of ['alpha', 'pigment-km-v1'] as const)
      for (const adapt of [false, true]) {
        const reference = photo(160, 180),
          live = photo(160, 180),
          layer = overlay(model);
        applyMakeupToPhoto(reference, frontal, face, layer, adapt ? 'photo-tryon-v2' : 'photo-tryon-v1');
        const stats = new CameraFrameComposer(face, layer).process(live, frontal, 1, adapt);
        expect(stats.changed).toBeGreaterThan(1000);
        expect(Buffer.from(live.data).equals(Buffer.from(reference.data))).toBe(true);
      }
  });
  it('les tampons réutilisés donnent la même image à l’image suivante (visage immobile)', () => {
    const composer = new CameraFrameComposer(face, overlay()),
      first = photo(120, 140),
      second = photo(120, 140);
    composer.process(first, frontal, 1, false);
    composer.process(second, frontal, 1.04, false);
    expect(Buffer.from(second.data).equals(Buffer.from(first.data))).toBe(true);
  });
  it('sans visage, l’image n’est pas modifiée', () => {
    const image = photo(50, 50),
      before = image.data.slice();
    expect(new CameraFrameComposer(face, overlay()).process(image, null, 0, true)).toEqual({ pixels: 0, changed: 0 });
    expect(Buffer.from(image.data).equals(Buffer.from(before))).toBe(true);
  });
  it('le filtre des repères réduit le tremblement d’un visage immobile et suit un déplacement franc', () => {
    const filter = new LandmarkFilter(),
      next = random(9),
      dt = 1 / 30,
      truth = 0.5;
    let rawError = 0,
      filteredError = 0;
    for (let k = 0; k < 120; k++) {
      const noisy = truth + (next() - 0.5) * 0.004,
        [point] = filter.apply([{ x: noisy, y: noisy, z: 0 }], k * dt);
      if (k >= 30) {
        rawError += (noisy - truth) ** 2;
        filteredError += (point!.x - truth) ** 2;
      }
    }
    expect(Math.sqrt(filteredError / rawError)).toBeLessThan(0.6);
    // Déplacement de 10 % de l'image : moins de 2 % d'écart après 100 ms.
    let last = 0;
    for (let k = 120; k < 123; k++) last = filter.apply([{ x: 0.6, y: 0.6, z: 0 }], k * dt)[0]!.x;
    expect(Math.abs(last - 0.6)).toBeLessThan(0.02);
    // Après une interruption plus longue que resetAfter, les repères bruts reviennent tels quels.
    expect(filter.apply([{ x: 0.1, y: 0.2, z: 0.3 }], 123 * dt + CAMERA_TRYON.resetAfter + 0.1)[0]).toEqual({
      x: 0.1,
      y: 0.2,
      z: 0.3,
    });
  });
  it('le lissage de la lumière converge vers la mesure avec la constante de temps', () => {
    const smoother = new LightSmoother();
    expect(smoother.apply({ reference: 0.2, white: [1, 1, 1] }, 0)).toEqual({ reference: 0.2, white: [1, 1, 1] });
    let levels = smoother.apply({ reference: 0.4, white: [1.2, 1, 0.8] }, CAMERA_TRYON.lightSeconds / 10);
    expect(levels.reference).toBeGreaterThan(0.2);
    expect(levels.reference).toBeLessThan(0.22);
    for (let k = 2; k <= 150; k++)
      levels = smoother.apply({ reference: 0.4, white: [1.2, 1, 0.8] }, (k * CAMERA_TRYON.lightSeconds) / 10);
    expect(levels.reference).toBeCloseTo(0.4, 5);
    expect(levels.white[0]).toBeCloseTo(1.2, 5);
  });
  it('taille de traitement et messages d’erreur', () => {
    expect(processingSize(1280, 720)).toEqual({ width: 640, height: 360 });
    expect(processingSize(480, 640)).toEqual({ width: 480, height: 640 });
    expect(cameraErrorMessage(new DOMException('x', 'NotAllowedError'))).toMatch(/refusé/);
    expect(cameraErrorMessage(new DOMException('x', 'NotFoundError'))).toMatch(/Aucune caméra/);
    expect(cameraErrorMessage(new DOMException('x', 'NotReadableError'))).toMatch(/autre application/);
  });
});
