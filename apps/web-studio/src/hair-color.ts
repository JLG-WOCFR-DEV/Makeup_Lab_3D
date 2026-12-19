import type { HairTint } from './hair-shading';

/**
 * hair-color-v1 (lu par hair-shading-v13) : couleur des cheveux paramétrée comme le Principled Hair BSDF de Blender
 * (Cycles, Chiang et al. 2016). Réglage de rendu uniquement, hors MakeupLook et hors projet.
 * - Mélanine m ∈ [0, 1] : quantité −ln(max(1 − m, 1e−4)), répartie en eumélanine (1 − rousseur) et phéomélanine (rousseur).
 * - σa = eumélanine · (0,506 ; 0,841 ; 1,653) + phéomélanine · (0,343 ; 0,733 ; 1,924) (d'Eon 2011, mis à l'échelle par Blender),
 *   dans la même unité que le modèle de fibre (rayon unité, comme pbrt : les coefficients de Blender valent 1,21 et 1,83 fois ceux de pbrt).
 * - Coloration : couleur convertie en absorption par l'inverse de Chiang §4.2 (rugosité radiale 0,3), ajoutée sans variation par mèche.
 * - Variation de couleur et de rugosité : facteur 1 + 2 (aléa − 0,5) · variation par mèche, comme Random Color / Random Roughness.
 *   Les valeurs par défaut reprennent exactement les variations par fibre de hair-shading-v1 à v12.
 * Non mesuré : les préréglages sont des choix visuels, sans calibration colorimétrique.
 */
export const HAIR_COLOR = {
  model: 'hair-color-v1',
  eumelaninSigma: [0.506, 0.841, 1.653],
  pheomelaninSigma: [0.343, 0.733, 1.924],
  /** Rugosité radiale βN utilisée pour convertir la coloration (Chiang 2016 §4.2). */
  radialRoughness: 0.3,
  defaults: { randomColor: 0.35, randomRoughness: 0.15, dye: '#ffffff', dyeAmount: 0 },
} as const;

/**
 * hair-root-v1 (lu par hair-shading-v13 et suivants) : repousse d'une autre couleur à la racine, en millimètres.
 * Réglage de rendu seulement, hors MakeupLook et hors projet ; à longueur nulle, le shader rend les mêmes pixels.
 *
 * Chaque sommet de carte reçoit dans le canal w de `hairLock`, libre jusqu'ici, sa distance au cuir chevelu mesurée le
 * long de la mèche. Aucun tampon de sommet n'est ajouté. La racine est le côté « V minimal » de la carte : les atlas
 * Epic et SAFE-Hair le confirment sur toutes les coupes, sauf `long-messy`, faite de fragments dont le sens n'est pas
 * constant ; là, c'est l'extrémité la plus proche du crâne. Une carte qui commence loin du crâne (couche du dessus,
 * queue de cheval) part de cet écart : elle ne montre pas de fausse racine au milieu des longueurs.
 *
 * Le décalage par mèche et par brin évite une ligne droite. Principe repris d'Humanoit (pigment de racine séparé),
 * récrit ici ; l'amplitude est un choix visuel, non mesuré.
 */
export const HAIR_ROOTS = {
  model: 'hair-root-v1',
  /** Distance représentée par l'octet signé du canal w, en mètres (pas de 0,63 mm). */
  range: 0.16,
  /** Décalage de la limite par mèche (`hairLock.x`) et par brin (graine de l'atlas), en fraction de la longueur. */
  offset: { lock: 0.16, strand: 0.075 },
  /** Sous le crâne, une racine à plus de `near` du cou n'est pas une racine de nuque : l'écart compte `steep` fois plus. */
  nape: { near: 0.004, steep: 8 },
  /** Fragments de long-messy : longueur parcourue par unité d'altitude, pour une mèche inclinée d'environ 20° (choix). */
  fragmentPath: 3,
  length: { min: 0, max: 100, default: 0 },
  fade: { min: 4, max: 60, default: 20 },
} as const;

export interface HairColorSettings {
  /**
   * Teinte dont mélanine et rousseur sont l'ajustement. Si la teinte change ailleurs (portrait, autre réglage),
   * l'ajustement ne s'applique plus et le préréglage de la nouvelle teinte est repris.
   */
  tint: HairTint;
  /** Mélanine 0–1 et part de phéomélanine 0–1, unités de Blender. */
  melanin: number;
  redness: number;
  /** Coloration sRGB opaque et intensité 0–1 (0 : aucune). */
  dye: string;
  dyeAmount: number;
  randomColor: number;
  randomRoughness: number;
  /** hair-root-v1 : repousse naturelle, jamais colorée. Longueur et fondu en millimètres ; longueur 0 : aucune. */
  rootTint: HairTint;
  rootLength: number;
  rootFade: number;
}

/**
 * Préréglages exprimés en unités de Blender. Blond, blond beige et noir convertissent HAIR_TINTS_V10 (à 3 % près).
 * Brun, châtain et auburn sont plus denses en mélanine : à faible concentration, le bleu seul est absorbé et la masse
 * paraît dorée, voire olive ; l'auburn devient cuivré (balayage visuel du 9 novembre, Studio doux et lumière du jour, vue ¾).
 */
export const HAIR_TINTS_V13: Record<HairTint, { melanin: number; redness: number }> = {
  brown: { melanin: 0.72, redness: 0.25 },
  black: { melanin: 0.984, redness: 0.023 },
  chestnut: { melanin: 0.45, redness: 0.35 },
  auburn: { melanin: 0.72, redness: 0.88 },
  blond: { melanin: 0.081, redness: 0.513 },
  'beige-blond': { melanin: 0.072, redness: 0.22 },
  /** Platine : mélanine 0,006, rousseur 0,05 (choix visuel, ambiances de soirée et Ring light). */
  platinum: { melanin: 0.006, redness: 0.05 },
};

const clamp01 = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
const bounded = (value: unknown, { min, max, default: fallback }: { min: number; max: number; default: number }) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const HEX = /^#[0-9a-f]{6}$/;
export const isHairDye = (value: unknown): value is string =>
  typeof value === 'string' && HEX.test(value.toLowerCase());

/** Réglages bornés ; une valeur absente ou invalide reprend le préréglage de `tint` ou la valeur par défaut. */
export function hairColorSettings(
  value?: Partial<HairColorSettings> | null,
  tint: HairTint = value?.tint ?? 'brown',
): HairColorSettings {
  const preset = HAIR_TINTS_V13[tint] ?? HAIR_TINTS_V13.brown,
    { defaults } = HAIR_COLOR,
    adjusted = value?.tint === tint ? value : null;
  return {
    tint: HAIR_TINTS_V13[tint] ? tint : 'brown',
    melanin: clamp01(adjusted?.melanin, preset.melanin),
    redness: clamp01(adjusted?.redness, preset.redness),
    dye: isHairDye(value?.dye) ? value.dye.toLowerCase() : defaults.dye,
    dyeAmount: clamp01(value?.dyeAmount, defaults.dyeAmount),
    randomColor: clamp01(value?.randomColor, defaults.randomColor),
    randomRoughness: clamp01(value?.randomRoughness, defaults.randomRoughness),
    rootTint: value?.rootTint && Object.hasOwn(HAIR_TINTS_V13, value.rootTint) ? value.rootTint : 'brown',
    rootLength: bounded(value?.rootLength, HAIR_ROOTS.length),
    rootFade: bounded(value?.rootFade, HAIR_ROOTS.fade),
  };
}
/** Un préréglage de teinte remplace mélanine et rousseur ; coloration, variations et racines restent. */
export function hairColorForTint(settings: HairColorSettings, tint: HairTint): HairColorSettings {
  return { ...settings, tint, ...HAIR_TINTS_V13[tint] };
}

/** Quantités de pigments de Blender (avant variation par mèche). */
export function melaninQuantities(melanin: number, redness: number) {
  const quantity = -Math.log(Math.max(1 - melanin, 1e-4));
  return { eumelanin: quantity * (1 - redness), pheomelanin: quantity * redness };
}

const linear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
/** σa d'une couleur directe (Chiang 2016 §4.2), linéaire RGB ; blanc = aucune absorption. */
export function directColorAbsorption(
  rgb: readonly [number, number, number],
  beta: number = HAIR_COLOR.radialRoughness,
): [number, number, number] {
  const f = 5.969 - 0.215 * beta + 2.532 * beta ** 2 - 10.73 * beta ** 3 + 5.574 * beta ** 4 + 0.245 * beta ** 5;
  return rgb.map(c => (Math.log(Math.max(c, 1e-4)) / f) ** 2) as [number, number, number];
}
/** Absorption de la coloration : mélange blanc → teinte selon l'intensité, en lumière linéaire. */
export function dyeAbsorption(dye: string, amount: number): [number, number, number] {
  const hex = isHairDye(dye) ? dye : '#ffffff',
    a = Math.min(1, Math.max(0, amount));
  const rgb = [1, 3, 5].map(i => 1 + (linear(parseInt(hex.slice(i, i + 2), 16)) - 1) * a) as [number, number, number];
  return directColorAbsorption(rgb);
}

/** σa par pigment de la racine : celle du préréglage choisi, sans coloration. */
export function hairRootAbsorption(settings: HairColorSettings) {
  const { melanin, redness } = HAIR_TINTS_V13[settings.rootTint];
  const { eumelanin, pheomelanin } = melaninQuantities(melanin, redness);
  return {
    eumelanin: HAIR_COLOR.eumelaninSigma.map(s => s * eumelanin) as [number, number, number],
    pheomelanin: HAIR_COLOR.pheomelaninSigma.map(s => s * pheomelanin) as [number, number, number],
  };
}

/** σa par pigment, à multiplier par les facteurs de mèche dans le shader, plus la coloration. */
export function hairColorAbsorption(settings: HairColorSettings) {
  const { eumelanin, pheomelanin } = melaninQuantities(settings.melanin, settings.redness);
  return {
    eumelanin: HAIR_COLOR.eumelaninSigma.map(s => s * eumelanin) as [number, number, number],
    pheomelanin: HAIR_COLOR.pheomelaninSigma.map(s => s * pheomelanin) as [number, number, number],
    dye: dyeAbsorption(settings.dye, settings.dyeAmount),
  };
}
