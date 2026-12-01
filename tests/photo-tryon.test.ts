import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { applyMakeupToPhoto, composeMakeup, PHOTO_LIGHT, type MakeupOverlay } from '../apps/web-studio/src/photo-tryon';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 64;
const image = (w: number, h: number, value = 128) =>
  ({
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4).fill(value),
    colorSpace: 'srgb',
  }) as unknown as ImageData;
const overlay = (tint: number, transmit: number): MakeupOverlay => ({
  size,
  color: new Uint8Array(size * size * 4).fill(tint),
  transmit: new Uint8Array(size * size * 4).fill(transmit),
  model: 'alpha',
});
// Repères posés à l'emplacement de leurs UV : la photo est l'atlas lui-même, vu de face.
const frontal = Array.from({ length: 478 }, (_, i) =>
  i < 468 ? { x: face.uv[i * 2]!, y: 1 - face.uv[i * 2 + 1]!, z: 0 } : { x: 0.5, y: 0.5, z: 0 },
);

describe('essayage photo (photo-tryon-v1)', () => {
  it('sans maquillage (transmittance 1, teinte 0), la photo reste identique', () => {
    const photo = image(200, 200, 97),
      before = photo.data.slice();
    const stats = applyMakeupToPhoto(photo, frontal, face, overlay(0, 255));
    expect(stats.pixels).toBeGreaterThan(5000);
    expect(stats.changed).toBe(0);
    expect(photo.data).toEqual(before);
  });
  it('un film couvrant remplace la peau par sa teinte, en linéaire', () => {
    const photo = image(200, 200, 97),
      stats = applyMakeupToPhoto(photo, frontal, face, overlay(128, 0));
    expect(stats.changed).toBe(stats.pixels);
    // Teinte linéaire 128/255 → sRGB 188.
    let wrong = 0;
    for (let i = 0; i < photo.data.length; i += 4) if (photo.data[i] !== 97 && photo.data[i] !== 188) wrong++;
    expect(wrong).toBe(0);
    expect(stats.backFacing).toBeLessThan(stats.triangles * 0.02);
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

describe('essayage photo, lumière estimée (photo-tryon-v2)', () => {
  const kmOverlay = (tint: number, transmit: number): MakeupOverlay => ({
    ...overlay(tint, transmit),
    model: 'pigment-km-v1',
  });
  it('photo uniforme et sclérotique grise : v2 rend exactement v1, et sans film la photo ne change pas', () => {
    for (const make of [overlay, kmOverlay])
      for (const [tint, transmit] of [
        [128, 0],
        [60, 140],
        [0, 255],
      ] as const) {
        const a = image(200, 200, 97),
          b = image(200, 200, 97);
        applyMakeupToPhoto(a, frontal, face, make(tint, transmit));
        const stats = applyMakeupToPhoto(b, frontal, face, make(tint, transmit), 'photo-tryon-v2');
        expect(b.data).toEqual(a.data);
        expect(stats.light?.white).toEqual([1, 1, 1]);
        expect(stats.light?.scleraPixels).toBeGreaterThanOrEqual(PHOTO_LIGHT.minSclera);
      }
    const photo = image(200, 200, 97);
    for (let i = 0; i < photo.data.length; i += 4) photo.data[i] = (i / 4) % 200 < 100 ? 210 : 40;
    const before = photo.data.slice();
    applyMakeupToPhoto(photo, frontal, face, overlay(0, 255), 'photo-tryon-v2');
    expect(photo.data).toEqual(before);
  });
  it('un fard couvrant s’assombrit du côté de la photo dans l’ombre, pas en v1', () => {
    const shade = (photo: ImageData) => {
      for (let p = 0; p < photo.width * photo.height; p++)
        if (p % photo.width >= photo.width * 0.62) photo.data.fill(45, p * 4, p * 4 + 3);
      return photo;
    };
    const v1 = shade(image(200, 200, 150)),
      v2 = shade(image(200, 200, 150));
    applyMakeupToPhoto(v1, frontal, face, overlay(128, 0));
    applyMakeupToPhoto(v2, frontal, face, overlay(128, 0), 'photo-tryon-v2');
    // Joues symétriques : (0,25 ; 0,45) à gauche de l'image (éclairée), (0,75 ; 0,45) à droite (ombre).
    const at = (photo: ImageData, x: number) => photo.data[(Math.round(0.55 * 200) * 200 + Math.round(x * 200)) * 4]!;
    expect(at(v1, 0.25)).toBe(188);
    expect(at(v1, 0.75)).toBe(188);
    expect(Math.abs(at(v2, 0.25) - 188)).toBeLessThanOrEqual(1);
    expect(at(v2, 0.75)).toBeLessThan(130);
  });
  it('une sclérotique chaude réchauffe la teinte posée', () => {
    const photo = image(200, 200, 150);
    for (let p = 0; p < 200 * 200; p++) {
      const y = Math.floor(p / 200) / 200;
      if (y > 0.3 && y < 0.42) {
        photo.data[p * 4] = 250;
        photo.data[p * 4 + 1] = 230;
        photo.data[p * 4 + 2] = 190;
      }
    }
    const stats = applyMakeupToPhoto(photo, frontal, face, overlay(128, 0), 'photo-tryon-v2');
    expect(stats.light!.white[0]).toBeGreaterThan(1);
    expect(stats.light!.white[2]).toBeLessThan(1);
    const i = (Math.round(0.62 * 200) * 200 + 50) * 4;
    expect(photo.data[i]!).toBeGreaterThan(photo.data[i + 2]!);
  });
});

it('conserve les octets sRGB de part et d’autre des 255 seuils d’arrondi', () => {
  const values = [-1, 0, 1, 2];
  for (let byte = 0; byte < 255; byte++) {
    const srgb = (byte + 0.5) / 255;
    const linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    values.push(linear - 1e-7, linear, linear + 1e-7);
  }
  const gain = Float32Array.from(values),
    n = gain.length;
  const data = new Uint8ClampedArray(n * 4);
  const light = { white: [1, 1, 1] as [number, number, number], reference: 0.5, scleraPixels: 0, radius: 1 };
  composeMakeup(data, new Float32Array(n * 2), overlay(255, 0), { gain, light });
  const expected = Uint8ClampedArray.from(gain, v =>
    Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)),
  );
  expect(data.filter((_, i) => i % 4 === 0)).toEqual(expected);
});
