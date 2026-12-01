import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { PigmentModel } from '../../../packages/paint-engine/src/optics';

/**
 * Essayage photo (`photo-tryon-v1`, lot 5.3) : projection d'un MakeupLook composé sur une photo fixe, entièrement dans
 * le navigateur. Les 468 premiers repères de MediaPipe FaceLandmarker suivent l'ordre des sommets du maillage canonique :
 * chaque triangle canonique est rastérisé dans la photo et ses pixels lisent le calque de maquillage en UV1
 * (`u = (x + 0,5) / taille`, `v = 1 − (y + 0,5) / taille`, comme `classifyCells`). Un z-buffer garde la surface la plus
 * proche. Composition en linéaire : alpha → teinte + T·photo ; Kubelka-Munk → R + T²·photo / (1 − R·photo), comme le
 * shader de peau. Ce n'est ni un suivi vidéo ni une relighting : en v1, la lumière de la photo n'est pas estimée.
 *
 * `photo-tryon-v2` (option, v1 sans option) : estimation simple et locale de la lumière de la photo. Le film composé
 * décrit une réflectance sous une lumière blanche unité ; sur la photo, la peau vaut albédo × éclairement E. v2 estime
 * E = gain d'ombrage × blanc : le blanc vient de la sclérotique (pixels les plus clairs des contours d'yeux de
 * MediaPipe, adaptation partielle `PHOTO_LIGHT.adaptation`), le gain de la luminance de la peau lissée sur
 * `PHOTO_LIGHT.blur` de la largeur du visage, rapportée à sa médiane. Composition : E·(teinte + T·a), a = photo / E,
 * soit E·teinte + T·photo : un fard dans l'ombre s'assombrit, un éclairage chaud le réchauffe. Avec
 * E = 1 (photo uniforme, sclérotique grise), v2 rend exactement v1. Pas de relighting directionnel ni de reflets.
 */
export type PhotoTryOnModel = 'photo-tryon-v1' | 'photo-tryon-v2';
/** Constantes versionnées de photo-tryon-v2 : en changer une exige un nouveau modèle. */
export const PHOTO_LIGHT = {
  model: 'photo-tryon-v2',
  blur: 0.07,
  reference: 0.5,
  gain: [0.3, 1.6],
  scleraShare: 0.3,
  minSclera: 24,
  adaptation: 0.75,
} as const;
const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const LEFT_EYE = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
export interface PhotoLight {
  white: [number, number, number];
  reference: number;
  scleraPixels: number;
  radius: number;
}
export interface Landmark {
  x: number;
  y: number;
  z: number;
}
export interface MakeupOverlay {
  size: number;
  color: Uint8Array;
  transmit: Uint8Array;
  model: PigmentModel;
}
export interface TryOnStats {
  triangles: number;
  backFacing: number;
  pixels: number;
  changed: number;
  light?: PhotoLight;
}

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i));
const toSRGB = (v: number) =>
  Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

/** Lecture bilinéaire de l'atlas (canal `c` de 0 à 3), en [0, 1]. */
function sample(buffer: Uint8Array, size: number, u: number, v: number, out: Float32Array) {
  const x = Math.min(size - 1, Math.max(0, u * size - 0.5)),
    y = Math.min(size - 1, Math.max(0, (1 - v) * size - 0.5));
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    x1 = Math.min(size - 1, x0 + 1),
    y1 = Math.min(size - 1, y0 + 1),
    fx = x - x0,
    fy = y - y0;
  const a = (y0 * size + x0) * 4,
    b = (y0 * size + x1) * 4,
    c = (y1 * size + x0) * 4,
    d = (y1 * size + x1) * 4;
  for (let k = 0; k < 4; k++)
    out[k] =
      ((buffer[a + k]! * (1 - fx) + buffer[b + k]! * fx) * (1 - fy) +
        (buffer[c + k]! * (1 - fx) + buffer[d + k]! * fx) * fy) /
      255;
}

/**
 * Compose le maquillage sur `photo` (modifiée en place) et renvoie des statistiques. `landmarks` en coordonnées
 * normalisées de MediaPipe (x, y dans [0, 1], z relatif, plus petit = plus proche).
 */
export function applyMakeupToPhoto(
  photo: ImageData,
  landmarks: readonly Landmark[],
  face: CanonicalFace,
  overlay: MakeupOverlay,
  model: PhotoTryOnModel = 'photo-tryon-v1',
): TryOnStats {
  if (landmarks.length < 468) throw new Error('Il faut les 468 repères du maillage canonique.');
  const { width, height, data } = photo,
    depth = new Float32Array(width * height).fill(Infinity);
  const uvAt = new Float32Array(width * height * 2).fill(-1);
  const px = (i: number) => landmarks[i]!.x * width,
    py = (i: number) => landmarks[i]!.y * height;
  let backFacing = 0;
  for (let t = 0; t < face.indices.length; t += 3) {
    const i0 = face.indices[t]!,
      i1 = face.indices[t + 1]!,
      i2 = face.indices[t + 2]!;
    const x0 = px(i0),
      y0 = py(i0),
      x1 = px(i1),
      y1 = py(i1),
      x2 = px(i2),
      y2 = py(i2);
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    // UV : v monte ; image : y descend. Un triangle vu de face a donc l'orientation inverse de celle de ses UV.
    if (!area || Math.sign(area) === Math.sign(signedArea(face, t))) {
      backFacing++;
      continue;
    }
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))),
      maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))),
      maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
    const z0 = landmarks[i0]!.z,
      z1 = landmarks[i1]!.z,
      z2 = landmarks[i2]!.z;
    const u0 = face.uv[i0 * 2]!,
      v0 = face.uv[i0 * 2 + 1]!,
      u1 = face.uv[i1 * 2]!,
      v1 = face.uv[i1 * 2 + 1]!,
      u2 = face.uv[i2 * 2]!,
      v2 = face.uv[i2 * 2 + 1]!;
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const cx = x + 0.5,
          cy = y + 0.5;
        const w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) / area,
          w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) / area,
          w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * z0 + w1 * z1 + w2 * z2,
          p = y * width + x;
        if (z >= depth[p]!) continue;
        depth[p] = z;
        uvAt[p * 2] = w0 * u0 + w1 * u1 + w2 * u2;
        uvAt[p * 2 + 1] = w0 * v0 + w1 * v1 + w2 * v2;
      }
  }
  const tint = new Float32Array(4),
    trans = new Float32Array(4),
    km = overlay.model === 'pigment-km-v1';
  const lit = model === 'photo-tryon-v2' ? estimateLight(photo, landmarks, uvAt) : null;
  let pixels = 0,
    changed = 0;
  for (let p = 0; p < width * height; p++) {
    const u = uvAt[p * 2]!;
    if (u < 0) continue;
    pixels++;
    sample(overlay.color, overlay.size, u, uvAt[p * 2 + 1]!, tint);
    sample(overlay.transmit, overlay.size, u, uvAt[p * 2 + 1]!, trans);
    let moved = false;
    for (let c = 0; c < 3; c++) {
      const i = p * 4 + c,
        photoSkin = LINEAR[data[i]!]!;
      // v1 : E = 1. v2 : E = gain local × blanc, albédo a = photo / E ; E·T·a = T·photo, donc sans film la photo reste
      // identique. Seul l'albédo lu par le dénominateur de Kubelka-Munk est borné à 1.
      const e = lit ? lit.gain[p]! * lit.light.white[c]! : 1,
        albedo = lit ? Math.min(1, photoSkin / e) : photoSkin;
      const out = e * tint[c]! + (trans[c]! * photoSkin) / (km ? Math.max(1e-6, 1 - tint[c]! * albedo) : 1);
      const next = toSRGB(out);
      if (next !== data[i]) {
        data[i] = next;
        moved = true;
      }
    }
    if (moved) changed++;
  }
  return { triangles: face.indices.length / 3, backFacing, pixels, changed, ...(lit ? { light: lit.light } : {}) };
}

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function inside(x: number, y: number, polygon: readonly [number, number][]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!,
      [xj, yj] = polygon[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** photo-tryon-v2 : gain d'ombrage par pixel du visage et blanc de la sclérotique, sans rien envoyer ni stocker. */
export function estimateLight(photo: ImageData, landmarks: readonly Landmark[], uvAt: Float32Array) {
  const { width, height, data } = photo,
    n = width * height,
    y = new Float32Array(n),
    weight = new Float32Array(n),
    skin: number[] = [];
  for (let p = 0; p < n; p++)
    if (uvAt[p * 2]! >= 0) {
      y[p] = luminance(LINEAR[data[p * 4]!]!, LINEAR[data[p * 4 + 1]!]!, LINEAR[data[p * 4 + 2]!]!);
      weight[p] = 1;
      skin.push(y[p]!);
    }
  skin.sort((a, b) => a - b);
  // Référence = médiane de la peau : en moyenne le maquillage garde l'intensité de v1, les ombres l'abaissent, les zones
  // plus éclairées le relèvent (au plus ×1,6).
  const reference = Math.max(1e-4, skin[Math.floor(skin.length * PHOTO_LIGHT.reference)] ?? 1);
  let minX = Infinity,
    maxX = -Infinity;
  for (let i = 0; i < 468; i++) {
    minX = Math.min(minX, landmarks[i]!.x * width);
    maxX = Math.max(maxX, landmarks[i]!.x * width);
  }
  const radius = Math.max(2, Math.round((maxX - minX) * PHOTO_LIGHT.blur));
  // Moyenne de la luminance sur les seuls pixels du visage (fenêtre carrée séparable, normalisée par le masque).
  const blur = (values: Float32Array, horizontal: boolean) => {
    const out = new Float32Array(n),
      lines = horizontal ? height : width,
      length = horizontal ? width : height;
    for (let line = 0; line < lines; line++) {
      const at = (k: number) => (horizontal ? line * width + k : k * width + line);
      let sum = 0;
      for (let k = 0; k < Math.min(length, radius + 1); k++) sum += values[at(k)]!;
      for (let k = 0; k < length; k++) {
        out[at(k)] = sum;
        if (k + radius + 1 < length) sum += values[at(k + radius + 1)]!;
        if (k - radius >= 0) sum -= values[at(k - radius)]!;
      }
    }
    return out;
  };
  const num = blur(blur(y, true), false),
    den = blur(blur(weight, true), false),
    gain = new Float32Array(n);
  const [low, high] = PHOTO_LIGHT.gain;
  for (let p = 0; p < n; p++)
    if (weight[p]) gain[p] = Math.min(high, Math.max(low, num[p]! / Math.max(1e-6, den[p]!) / reference));
  // Blanc : part la plus claire des pixels compris dans les deux contours d'yeux.
  const sclera: [number, number, number, number][] = [];
  for (const eye of [RIGHT_EYE, LEFT_EYE]) {
    const polygon = eye.map(i => [landmarks[i]!.x * width, landmarks[i]!.y * height] as [number, number]);
    const xs = polygon.map(([x]) => x),
      ys = polygon.map(([, v]) => v);
    for (
      let py = Math.max(0, Math.floor(Math.min(...ys)));
      py <= Math.min(height - 1, Math.ceil(Math.max(...ys)));
      py++
    )
      for (
        let px = Math.max(0, Math.floor(Math.min(...xs)));
        px <= Math.min(width - 1, Math.ceil(Math.max(...xs)));
        px++
      ) {
        if (!inside(px + 0.5, py + 0.5, polygon)) continue;
        const i = (py * width + px) * 4,
          r = LINEAR[data[i]!]!,
          g = LINEAR[data[i + 1]!]!,
          b = LINEAR[data[i + 2]!]!;
        sclera.push([luminance(r, g, b), r, g, b]);
      }
  }
  sclera.sort((a, b) => b[0] - a[0]);
  const kept = sclera.slice(0, Math.floor(sclera.length * PHOTO_LIGHT.scleraShare));
  let white: [number, number, number] = [1, 1, 1];
  if (kept.length >= PHOTO_LIGHT.minSclera) {
    const mean = [1, 2, 3].map(k => kept.reduce((sum, entry) => sum + entry[k]!, 0) / kept.length) as [
      number,
      number,
      number,
    ];
    const level = Math.max(1e-6, luminance(...mean));
    white = mean.map(c => 1 + PHOTO_LIGHT.adaptation * (c / level - 1)) as [number, number, number];
  }
  return { gain, light: { white, reference, scleraPixels: kept.length, radius } satisfies PhotoLight };
}

/** Aire signée du triangle `t` dans le plan des UV canoniques. */
function signedArea(face: CanonicalFace, t: number) {
  const a = face.indices[t]! * 2,
    b = face.indices[t + 1]! * 2,
    c = face.indices[t + 2]! * 2,
    uv = face.uv;
  return (uv[b]! - uv[a]!) * (uv[c + 1]! - uv[a + 1]!) - (uv[c]! - uv[a]!) * (uv[b + 1]! - uv[a + 1]!);
}
