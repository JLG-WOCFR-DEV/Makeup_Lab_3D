import * as THREE from 'three/webgpu';
import { float, luminance, mix, smoothstep, uniform, vec3 } from 'three/tsl';

/**
 * Couleur de l’iris MetaHuman, affichage uniquement (hors look et projet).
 * The Epic texture keeps the pupil, the fibres and the limbal ring through its luminance, divided by the
 * mean luminance of that texture's iris: a preset gives the same mean colour on every face.
 * Radii measured on the five Epic textures: pupil < 0.04 UV, iris to ≈ 0.14, amber limbus to ≈ 0.155, neutral beyond 0.16.
 */
export const EYE_COLOR_V1 = {
  model: 'eye-color-v1',
  /** Iris annulus where the mean luminance is measured, in UV from the pupil centre. */
  measure: { inner: .05, outer: .125 },
  /** Soft edge of the recoloured iris toward the sclera, in UV from the pupil centre. */
  edge: { inner: .135, outer: .15 },
  /** Beyond the iris, the amber of the Epic limbus fades to grey up to this radius (cornea border ≈ 0.17). */
  rimOuter: .17,
  /** Bound of the luminance ratio, so the iris–sclera blend never turns into a bright halo. */
  maxDetail: 2.5,
  /** Mean linear luminance used when the texture cannot be read (no canvas). */
  fallbackLuminance: .08,
} as const;

/** v2 : albédo bleu plus profond et moins saturé, toujours modulé par l’éclairage. */
export const EYE_COLOR_V2 = { ...EYE_COLOR_V1, model: 'eye-color-v2' } as const;
/** v3 : gris, vert et noisette moins clairs ; le vert et le noisette sont aussi moins saturés. */
export const EYE_COLOR = { ...EYE_COLOR_V2, model: 'eye-color-v3' } as const;
export type EyeColorModel = typeof EYE_COLOR_V1.model | typeof EYE_COLOR_V2.model | typeof EYE_COLOR.model;

/** Mean iris colours in sRGB; `native` keeps the Epic texture. */
export const EYE_COLORS_V1 = [
  { id: 'blue', label: 'Bleu', srgb: '#6a8fb3' },
  { id: 'grey', label: 'Gris', srgb: '#8b969e' },
  { id: 'green', label: 'Vert', srgb: '#6f8c5c' },
  { id: 'hazel', label: 'Noisette', srgb: '#8c6c3e' },
  { id: 'brown', label: 'Marron', srgb: '#5c3b22' },
  { id: 'native', label: 'Texture Epic', srgb: null },
] as const;
export const EYE_COLORS_V2 = [
  { ...EYE_COLORS_V1[0], srgb: '#4c6576' },
  ...EYE_COLORS_V1.slice(1),
] as const;
export const EYE_COLORS = [
  EYE_COLORS_V2[0],
  { ...EYE_COLORS_V1[1], srgb: '#60686d' },
  { ...EYE_COLORS_V1[2], srgb: '#55634b' },
  { ...EYE_COLORS_V1[3], srgb: '#705b3f' },
  EYE_COLORS_V1[4],
  EYE_COLORS_V1[5],
] as const;
export type EyeColorId = typeof EYE_COLORS[number]['id'];
export function isEyeColor(value: unknown): value is EyeColorId { return EYE_COLORS.some(color => color.id === value); }

const tint = uniform(new THREE.Color(EYE_COLORS[0].srgb)), amount = uniform(1);
/** Shared by every eye material, like the hair tint. */
export function setEyeColor(id: EyeColorId, model: EyeColorModel = EYE_COLOR.model) {
  const palette = model === 'eye-color-v1' ? EYE_COLORS_V1 : model === 'eye-color-v2' ? EYE_COLORS_V2 : EYE_COLORS;
  const { srgb } = palette.find(color => color.id === id)!;
  amount.value = srgb ? 1 : 0;
  if (srgb) tint.value.set(srgb);
}

const toLinear = (c: number) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
/** Mean linear Rec. 709 luminance of the iris annulus of sRGB RGBA pixels (pupil at the image centre). */
export function irisLuminanceOf(data: ArrayLike<number>, width: number, height: number) {
  const { inner, outer } = EYE_COLOR.measure;
  let sum = 0, count = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const r = Math.hypot((x + .5) / width - .5, (y + .5) / height - .5);
    if (r < inner || r >= outer) continue;
    const i = (y * width + x) * 4;
    sum += .2126 * toLinear(data[i]! / 255) + .7152 * toLinear(data[i + 1]! / 255) + .0722 * toLinear(data[i + 2]! / 255); count++;
  }
  return count ? sum / count : EYE_COLOR.fallbackLuminance;
}
/** Mean iris luminance of an eye texture, read once on a 128² canvas. */
export function irisLuminance(map: THREE.Texture) {
  try {
    const size = 128, canvas = new OffscreenCanvas(size, size), context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(map.image as CanvasImageSource, 0, 0, size, size);
    return Math.max(irisLuminanceOf(context.getImageData(0, 0, size, size).data, size, size), 1e-3);
  } catch { return EYE_COLOR.fallbackLuminance; }
}

/** `base` is the linear texture colour read at `irisUV`; `meanLuminance` comes from irisLuminance(). */
export function eyeColorNode(base: THREE.Node<'vec3'>, irisUV: THREE.Node<'vec2'>, meanLuminance: number) {
  const { edge, rimOuter, maxDetail } = EYE_COLOR;
  const radius = irisUV.sub(.5).length(), grey = luminance(base);
  const iris = float(1).sub(smoothstep(edge.inner, edge.outer, radius)).mul(amount);
  const rim = float(1).sub(smoothstep(edge.outer, rimOuter, radius)).mul(amount);
  const detail = grey.div(meanLuminance).min(maxDetail);
  return mix(mix(base, vec3(grey), rim), tint.mul(detail), iris);
}
