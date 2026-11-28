import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { applyMakeupToPhoto, type MakeupOverlay } from '../apps/web-studio/src/photo-tryon';

const face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
const size = 64;
const image = (w: number, h: number, value = 128) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(value), colorSpace: 'srgb' } as unknown as ImageData);
const overlay = (tint: number, transmit: number): MakeupOverlay => ({ size, color: new Uint8Array(size * size * 4).fill(tint), transmit: new Uint8Array(size * size * 4).fill(transmit), model: 'alpha' });
// Repères posés à l'emplacement de leurs UV : la photo est l'atlas lui-même, vu de face.
const frontal = Array.from({ length: 478 }, (_, i) => i < 468 ? { x: face.uv[i * 2]!, y: 1 - face.uv[i * 2 + 1]!, z: 0 } : { x: .5, y: .5, z: 0 });

describe('essayage photo (photo-tryon-v1)', () => {
  it('sans maquillage (transmittance 1, teinte 0), la photo reste identique', () => {
    const photo = image(200, 200, 97), before = photo.data.slice();
    const stats = applyMakeupToPhoto(photo, frontal, face, overlay(0, 255));
    expect(stats.pixels).toBeGreaterThan(5000);
    expect(stats.changed).toBe(0);
    expect(photo.data).toEqual(before);
  });
  it('un film couvrant remplace la peau par sa teinte, en linéaire', () => {
    const photo = image(200, 200, 97), stats = applyMakeupToPhoto(photo, frontal, face, overlay(128, 0));
    expect(stats.changed).toBe(stats.pixels);
    // Teinte linéaire 128/255 → sRGB 188.
    let wrong = 0; for (let i = 0; i < photo.data.length; i += 4) if (photo.data[i] !== 97 && photo.data[i] !== 188) wrong++;
    expect(wrong).toBe(0);
    expect(stats.backFacing).toBeLessThan(stats.triangles * .02);
  });
  it('une photo en miroir présente l’envers du maillage : rien n’est composé', () => {
    const mirrored = frontal.map(p => ({ ...p, x: 1 - p.x }));
    const stats = applyMakeupToPhoto(image(120, 120), mirrored, face, overlay(128, 0));
    expect(stats.pixels).toBe(0);
  });
  it('refuse un visage incomplet', () => {
    expect(() => applyMakeupToPhoto(image(10, 10), frontal.slice(0, 100), face, overlay(0, 255))).toThrow();
  });
});
