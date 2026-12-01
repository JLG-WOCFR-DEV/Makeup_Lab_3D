import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { applyMakeupToPhoto, type MakeupOverlay, type PhotoTryOnModel } from '../apps/web-studio/src/photo-tryon';

/**
 * Empreintes de `photo-tryon-v1` et `photo-tryon-v2`, relevées avec le code du 28 novembre (b7b3c4e) avant le découpage
 * du lot 6 (`camera-tryon-v1`). Photo, repères et calque synthétiques et déterministes : la refonte doit rendre ces
 * octets au bit près.
 */
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
function photo(width: number, height: number) {
  const next = random(7),
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4,
        shade = 60 + 150 * (x / width) * (0.6 + 0.4 * Math.sin(y / 17));
      data[i] = shade + 30 * next();
      data[i + 1] = shade * 0.8 + 20 * next();
      data[i + 2] = shade * 0.7 + 20 * next();
      data[i + 3] = 255;
    }
  return { width, height, data, colorSpace: 'srgb' } as unknown as ImageData;
}
function overlay(model: MakeupOverlay['model']): MakeupOverlay {
  const size = 64,
    next = random(11),
    color = new Uint8Array(size * size * 4),
    transmit = new Uint8Array(size * size * 4);
  for (let i = 0; i < color.length; i++) {
    color[i] = Math.floor(next() * 160);
    transmit[i] = Math.floor(next() * 256);
  }
  return { size, color, transmit, model };
}
const angle = 0.12,
  landmarks = Array.from({ length: 478 }, (_, i) => {
    if (i >= 468) return { x: 0.5, y: 0.5, z: 0 };
    const u = face.uv[i * 2]! - 0.5,
      v = 0.5 - face.uv[i * 2 + 1]!;
    return {
      x: 0.5 + 0.8 * (u * Math.cos(angle) - v * Math.sin(angle)),
      y: 0.52 + 0.8 * (u * Math.sin(angle) + v * Math.cos(angle)),
      z: 0.05 * Math.sin(i),
    };
  });
const digest = (model: PhotoTryOnModel, pigments: MakeupOverlay['model']) => {
  const image = photo(181, 203);
  applyMakeupToPhoto(image, landmarks, face, overlay(pigments), model);
  return createHash('sha256').update(image.data).digest('hex').slice(0, 16);
};

describe('empreintes de l’essayage photo (v1 et v2 au bit près)', () => {
  it('rend les mêmes octets que le code d’origine', () => {
    expect({
      v1alpha: digest('photo-tryon-v1', 'alpha'),
      v1km: digest('photo-tryon-v1', 'pigment-km-v1'),
      v2alpha: digest('photo-tryon-v2', 'alpha'),
      v2km: digest('photo-tryon-v2', 'pigment-km-v1'),
    }).toMatchInlineSnapshot(`
      {
        "v1alpha": "8850cf0f6c87e6e1",
        "v1km": "c5f6937128ec8a31",
        "v2alpha": "a9a1949ad433d325",
        "v2km": "159071b9877baad6",
      }
    `);
  });
});
