/**
 * hairline-recession-v1 : réglage en temps réel de l'implantation frontale, du recul des tempes,
 * de la douceur de lisière et de la densité globale sur les coiffures en vraies mèches.
 * Hors look et hors projet (réglage de rendu persisté dans `makeup-lab.hairline.v1`).
 */
import { HEAD_CENTRE } from './hair-scalp-geometry';

export const HAIRLINE_RECESSION = {
  model: 'hairline-recession-v1',
  maxFrontMm: 25,
  maxTempleMm: 30,
  maxSoftEdgeMm: 15,
  minDensity: 25,
  maxDensity: 100,
  /** Rayon moyen du crâne neutre en millimètres, pour convertir les angles polaires en distance sur la peau. */
  skullRadiusMm: 92,
  /** Demi-ouverture azimutale couvrant le front et les deux golfes temporaux (±78°). */
  frontHalfAngleRad: 1.36,
  /** Nombre de secteurs d'azimut utilisés pour repérer la ligne d'implantation réelle de chaque coupe. */
  bins: 32,
} as const;

export interface HairlineSettings {
  /** Recul du front au centre, en millimètres (0 à 25). */
  frontMm: number;
  /** Recul de la tempe gauche (côté sujet, +X), en millimètres (0 à 30). */
  leftTempleMm: number;
  /** Recul de la tempe droite (côté sujet, −X), en millimètres (0 à 30). */
  rightTempleMm: number;
  /** Largeur du dégradé progressif de la lisière, en millimètres (0 à 15). */
  softEdgeMm: number;
  /** Densité globale des mèches, en pourcentage (25 à 100). */
  density: number;
}

export const HAIRLINE_DEFAULTS: HairlineSettings = {
  frontMm: 0,
  leftTempleMm: 0,
  rightTempleMm: 0,
  softEdgeMm: 5,
  density: 100,
};

export const HAIRLINE_PRESETS = [
  { id: 'original', label: 'Origine', settings: { ...HAIRLINE_DEFAULTS } },
  {
    id: 'm-shape',
    label: 'En M',
    settings: { frontMm: 4, leftTempleMm: 18, rightTempleMm: 18, softEdgeMm: 6, density: 100 },
  },
  {
    id: 'high-forehead',
    label: 'Front haut',
    settings: { frontMm: 16, leftTempleMm: 12, rightTempleMm: 12, softEdgeMm: 6, density: 100 },
  },
] as const;

export interface HairlineProfile {
  readonly count: number;
  /** Azimut signé de chaque racine (0 = milieu du front, + = tempe gauche, − = tempe droite). */
  readonly azimuth: Float32Array;
  /** Distance géodésique derrière la ligne d'implantation frontale de cette coupe, en mm (+Inf hors front). */
  readonly behindMm: Float32Array;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  if (!(edge1 > edge0)) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const unitHash = (index: number, salt: number) => {
  let x = Math.imul((index + 1) ^ salt, 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** Normalise et borne les réglages reçus d'une préférence ou de l'interface. */
export function normalizeHairlineSettings(input?: Partial<HairlineSettings> | null): HairlineSettings {
  const num = (v: unknown, fallback: number, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : fallback;
  return {
    frontMm: num(input?.frontMm, HAIRLINE_DEFAULTS.frontMm, 0, HAIRLINE_RECESSION.maxFrontMm),
    leftTempleMm: num(input?.leftTempleMm, HAIRLINE_DEFAULTS.leftTempleMm, 0, HAIRLINE_RECESSION.maxTempleMm),
    rightTempleMm: num(input?.rightTempleMm, HAIRLINE_DEFAULTS.rightTempleMm, 0, HAIRLINE_RECESSION.maxTempleMm),
    softEdgeMm: num(input?.softEdgeMm, HAIRLINE_DEFAULTS.softEdgeMm, 0, HAIRLINE_RECESSION.maxSoftEdgeMm),
    density: num(
      input?.density,
      HAIRLINE_DEFAULTS.density,
      HAIRLINE_RECESSION.minDensity,
      HAIRLINE_RECESSION.maxDensity,
    ),
  };
}

export function sameHairlineSettings(a: HairlineSettings, b: HairlineSettings) {
  return (
    a.frontMm === b.frontMm &&
    a.leftTempleMm === b.leftTempleMm &&
    a.rightTempleMm === b.rightTempleMm &&
    a.softEdgeMm === b.softEdgeMm &&
    a.density === b.density
  );
}

/** Vrai lorsque aucun recul ni éclaircissement n'est actif : la coupe garde sa géométrie au bit près. */
export function isDefaultHairline(settings?: Partial<HairlineSettings> | null) {
  const s = normalizeHairlineSettings(settings);
  return s.frontMm === 0 && s.leftTempleMm === 0 && s.rightTempleMm === 0 && s.density === 100;
}

/**
 * Repère la ligne d'implantation frontale propre à cette coupe (98e centile de l'angle polaire par secteur d'azimut)
 * et calcule pour chaque mèche sa distance derrière la lisière, en millimètres.
 */
export function measureHairlineProfile(set: {
  count: number;
  starts: Uint32Array;
  points: Float32Array;
}): HairlineProfile {
  const { count, starts, points } = set,
    { frontHalfAngleRad, bins, skullRadiusMm } = HAIRLINE_RECESSION,
    azimuth = new Float32Array(count),
    polar = new Float32Array(count),
    behindMm = new Float32Array(count).fill(Infinity),
    buckets: number[][] = Array.from({ length: bins }, () => []);

  for (let s = 0; s < count; s++) {
    const o = starts[s]! * 3,
      dx = points[o]! - HEAD_CENTRE.x,
      dy = points[o + 1]! - HEAD_CENTRE.y,
      dz = points[o + 2]! - HEAD_CENTRE.z,
      r = Math.hypot(dx, dy, dz) || 1,
      az = Math.atan2(dx, dz),
      pol = Math.acos(clamp(dy / r, -1, 1));
    azimuth[s] = az;
    polar[s] = pol;
    if (Math.abs(az) < frontHalfAngleRad) {
      const bin = Math.min(
        bins - 1,
        Math.max(0, Math.floor(((az + frontHalfAngleRad) / (2 * frontHalfAngleRad)) * bins)),
      );
      buckets[bin]!.push(pol);
    }
  }

  // Bord frontal de chaque secteur (98e centile pour ignorer une mèche isolée trop basse).
  const edge = new Float32Array(bins);
  for (let b = 0; b < bins; b++) {
    const list = buckets[b]!;
    if (!list.length) {
      edge[b] = NaN;
      continue;
    }
    list.sort((a, bVal) => a - bVal);
    edge[b] = list[Math.min(list.length - 1, Math.floor(list.length * 0.98))]!;
  }
  // Combler les secteurs vides par interpolation voisine puis lisser légèrement pour éviter les marches.
  for (let pass = 0; pass < bins && edge.some(Number.isNaN); pass++) {
    for (let b = 0; b < bins; b++) {
      if (!Number.isNaN(edge[b])) continue;
      const near = [edge[b - 1], edge[b + 1]].filter((v): v is number => v !== undefined && !Number.isNaN(v));
      if (near.length) edge[b] = near.reduce((a, c) => a + c, 0) / near.length;
    }
  }
  const smoothed = edge.slice();
  for (let b = 0; b < bins; b++) {
    const a = edge[Math.max(0, b - 1)]!,
      m = edge[b]!,
      c = edge[Math.min(bins - 1, b + 1)]!;
    if (!Number.isNaN(m)) smoothed[b] = (a + 2 * m + c) * 0.25;
  }

  for (let s = 0; s < count; s++) {
    const az = azimuth[s]!;
    if (Math.abs(az) >= frontHalfAngleRad) continue;
    const u = ((az + frontHalfAngleRad) / (2 * frontHalfAngleRad)) * bins - 0.5,
      i0 = clamp(Math.floor(u), 0, bins - 1),
      i1 = clamp(i0 + 1, 0, bins - 1),
      f = clamp(u - i0, 0, 1),
      frontPolar = smoothed[i0]! * (1 - f) + smoothed[i1]! * f;
    if (!Number.isNaN(frontPolar)) behindMm[s] = Math.max(0, (frontPolar - polar[s]!) * skullRadiusMm);
  }
  return { count, azimuth, behindMm };
}

/** Profondeur de recul demandée (mm) à l'azimut `az` (0 = centre front, + = tempe gauche, − = tempe droite). */
export function recessionDepthMm(az: number, settings: HairlineSettings): number {
  const absAz = Math.abs(az);
  if (absAz >= HAIRLINE_RECESSION.frontHalfAngleRad) return 0;
  // L'enveloppe globale s'éteint proprement avant les pattes / oreilles (~78°).
  const envelope = 1 - smoothstep(0.95, HAIRLINE_RECESSION.frontHalfAngleRad, absAz);
  if (!(envelope > 0)) return 0;
  // Transition douce du milieu du front (0 rad) vers chaque golfe temporal (±0,62 rad ≈ ±35°).
  const templeBlend = smoothstep(0.14, 0.58, absAz),
    templeTarget = az >= 0 ? settings.leftTempleMm : settings.rightTempleMm;
  // Au-delà du golfe temporal (~58°), le recul revient doucement vers zéro près des oreilles.
  const templeFalloff = 1 - smoothstep(0.75, 1.25, absAz);
  const blended = settings.frontMm * (1 - templeBlend) + templeTarget * templeBlend * templeFalloff;
  return Math.max(0, blended * envelope);
}

/**
 * Calcule le masque de présence (1 = conservée, 0 = masquée) de chaque mèche.
 * Retourne `null` aux réglages d'origine (aucune mèche masquée, chemin rapide identique au bit près).
 */
export function evaluateHairlineMask(profile: HairlineProfile, settings: HairlineSettings): Uint8Array | null {
  const s = normalizeHairlineSettings(settings);
  if (isDefaultHairline(s)) return null;
  const { count, azimuth, behindMm } = profile,
    mask = new Uint8Array(count),
    densityFrac = s.density / 100,
    halfSoft = s.softEdgeMm * 0.5;
  for (let i = 0; i < count; i++) {
    if (densityFrac < 1 && unitHash(i, 0x9e3779b1) >= densityFrac) continue;
    const recess = recessionDepthMm(azimuth[i]!, s);
    if (!(recess > 0)) {
      mask[i] = 1;
      continue;
    }
    const behind = behindMm[i]!;
    if (halfSoft <= 0) {
      if (behind >= recess) mask[i] = 1;
    } else {
      const keepProb = smoothstep(recess - halfSoft, recess + halfSoft, behind);
      if (keepProb >= 1 || (keepProb > 0 && unitHash(i, 0x27d4eb2d) < keepProb)) mask[i] = 1;
    }
  }
  return mask;
}
