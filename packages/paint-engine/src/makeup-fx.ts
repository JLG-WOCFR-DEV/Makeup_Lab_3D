import type { CosmeticProduct } from '../../domain/src';

/**
 * makeup-fx-v1 — rendu des finis créatifs de l'Atelier FX (lot 30, 3 décembre 2026).
 *
 * Chaque produit à fini FX donne un profil optique par calque. Ces profils se composent par texel exactement comme
 * les poids de `makeup-sparkle-v1` : chaque calque recouvre les précédents selon sa couverture matérielle
 * `1 − exp(−2,3 × (quantité + film))`. Un produit sans fini FX recouvre donc aussi les effets posés dessous.
 *
 * - Duochrome : la teinte réfléchie tourne de `shiftHue` degrés dans le plan (a, b) d'OKLab ; son poids vaut
 *   `shiftStrength × pow(1 − max(N·V, 0), fresnelPower)`.
 * - glitter-brdf-v2 : cellules de Voronoï en UV canonique, une paillette par cellule (selon `density`) avec une
 *   micro-normale aléatoire ; lobe GGX très serré contre le demi-vecteur, d'où un scintillement paillette par
 *   paillette dès que la caméra ou la tête tourne de quelques degrés.
 * - Fluorescence : émission ajoutée seulement quand l'ambiance porte un éclairement ultraviolet (Club UV).
 *
 * Modifier une constante exige un nouveau modèle versionné.
 */
export const MAKEUP_FX_RENDER = {
  model: 'makeup-fx-v1',
  /** Rugosité de la couche interférentielle du duochrome. */
  duochromeRoughness: 0.32,
  /** Gain de saturation de la teinte décalée dans OKLab. */
  duochromeChroma: 1.15,
  glitter: {
    model: 'glitter-brdf-v2',
    /** Taille d'une cellule de Voronoï en mm pour 1 UV ≈ 210 mm de visage. */
    faceMm: 210,
    /** Inclinaison maximale de la micro-normale, en radians (≈ 40° : paillettes cosmétiques irrégulières). */
    tilt: 0.7,
    /** Rugosité GGX (α) d'une paillette : miroir presque parfait. */
    alpha: 0.025,
    /** Rayon d'une paillette, en fraction de cellule. */
    radius: 0.42,
    /**
     * Gain de la lumière clé. Le pic du lobe (1 / πα² ≈ 510) dépasse largement le blanc : c'est le gain qui fixe le
     * rayon visible du reflet, de quelques degrés autour du demi-vecteur. Avec α = 0,045 et un gain de 0,18, la
     * saturation élargissait ce rayon : les mêmes paillettes restaient allumées après 5° de rotation (29 % changées,
     * éclat −49 %, `lot30-fx-drive.mjs`). Réglage retenu : 75 % changées, éclat −91 %.
     */
    gain: 0.03,
    /** Part de la teinte du film dans la couleur du reflet. */
    tint: 0.55,
  },
  fluorescence: {
    /** Gain d'émission par unité d'éclairement UV de l'ambiance. */
    gain: 2.4,
  },
  /** Plafonds d'encodage RGBA8 (repli CPU) : puissance de Fresnel et taille des paillettes. */
  powerScale: 8,
  sizeScale: 1.2,
} as const;

export interface FxProfile {
  /** Teinte décalée, linéaire. */
  shift: [number, number, number];
  strength: number;
  power: number;
  glitter: number;
  sizeMm: number;
  /** Émission UV, linéaire, déjà multipliée par l'intensité. */
  fluorescence: [number, number, number];
  /** Couleur des reflets de paillettes : teinte du produit ramenée à un maximum de 1. */
  tint: [number, number, number];
}
const NONE: FxProfile = {
  shift: [0, 0, 0],
  strength: 0,
  power: 1,
  glitter: 0,
  sizeMm: 0.5,
  fluorescence: [0, 0, 0],
  tint: [1, 1, 1],
};
export const hasFx = (profile: FxProfile) =>
  profile.strength > 0 || profile.glitter > 0 || profile.fluorescence.some(value => value > 0);

export function fxProfile(product: CosmeticProduct): FxProfile {
  const fx = product.fx;
  if (!fx) return NONE;
  const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return {
    shift: fx.duochrome ? duochromeShiftColor(product.parameters.opticalTintLinear, fx.duochrome.shiftHue) : [0, 0, 0],
    strength: fx.duochrome?.shiftStrength ?? 0,
    power: fx.duochrome?.fresnelPower ?? 1,
    glitter: fx.glitter?.density ?? 0,
    sizeMm: fx.glitter?.sizeMm ?? 0.5,
    fluorescence: fx.fluorescence
      ? (fx.fluorescence.emission.map(value => linear(value) * fx.fluorescence!.strength) as [number, number, number])
      : [0, 0, 0],
    tint: chroma(product.parameters.opticalTintLinear),
  };
}
const chroma = (tint: readonly number[]): [number, number, number] => {
  const peak = Math.max(tint[0]!, tint[1]!, tint[2]!, 1e-3);
  return [tint[0]! / peak, tint[1]! / peak, tint[2]! / peak];
};

/** Rotation de teinte dans OKLab (Björn Ottosson), luminance conservée, chroma légèrement renforcé. */
export function duochromeShiftColor(tint: readonly number[], hueDegrees: number): [number, number, number] {
  const [r, g, b] = tint.map(value => Math.max(0, value)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const angle = (hueDegrees * Math.PI) / 180,
    c = Math.cos(angle) * MAKEUP_FX_RENDER.duochromeChroma,
    sn = Math.sin(angle) * MAKEUP_FX_RENDER.duochromeChroma;
  const a2 = A * c - B * sn,
    b2 = A * sn + B * c;
  const l2 = (L + 0.3963377774 * a2 + 0.2158037573 * b2) ** 3,
    m2 = (L - 0.1055613458 * a2 - 0.0638541728 * b2) ** 3,
    s2 = (L - 0.0894841775 * a2 - 1.291485548 * b2) ** 3;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return [
    clamp(4.0767416621 * l2 - 3.3077115913 * m2 + 0.2309699292 * s2),
    clamp(-1.2684380046 * l2 + 2.6097574011 * m2 - 0.3413193965 * s2),
    clamp(-0.0041960863 * l2 - 0.7034186147 * m2 + 1.707614701 * s2),
  ];
}

/** Poids angulaire du duochrome : nul de face, croissant vers les bords du visage. */
export const fresnelWeight = (nDotV: number, power: number) => Math.pow(1 - Math.max(nDotV, 0), power);

/** Hachage déterministe d'une cellule (mêmes constantes que le shader). */
export function cellHash(x: number, y: number, seed: number) {
  const value = Math.sin(x * (127.1 + seed * 7.13) + y * (311.7 - seed * 3.71)) * 43758.5453;
  return value - Math.floor(value);
}
/** Paillette d'une cellule de Voronoï : point de germe, présence et micro-normale (repère tangent local). */
export function glitterFlake(cellX: number, cellY: number, density: number) {
  const present = cellHash(cellX, cellY, 21) < density;
  const seed: [number, number] = [cellHash(cellX, cellY, 22), cellHash(cellX, cellY, 23)];
  const azimuth = cellHash(cellX, cellY, 24) * Math.PI * 2,
    tilt = Math.sqrt(cellHash(cellX, cellY, 25)) * MAKEUP_FX_RENDER.glitter.tilt;
  return {
    present,
    seed,
    normal: [Math.sin(tilt) * Math.cos(azimuth), Math.sin(tilt) * Math.sin(azimuth), Math.cos(tilt)] as const,
  };
}
/** Cellule de Voronoï la plus proche (3 × 3 voisines) d'un point exprimé en cellules. */
export function nearestFlake(px: number, py: number) {
  const ix = Math.floor(px),
    iy = Math.floor(py);
  let best = Infinity,
    bx = ix,
    by = iy;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const x = ix + dx,
        y = iy + dy;
      const gx = x + cellHash(x, y, 22),
        gy = y + cellHash(x, y, 23);
      const d = (px - gx) ** 2 + (py - gy) ** 2;
      if (d < best) {
        best = d;
        bx = x;
        by = y;
      }
    }
  return { x: bx, y: by, distance: Math.sqrt(best) };
}
/** Distribution GGX normalisée D(m·h) d'une paillette. */
export function ggx(nDotH: number, alpha = MAKEUP_FX_RENDER.glitter.alpha) {
  const c = Math.max(nDotH, 0),
    a2 = alpha * alpha,
    d = c * c * (a2 - 1) + 1;
  return a2 / (Math.PI * d * d);
}
/**
 * Référence CPU de glitter-brdf-v2 en repère tangent (normale de peau = +z) : énergie réfléchie au point UV pour
 * une lumière `l` et une vue `v` unitaires. Sert aux tests ; le shader suit les mêmes étapes.
 */
export function glitterResponse(
  u: number,
  v: number,
  density: number,
  sizeMm: number,
  l: readonly [number, number, number],
  view: readonly [number, number, number],
) {
  const cells = MAKEUP_FX_RENDER.glitter.faceMm / sizeMm;
  const flake = nearestFlake(u * cells, v * cells);
  const shape = glitterFlake(flake.x, flake.y, density);
  if (!shape.present || flake.distance > MAKEUP_FX_RENDER.glitter.radius) return 0;
  const h = [l[0] + view[0], l[1] + view[1], l[2] + view[2]];
  const length = Math.hypot(h[0]!, h[1]!, h[2]!) || 1;
  const nh = (shape.normal[0] * h[0]! + shape.normal[1] * h[1]! + shape.normal[2] * h[2]!) / length;
  return ggx(nh) * MAKEUP_FX_RENDER.glitter.gain * Math.max(l[2], 0);
}
