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
