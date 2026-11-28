import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { PigmentModel } from '../../../packages/paint-engine/src/optics';

/**
 * Essayage photo (`photo-tryon-v1`, lot 5.3) : projection d'un MakeupLook composé sur une photo fixe, entièrement dans
 * le navigateur. Les 468 premiers repères de MediaPipe FaceLandmarker suivent l'ordre des sommets du maillage canonique :
 * chaque triangle canonique est rastérisé dans la photo et ses pixels lisent le calque de maquillage en UV1
 * (`u = (x + 0,5) / taille`, `v = 1 − (y + 0,5) / taille`, comme `classifyCells`). Un z-buffer garde la surface la plus
 * proche. Composition en linéaire : alpha → teinte + T·photo ; Kubelka-Munk → R + T²·photo / (1 − R·photo), comme le
 * shader de peau. Ce n'est ni un suivi vidéo ni une relighting : la lumière de la photo n'est pas estimée.
 */
export interface Landmark { x: number; y: number; z: number }
export interface MakeupOverlay { size: number; color: Uint8Array; transmit: Uint8Array; model: PigmentModel }
export interface TryOnStats { triangles: number; backFacing: number; pixels: number; changed: number }

const toLinear = (c: number) => { const v = c / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i));
const toSRGB = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)));

/** Lecture bilinéaire de l'atlas (canal `c` de 0 à 3), en [0, 1]. */
function sample(buffer: Uint8Array, size: number, u: number, v: number, out: Float32Array) {
  const x = Math.min(size - 1, Math.max(0, u * size - .5)), y = Math.min(size - 1, Math.max(0, (1 - v) * size - .5));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const a = (y0 * size + x0) * 4, b = (y0 * size + x1) * 4, c = (y1 * size + x0) * 4, d = (y1 * size + x1) * 4;
  for (let k = 0; k < 4; k++) out[k] = ((buffer[a + k]! * (1 - fx) + buffer[b + k]! * fx) * (1 - fy) + (buffer[c + k]! * (1 - fx) + buffer[d + k]! * fx) * fy) / 255;
}

/**
 * Compose le maquillage sur `photo` (modifiée en place) et renvoie des statistiques. `landmarks` en coordonnées
 * normalisées de MediaPipe (x, y dans [0, 1], z relatif, plus petit = plus proche).
 */
export function applyMakeupToPhoto(photo: ImageData, landmarks: readonly Landmark[], face: CanonicalFace, overlay: MakeupOverlay): TryOnStats {
  if (landmarks.length < 468) throw new Error('Il faut les 468 repères du maillage canonique.');
  const { width, height, data } = photo, depth = new Float32Array(width * height).fill(Infinity);
  const uvAt = new Float32Array(width * height * 2).fill(-1);
  const px = (i: number) => landmarks[i]!.x * width, py = (i: number) => landmarks[i]!.y * height;
  let backFacing = 0;
  for (let t = 0; t < face.indices.length; t += 3) {
    const i0 = face.indices[t]!, i1 = face.indices[t + 1]!, i2 = face.indices[t + 2]!;
    const x0 = px(i0), y0 = py(i0), x1 = px(i1), y1 = py(i1), x2 = px(i2), y2 = py(i2);
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    // UV : v monte ; image : y descend. Un triangle vu de face a donc l'orientation inverse de celle de ses UV.
    if (!area || Math.sign(area) === Math.sign(signedArea(face, t))) { backFacing++; continue; }
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
    const z0 = landmarks[i0]!.z, z1 = landmarks[i1]!.z, z2 = landmarks[i2]!.z;
    const u0 = face.uv[i0 * 2]!, v0 = face.uv[i0 * 2 + 1]!, u1 = face.uv[i1 * 2]!, v1 = face.uv[i1 * 2 + 1]!, u2 = face.uv[i2 * 2]!, v2 = face.uv[i2 * 2 + 1]!;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const cx = x + .5, cy = y + .5;
      const w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) / area, w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) / area, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * z0 + w1 * z1 + w2 * z2, p = y * width + x;
      if (z >= depth[p]!) continue;
      depth[p] = z; uvAt[p * 2] = w0 * u0 + w1 * u1 + w2 * u2; uvAt[p * 2 + 1] = w0 * v0 + w1 * v1 + w2 * v2;
    }
  }
  const tint = new Float32Array(4), trans = new Float32Array(4), km = overlay.model === 'pigment-km-v1';
  let pixels = 0, changed = 0;
  for (let p = 0; p < width * height; p++) {
    const u = uvAt[p * 2]!; if (u < 0) continue;
    pixels++;
    sample(overlay.color, overlay.size, u, uvAt[p * 2 + 1]!, tint); sample(overlay.transmit, overlay.size, u, uvAt[p * 2 + 1]!, trans);
    let moved = false;
    for (let c = 0; c < 3; c++) {
      const i = p * 4 + c, skin = LINEAR[data[i]!]!;
      const out = km ? tint[c]! + trans[c]! * skin / Math.max(1e-6, 1 - tint[c]! * skin) : tint[c]! + trans[c]! * skin;
      const next = toSRGB(out); if (next !== data[i]) { data[i] = next; moved = true; }
    }
    if (moved) changed++;
  }
  return { triangles: face.indices.length / 3, backFacing, pixels, changed };
}

/** Aire signée du triangle `t` dans le plan des UV canoniques. */
function signedArea(face: CanonicalFace, t: number) {
  const a = face.indices[t]! * 2, b = face.indices[t + 1]! * 2, c = face.indices[t + 2]! * 2, uv = face.uv;
  return (uv[b]! - uv[a]!) * (uv[c + 1]! - uv[a + 1]!) - (uv[c]! - uv[a]!) * (uv[b + 1]! - uv[a + 1]!);
}
