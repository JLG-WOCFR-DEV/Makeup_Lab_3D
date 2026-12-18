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
  /**
   * Plafonds d'encodage RGBA8 (repli CPU) : puissance de Fresnel et taille des paillettes. La taille est codée au
   * centième de millimètre (255 × 0,01 mm) : une taille du catalogue y est exacte, donc le repli tire les mêmes
   * paillettes que les tables du GPU (la grille des cellules dépend de la taille).
   */
  powerScale: 8,
  sizeScale: 2.55,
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
export function glitterFlake(
  cellX: number,
  cellY: number,
  density: number,
  maxTilt: number = MAKEUP_FX_RENDER.glitter.tilt,
) {
  const present = cellHash(cellX, cellY, 21) < density;
  const seed: [number, number] = [cellHash(cellX, cellY, 22), cellHash(cellX, cellY, 23)];
  const azimuth = cellHash(cellX, cellY, 24) * Math.PI * 2,
    tilt = Math.sqrt(cellHash(cellX, cellY, 25)) * maxTilt;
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
export function ggx(nDotH: number, alpha: number = MAKEUP_FX_RENDER.glitter.alpha) {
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

/**
 * glitter-brdf-v3 (10 décembre 2026, à la demande de l'utilisateur, d'après une vidéo de paillettes en Three.js
 * WebGPU) : mêmes paillettes que glitter-brdf-v2 (cellules, hachages, présence, micro-normales, rayon, lobe de la
 * lumière clé), éclairées aussi par l'environnement. Chaque paillette est un petit miroir : elle renvoie la radiance
 * de l'environnement dans la direction miroir du regard sur sa facette. Sous les boîtes à lumière d'un studio, une
 * part des paillettes reflète une zone claire quelle que soit la vue, d'où un semis allumé en permanence, qui change
 * quand la tête ou la caméra tourne. Plus petites qu'un pixel, les paillettes passent par niveaux de détail (`lodTarget`)
 * au lieu d'un lobe moyen, donc scintillent aussi en vue de face. Chaque paillette reçoit aussi une légère irisation : une teinte tirée par cellule
 * qui tourne avec l'angle de vue (holographique), d'amplitude propre à la paillette.
 *
 * Rendu seulement : le produit déclare toujours ses paillettes en glitter-brdf-v2 (répartition, densité, taille), le
 * format des looks et les champs ne changent pas. glitter-brdf-v2 reste disponible (`MAKEUP_FX_RENDER.glitter`).
 * Modifier une constante exige un nouveau modèle versionné.
 */
export const GLITTER_BRDF_V3 = {
  model: 'glitter-brdf-v3',
  /** Réflectance d'une paillette métallisée (film PET aluminisé). */
  reflectance: 0.7,
  /** Rugosité de la lecture de l'environnement (PMREM) pour une paillette résolue : reflet presque net. */
  envRoughness: 0.06,
  /** Reflet bloqué quand la direction miroir passe sous la peau : fondu sur cos θ ∈ [0 ; horizon]. */
  horizon: 0.2,
  /** Amplitude maximale de l'irisation (couleur = 1 + a·cos(2π(teinte + décalages)), a tiré par paillette). */
  iridescence: 0.45,
  /** Tours de teinte par unité de variation de cos(facette, vue). */
  hueTurns: 2.5,
  /**
   * Niveaux de détail, en cellules par pixel. glitter-brdf-v2 fondait vers un lobe moyen dès 0,7 cellule par pixel : en
   * vue de face chaque paillette devenait une moyenne floue et les éclats disparaissaient (1 pixel de reflet sur 13 158
   * dans la joue). v3 regroupe les cellules par 2^niveau pour garder environ `lodTarget` cellule par pixel : chaque
   * paillette représente alors celles de sa cellule, avec la même énergie moyenne (même densité, même rayon relatif),
   * et les éclats restent ponctuels. Fondu linéaire entre deux niveaux pour éviter les sauts au zoom.
   */
  lodTarget: 1,
} as const;

/**
 * glitter-brdf-v4 (18 décembre 2026, à la demande de l'utilisateur, d'après la vidéo de maquillage pailleté de
 * cl0ne2k) : mêmes paillettes que v3 (cellules, hachages, présence, micro-normales, rayon, niveaux de détail,
 * irisation tirée par cellule), posées plus à plat et moins parfaitement miroir.
 *
 * Mesure de départ (look « Larmes de verre », Ring light, `scripts/glitter-v4-drive.mjs`) : en vue de face, v3 n'ajoute
 * que 96 pixels d'éclat franc sous les yeux. Une facette au lobe α 0,025, inclinée jusqu'à 40°, ne voit la lumière clé
 * que dans un cône de quelques dixièmes de degré, et l'environnement presque net (0,06) ne renvoie que les panneaux
 * exactement dans sa direction miroir. Sur la vidéo de référence, une grande part du semis reste allumée à la fois.
 *
 * - Paillettes plus à plat (`tilt` 0,45 rad ≈ 26°) : une paillette cosmétique posée dans un gel suit la peau. Les
 *   présences, positions, azimuts et tirages restent ceux de v2 ; seul l'angle maximal change.
 * - Lumière clé vue comme une boîte à lumière : lobe GGX élargi à `keyAlpha` (la taille angulaire de la source s'ajoute
 *   à la rugosité de la facette). Le gain suit le rapport des aires des lobes, `0,03 × (keyAlpha / 0,025)²` : le pic
 *   d'une paillette alignée reste celui de v2 (≈ 15 × la radiance de la clé), seule la part des paillettes allumées grandit.
 * - Environnement lu plus flou (`envRoughness`) : chaque facette moyenne une zone plus large de la pièce, donc plus de
 *   paillettes touchent une boîte à lumière ; `envGain` compense la dilution de la radiance des panneaux.
 * - Irisation un peu plus marquée, comme les paillettes holographiques de la vidéo.
 *
 * Réglage retenu parmi quatre essais (même banc) : 1 990 pixels d'éclat francs en vue de face (×21 sur v3), 15 738 en
 * gros plan (×4,9). Rendu seulement, comme v3 : produits, looks, champs et compositions CPU/GPU inchangés. v3 et v2
 * restent disponibles pour les bancs. Modifier une constante exige un nouveau modèle versionné.
 */
export const GLITTER_BRDF_V4 = {
  model: 'glitter-brdf-v4',
  /** Inclinaison maximale de la micro-normale (radians) ; v2 et v3 : `MAKEUP_FX_RENDER.glitter.tilt` (0,7). */
  tilt: 0.45,
  /** Rugosité GGX effective de la facette vue par la clé (facette + taille angulaire de la boîte à lumière). */
  keyAlpha: 0.15,
  /** Gain de la clé : `MAKEUP_FX_RENDER.glitter.gain × (keyAlpha / alpha)²`, même pic qu'en v2. */
  keyGain: 1.08,
  reflectance: GLITTER_BRDF_V3.reflectance,
  /** Rugosité de la lecture de l'environnement (PMREM) pour une paillette résolue. */
  envRoughness: 0.24,
  /** Gain de l'environnement, qui compense la dilution des panneaux par la lecture plus floue. */
  envGain: 3,
  horizon: GLITTER_BRDF_V3.horizon,
  iridescence: 0.6,
  hueTurns: GLITTER_BRDF_V3.hueTurns,
  lodTarget: GLITTER_BRDF_V3.lodTarget,
} as const;

/** Irisation d'une paillette : multiplicateur RGB de moyenne 1, selon sa cellule et cos(facette, vue). */
export function glitterIridescence(
  cellX: number,
  cellY: number,
  facetDotView: number,
  model: { iridescence: number; hueTurns: number } = GLITTER_BRDF_V3,
): [number, number, number] {
  const amplitude = model.iridescence * cellHash(cellX, cellY, 27);
  const hue = cellHash(cellX, cellY, 26) + model.hueTurns * facetDotView;
  return [0, 2 / 3, 1 / 3].map(offset => 1 + amplitude * Math.cos(2 * Math.PI * (hue + offset))) as [
    number,
    number,
    number,
  ];
}

/**
 * Référence CPU de glitter-brdf-v3 en repère tangent (normale de peau = +z), au centre d'une paillette résolue :
 * `key` = lobe de la lumière clé (identique à glitter-brdf-v2), `environment` = radiance renvoyée par le miroir de la
 * paillette, lue par `radiance(direction)` (environnement déjà filtré). Les couleurs sont laissées au shader ; seule
 * l'irisation est rendue pour les tests.
 */
export function glitterResponseV3(
  u: number,
  v: number,
  density: number,
  sizeMm: number,
  l: readonly [number, number, number],
  view: readonly [number, number, number],
  radiance: (direction: readonly [number, number, number]) => number,
) {
  const cells = MAKEUP_FX_RENDER.glitter.faceMm / sizeMm;
  const flake = nearestFlake(u * cells, v * cells);
  const shape = glitterFlake(flake.x, flake.y, density);
  if (!shape.present || flake.distance > MAKEUP_FX_RENDER.glitter.radius)
    return { key: 0, environment: 0, iridescence: [1, 1, 1] as [number, number, number] };
  const m = shape.normal;
  const mv = m[0] * view[0] + m[1] * view[1] + m[2] * view[2];
  const r: [number, number, number] = [2 * mv * m[0] - view[0], 2 * mv * m[1] - view[1], 2 * mv * m[2] - view[2]];
  const t = Math.min(Math.max(r[2] / GLITTER_BRDF_V3.horizon, 0), 1),
    above = t * t * (3 - 2 * t);
  return {
    key: glitterResponse(u, v, density, sizeMm, l, view),
    environment: mv > 0 ? GLITTER_BRDF_V3.reflectance * radiance(r) * above : 0,
    iridescence: glitterIridescence(flake.x, flake.y, Math.max(mv, 0)),
  };
}

/**
 * Référence CPU de glitter-brdf-v4, comme `glitterResponseV3()` : `key` = lobe élargi de la clé, `environment` =
 * radiance renvoyée par le miroir de la paillette × réflectance × gain. `radiance(direction)` lit l'environnement
 * déjà filtré à `GLITTER_BRDF_V4.envRoughness`.
 */
export function glitterResponseV4(
  u: number,
  v: number,
  density: number,
  sizeMm: number,
  l: readonly [number, number, number],
  view: readonly [number, number, number],
  radiance: (direction: readonly [number, number, number]) => number,
) {
  const V4 = GLITTER_BRDF_V4;
  const cells = MAKEUP_FX_RENDER.glitter.faceMm / sizeMm;
  const flake = nearestFlake(u * cells, v * cells);
  const shape = glitterFlake(flake.x, flake.y, density, V4.tilt);
  if (!shape.present || flake.distance > MAKEUP_FX_RENDER.glitter.radius)
    return { key: 0, environment: 0, iridescence: [1, 1, 1] as [number, number, number] };
  const m = shape.normal;
  const lengthH = Math.hypot(l[0] + view[0], l[1] + view[1], l[2] + view[2]) || 1;
  const nh = Math.max(0, (m[0] * (l[0] + view[0]) + m[1] * (l[1] + view[1]) + m[2] * (l[2] + view[2])) / lengthH);
  const mv = m[0] * view[0] + m[1] * view[1] + m[2] * view[2];
  const r: [number, number, number] = [2 * mv * m[0] - view[0], 2 * mv * m[1] - view[1], 2 * mv * m[2] - view[2]];
  const t = Math.min(Math.max(r[2] / V4.horizon, 0), 1),
    above = t * t * (3 - 2 * t);
  return {
    key: ggx(nh, V4.keyAlpha) * V4.keyGain * Math.max(l[2], 0),
    environment: mv > 0 ? V4.reflectance * V4.envGain * radiance(r) * above : 0,
    iridescence: glitterIridescence(flake.x, flake.y, Math.max(mv, 0), V4),
  };
}

/**
 * duochrome-gloss-v1 (10 décembre 2026, étape 2 d'après la même vidéo) : reflet net et mouillé des produits duochrome.
 * Un pigment interférentiel renvoie surtout une réflexion spéculaire colorée : en plus du voile coloré de
 * makeup-fx-v1 (`duochromeShiftColor` × Fresnel), la surimpression ajoute le reflet de l'environnement dans la
 * direction miroir de la peau, net (boîtes à lumière visibles en traînées), coloré par la teinte décalée et une
 * irisation qui tourne avec l'angle de vue, d'intensité Schlick × intensité composée du duochrome.
 * Rendu seulement : catalogue, looks et champs inchangés. Modifier une constante exige un nouveau modèle versionné.
 */
export const DUOCHROME_GLOSS = {
  model: 'duochrome-gloss-v1',
  /** Réflectance du film de face (Schlick), avant le gain. */
  f0: 0.25,
  /** Gain appliqué à Fresnel × intensité composée du duochrome (shiftStrength × couverture). */
  gain: 2.5,
  /** Rugosité de la lecture de l'environnement (PMREM) : film mouillé, reflets nets. */
  roughness: 0.1,
  /** Reflet éteint quand la direction miroir passe sous la peau : fondu sur cos θ ∈ [0 ; horizon]. */
  horizon: 0.15,
  /** Part de la teinte décalée dans la couleur du reflet (le reste est blanc). */
  tint: 0.6,
  /**
   * Irisation : teinte (en tours) = huePhase + hueTurns × N·V, appliquée en 1 + a·cos(2π(teinte + décalages RGB)).
   * Violet de face (0,83 tour), bleu vers N·V = 0,4 (0,67), cyan au bord : un premier essai à 1,5 tour par unité de
   * N·V passait par le vert de face (reflet ajouté vert dominant sous Neutre).
   */
  iridescence: 0.35,
  huePhase: 0.55,
  hueTurns: 0.28,
} as const;

/**
 * duochrome-gloss-v2 (18 décembre 2026, d'après la vidéo de cl0ne2k) : même reflet que v1, pour un film plus clair et
 * plus net. Sur la vidéo, les traînées mouillées des pommettes sont presque blanches, avec un liseré lilas. En v1, la
 * teinte décalée et l'irisation « violet de face », multipliées par la teinte de l'ambiance, donnaient des traînées
 * roses à magenta sur le gel pailleté.
 * - `tint` 0,35 (au lieu de 0,6) : le reflet garde surtout la couleur de la source ;
 * - `iridescence` 0,2 (au lieu de 0,35) : liseré irisé discret ;
 * - `roughness` 0,06 (au lieu de 0,1) : tubes et panneaux restent des traînées nettes.
 * Poids (Schlick × intensité × gain), horizon et phase d'irisation inchangés. Modifier une constante exige un nouveau
 * modèle versionné.
 */
export const DUOCHROME_GLOSS_V2 = {
  ...DUOCHROME_GLOSS,
  model: 'duochrome-gloss-v2',
  roughness: 0.06,
  tint: 0.35,
  iridescence: 0.2,
} as const;
export type DuochromeGlossModel = typeof DUOCHROME_GLOSS | typeof DUOCHROME_GLOSS_V2;

/** Poids du reflet duochrome-gloss (v1 et v2) : Schlick(N·V) × intensité composée × gain. */
export function duochromeGlossWeight(nDotV: number, strength: number, model: DuochromeGlossModel = DUOCHROME_GLOSS) {
  const { f0, gain } = model;
  const c = 1 - Math.min(Math.max(nDotV, 0), 1);
  return (f0 + (1 - f0) * c ** 5) * strength * gain;
}
/** Couleur du reflet duochrome-gloss : teinte décalée ramenée à un maximum de 1, mêlée de blanc et irisée. */
export function duochromeGlossColour(
  shift: readonly number[],
  nDotV: number,
  model: DuochromeGlossModel = DUOCHROME_GLOSS,
): [number, number, number] {
  const peak = Math.max(shift[0]!, shift[1]!, shift[2]!, 1e-3);
  const { tint, iridescence, huePhase, hueTurns } = model;
  const hue = huePhase + hueTurns * Math.min(Math.max(nDotV, 0), 1);
  return [0, 2 / 3, 1 / 3].map(
    (offset, i) => (1 - tint + (tint * shift[i]!) / peak) * (1 + iridescence * Math.cos(2 * Math.PI * (hue + offset))),
  ) as [number, number, number];
}
