import * as THREE from 'three/webgpu';
import { HAIR_APPEARANCE, hairAppearance } from './hair-appearance';
import { HAIR_TEMPORAL } from './hair-temporal';
import { fitKeyShadow, lockShadowCamera } from './studio-shadow-cache';
import { HairShadowCache } from './hair-shadow-cache';
import { HAIR_ANTIALIAS, HAIR_ANTIALIAS_V5 } from './hair-antialias';
import { HAIR_GRAZING, HAIR_GRAZING_V9 } from './hair-grazing';
import { directMultipleScattering, environmentScattering } from './hair-dual-scattering';
import { bindHairVolume, type HairVolumeTextures } from './hair-volume';
import { hairLockFactors, noHairLocks } from './hair-locks';
import { hairFlowView } from './hair-volume';
import { HAIR_FLOW } from './hair-flow-map';
import { hairColorAbsorption, hairColorSettings, hairRootAbsorption, type HairColorSettings } from './hair-color';
import { hairRootWeight } from './hair-roots';
import {
  Discard,
  Fn,
  If,
  PCFShadowFilter,
  abs,
  attribute as geometryAttribute,
  cos,
  exp,
  float,
  int,
  fwidth,
  interleavedGradientNoise,
  max,
  mix,
  modelViewMatrix,
  normalLocal,
  normalFlat,
  sign,
  normalView,
  positionViewDirection,
  positionWorld,
  screenCoordinate,
  smoothstep,
  sqrt,
  tangentGeometry,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  vogelDiskSample,
  varying,
  varyingProperty,
} from 'three/tsl';

/**
 * hair-shading-v1 : display-only fibre shading of the Epic hair cards (never part of a look or a project).
 * - Fibre BSDF after Marschner et al. 2003 with the real-time lobe forms of Karis 2016 (R, TT, TRT): cuticle tilt
 *   shifts each lobe along the fibre, per-lobe longitudinal widths, azimuthal terms in cos φ, Fresnel at n = 1.55.
 * - Colour from absorption: eumelanin and pheomelanin concentrations (σa spectra of d'Eon 2011 / Chiang 2016),
 *   attenuated along the internal paths of TT and TRT. Per-fibre variation from Attribute B, roots from Tangent A.
 * - Multiple scattering, a light take on dual scattering (Zinke 2008): along the light ray, a deep opacity map
 *   (Yuksel & Keyser 2008) counts the fibre coverage crossed; light that is not blocked keeps the full BSDF,
 *   light scattered forward by those fibres arrives tinted by their albedo and spread like diffuse light,
 *   plus a local back-scattering term.
 * - The same deep opacity map shadows skin, eyes and teeth softly, in proportion to the hair crossed.
 * Not measured: constants are versioned visual choices, not an equivalence with Unreal's hair shading.
 */
export const HAIR_SHADING = {
  model: 'hair-shading-v1',
  ior: 1.55,
  /** Cuticle tilt in sin θ units (≈ 2°): R moves toward the root, TT and TRT toward the tip. */
  cuticleShift: 0.035,
  shiftVariation: 0.5,
  /** Longitudinal roughness; lobe widths are r², r²/2, 2r² (sin θ units), ±variation per fibre. */
  roughness: 0.3,
  roughnessVariation: 0.15,
  /** σa per unit fibre radius and per unit concentration, linear RGB. */
  eumelaninSigma: [0.419, 0.697, 1.37],
  pheomelaninSigma: [0.187, 0.4, 1.05],
  /** Melanin factor: per-fibre spread, and darker roots over the first fraction of the card. */
  fibreVariation: 0.35,
  root: { extent: 0.3, darken: 0.25 },
  /** Mean internal chord of a unit-radius fibre (π/2) for the forward albedo. */
  meanChord: Math.PI / 2,
  /**
   * Albedo of the hair volume (diffuse-like multiple scattering): gain × (one pass)² + grey cuticle part.
   * Fitted so that the default brown matches the hue and level of the historical colour (r:g:b ≈ 1 : 0.44 : 0.28).
   */
  volume: { gain: 0.3, grey: 0.015 },
  /** Weights of the multiple-scattering terms: forward spread (global) and local back-scattering. */
  scattering: { global: 1, local: 1, wrap: 1 },
  /** Image-based light: specular weight of the reflected environment and diffuse multiple scattering. */
  ambient: { specular: 0.22, diffuse: 1 },
  /** Depth occlusion from Attribute G, as in the historical material. */
  cardDepth: 0.22,
  /** Silhouette: coverage edge and dither strength for alpha-to-coverage. */
  coverage: { edge: 0.12, dither: 0.22, discard: 0.03 },
  /** Deep opacity map (studio units, about 1.1 cm): cumulative layer bounds, extinction per coverage. */
  deepShadow: {
    size: 1024,
    layers: [0.2, 0.6, 1.5, 3.5],
    extinction: 0.8,
    frontCoverage: 0.35,
    selfOffset: 0.18,
    /** Receivers average a rotated Vogel disk; the cards, drawn many layers deep, read one bilinear tap. */
    receiverTaps: 4,
    receiverRadius: 2.5,
    hairTaps: 1,
    hairRadius: 0,
  },
} as const;

/**
 * hair-shading-v2 : hair-shading-v1 unchanged, except the card silhouette and the scalp under the hair.
 * - Coverage: the Epic atlas is binary (strands 1 to 2 texels wide at 4096²). v1 sharpened its filtered value at 0.12
 *   at every distance, so a mip-averaged strand covering a third of a pixel became opaque: strands thickened into
 *   dark outlines. v2 sharpens at the strand edge (0.5) only while the atlas is magnified; once a texel is smaller
 *   than a pixel, it keeps the filtered fraction as a probability. Alpha-to-coverage alone cannot carry it: every card
 *   with the same alpha lights the same MSAA samples, so stacked cards did not add up and the bulk turned see-through
 *   (measured on the bob with fringe). Each fragment therefore compares the fraction with its own threshold
 *   (interleaved gradient noise offset by the strand seed: independent between layers, fixed for a paused frame),
 *   through a ramp narrow enough to stay nearly binary and wide enough for alpha-to-coverage to smooth the grain.
 * - The skin under the visible style gets hair-scalp-v1 (`hair-scalp.ts`): roots, tint and ambient occlusion.
 */
export const HAIR_SHADING_V2 = {
  model: 'hair-shading-v2',
  /**
   * Atlas texels per pixel: sharpened below `sharpen[0]`, filtered coverage above `sharpen[1]`; width of the threshold
   * ramp once minified (alpha units). Discard of v1.
   */
  coverage: { edge: 0.5, sharpen: [0.6, 1.4], ramp: 0.35 },
} as const;

/** v3 ajoute densité optique cohérente (silhouette, racines, ombres) et largeur de reflet réglable. */
export const HAIR_SHADING_V3 = {
  model: 'hair-shading-v3',
  appearance: HAIR_APPEARANCE.model,
  discard: 1 / 255,
} as const;
/** v12 élargit les lobes normalisés : pics moins durs, sans écrêter leur énergie. */
export const HAIR_SOFT_HIGHLIGHTS = { model: 'hair-shading-v12', widthScale: 1.18 } as const;
/**
 * v13 = v12 + direction de pousse lissée (hair-flow-v1) et couleur paramétrée comme Blender (hair-color-v1).
 * Mêmes matériaux volumétriques que v10–v12, choisis par uniforme : le retour à v12 ne change aucun nœud lu.
 */
export const HAIR_SHADING_V13 = { model: 'hair-shading-v13', flow: HAIR_FLOW.model, color: 'hair-color-v1' } as const;
/**
 * v14 = v13 + trois corrections du lot R4/R5 (9 novembre) :
 * - auto-ombrage filtré : la carte d'opacité profonde (512²) était lue une fois, au plus proche, avec une marge de 0,18 :
 *   le front d'une mèche voisine plus proche de la lumière assombrissait des fragments isolés (acné d'ombre, points noirs
 *   dans la masse). Quatre lectures sur un disque de Vogel fixe (sans bruit par pixel) et une marge plus large ;
 * - frisottis moins nombreux : parmi les fibres géométriques les plus décollées (graine ≥ `liftSeed`), deux sur trois
 *   sont retirées du rendu, de l'ombre et du picking par la même règle entière. Le halo gris régulier disparaît ;
 * - racines moins sombres : surcroît de mélanine aux racines réduit, la lisière n'est plus soulignée d'un trait foncé.
 */
export const HAIR_SHADING_V14 = {
  model: 'hair-shading-v14',
  selfShadow: { taps: 4, radiusTexels: 1.5, offset: 0.45 },
  flyaways: { liftSeed: 0.55, keepEvery: 3 },
  rootDarken: 0.12,
} as const;
/** Même règle que le shader, sur la graine quantifiée (uv.y en Uint16 normalisé) : vrai si la fibre est retirée en v14. */
export function thinnedFlyaway(seed: number) {
  const { liftSeed, keepEvery } = HAIR_SHADING_V14.flyaways,
    k = Math.round(seed * 65535);
  return k >= Math.round(liftSeed * 65535) && k % keepEvery !== 0;
}
/** v15 = v14 + cheveux courts de la lisière (hair-baby-hairs-v1), géométrie séparée ; mêmes nœuds de shader que v14. */
export const HAIR_SHADING_V15 = { model: 'hair-shading-v15', babyHairs: 'hair-baby-hairs-v1' } as const;
/**
 * v16 = v15 + rendu optique soyeux (0 texture ajoutée) :
 * - fondu racine doux (Tangent.a) pour adoucir la naissance au front et aux tempes ;
 * - lobe TT contre-jour renforcé sur les pointes fines (halo lumineux chaud en trois-quarts / contre-jour) ;
 * - micro-variation décorrélée d'albedo et de rugosité par mèche (Attribute.b) ;
 * - anti-aliasing de couverture en espace écran (fwidth) sur les pointes fines.
 */
export const HAIR_SHADING_V16 = {
  model: 'hair-shading-v16',
  rootFade: { min: 0.38, extent: 0.14 },
  tipTransmission: { start: 0.42, boost: 0.65, chordScale: 0.78 },
  microVariation: { eumelanin: 0.08, pheomelanin: 0.12, roughness: 0.1 },
  tipAntialias: { start: 0.45, scale: 0.85, maxExtra: 0.45, soften: 0.18 },
} as const;
/**
 * v17 = v16 + contre-jour tempéré (8 décembre 2026, retour utilisateur : « de derrière, une brune paraît blonde »).
 * Le lobe TT d'une fibre brune éclairée de dos valait environ 50 fois son reflet vu de face (100 fois sur les pointes
 * avec le renfort v16), et la masse ne l'atténuait que d'exp(−0,8 o) : toute la chevelure brillait comme une blonde.
 * - le renfort TT des pointes v16 est retiré (corde et gain), fondu racine, micro-variation et AA restent ;
 * - le TT direct traverse la masse avec l'extinction déjà utilisée pour le TT de l'environnement
 *   (`HAIR_SHADING_V10.environment.ttExtinction` = 1,6), soit direct^1,6 au lieu de direct ;
 * - le TT direct et le TT de l'environnement sont pondérés par `ttGain`.
 * Le liseré lumineux des mèches de bord reste ; le cœur de la masse garde sa couleur. Aucune texture ni passe.
 */
export const HAIR_SHADING_V17 = {
  model: 'hair-shading-v17',
  ttGain: 0.6,
  ttExtinction: 1.6,
} as const;
export const HAIR_SHADING_MODELS = [
  'hair-shading-v17',
  'hair-shading-v16',
  'hair-shading-v15',
  'hair-shading-v14',
  'hair-shading-v13',
  'hair-shading-v12',
  'hair-shading-v11',
  'hair-shading-v10',
  'hair-shading-v9',
  'hair-shading-v8',
  'hair-shading-v7',
  'hair-shading-v6',
  'hair-shading-v5',
  'hair-shading-v4',
  'hair-shading-v3',
  'hair-shading-v2',
  'hair-shading-v1',
  'epic-hair-cards-v1',
] as const;
export type HairShadingModel = (typeof HAIR_SHADING_MODELS)[number];
const hairVersion = (model: HairShadingModel) => (model.startsWith('hair-shading-v') ? Number(model.slice(14)) : 0);
export function isHairShadingModel(value: unknown): value is HairShadingModel {
  return HAIR_SHADING_MODELS.includes(value as HairShadingModel);
}
/** Models drawn with the fibre material and the deep opacity map. */
export function isFibreModel(model: HairShadingModel) {
  return model !== 'epic-hair-cards-v1';
}
export function hasHairAppearance(model: HairShadingModel) {
  return hairVersion(model) >= 3;
}
export function hasStableHairCoverage(model: HairShadingModel) {
  return hairVersion(model) >= 4;
}
export function hasVolumetricHair(model: HairShadingModel) {
  return hairVersion(model) >= 10;
}
/** Modèles qui montrent les cheveux courts de la lisière. */
export function hasBabyHairs(model: HairShadingModel) {
  return hairVersion(model) >= 15;
}
/** Modèles qui lisent hair-color-v1 (curseurs de couleur façon Blender). */
export function hasBlenderHairColor(model: HairShadingModel) {
  return hairVersion(model) >= 13;
}
/** Modèles qui retirent une partie des frisottis (rendu, ombre, picking). */
export function hasThinnedFlyaways(model: HairShadingModel) {
  return hairVersion(model) >= 14;
}
/** Modèles avec optique soyeuse (fondu racine, TT contre-jour, micro-variation et AA pointes). */
export function hasSilkyHair(model: HairShadingModel) {
  return hairVersion(model) >= 16;
}
/** Modèles dont la transmission à contre-jour est tempérée (v17). */
export function hasTemperedBacklight(model: HairShadingModel) {
  return hairVersion(model) >= 17;
}
export function hasGrazingHair(model: HairShadingModel) {
  return hairVersion(model) >= 8;
}
export function hasCameraHair(model: HairShadingModel) {
  return hairVersion(model) >= 7;
}
export function hasTemporalHair(model: HairShadingModel) {
  return hairVersion(model) >= 6;
}
export function hasCloseupHair(model: HairShadingModel) {
  return hairVersion(model) >= 5;
}
/** Concentrations in pbrt units (brown ≈ 1.3 eumelanin). The default matches the historical brown. */
export const HAIR_TINTS = [
  { id: 'brown', label: 'Brun', eumelanin: 1, pheomelanin: 0.75 },
  { id: 'black', label: 'Noir', eumelanin: 4, pheomelanin: 0.3 },
  { id: 'chestnut', label: 'Châtain clair', eumelanin: 0.5, pheomelanin: 0.5 },
  { id: 'auburn', label: 'Auburn', eumelanin: 0.3, pheomelanin: 1.4 },
  { id: 'blond', label: 'Blond', eumelanin: 0.12, pheomelanin: 0.25 },
  { id: 'beige-blond', label: 'Blond beige', eumelanin: 0.22, pheomelanin: 0.18 },
  // Platine (18 décembre, d'après la vidéo de cl0ne2k) : presque sans mélanine, la fibre garde la teinte de la lumière.
  { id: 'platinum', label: 'Platine', eumelanin: 0.04, pheomelanin: 0.06 },
] as const;
export type HairTint = (typeof HAIR_TINTS)[number]['id'];
/** Concentrations de hair-shading-v10 : la diffusion n'est plus calée sur le brun historique. Mêmes identifiants, aucune préférence modifiée. */
export const HAIR_TINTS_V10: Record<HairTint, { eumelanin: number; pheomelanin: number }> = {
  brown: { eumelanin: 0.55, pheomelanin: 0.38 },
  black: { eumelanin: 5, pheomelanin: 0.2 },
  chestnut: { eumelanin: 0.24, pheomelanin: 0.24 },
  auburn: { eumelanin: 0.08, pheomelanin: 1 },
  blond: { eumelanin: 0.05, pheomelanin: 0.08 },
  'beige-blond': { eumelanin: 0.07, pheomelanin: 0.03 },
  platinum: { eumelanin: 0.015, pheomelanin: 0.01 },
};
export function isHairTint(value: unknown): value is HairTint {
  return HAIR_TINTS.some(tint => tint.id === value);
}
export function hairTint(id: HairTint) {
  return HAIR_TINTS.find(tint => tint.id === id)!;
}

/** Linear RGB σa of a fibre for melanin concentrations (CPU mirror of the shader, for tests and reports). */
export function melaninAbsorption(eumelanin: number, pheomelanin: number): [number, number, number] {
  const { eumelaninSigma: eu, pheomelaninSigma: ph } = HAIR_SHADING;
  return [0, 1, 2].map(i => eumelanin * eu[i]! + pheomelanin * ph[i]!) as [number, number, number];
}
export function hairFresnel(cosTheta: number) {
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  return f0 + (1 - f0) * (1 - Math.min(1, Math.max(0, cosTheta))) ** 5;
}

type Vec3Node = THREE.Node<'vec3'>;
type FloatNode = THREE.Node<'float'>;
const asVec3 = (node: unknown) => node as Vec3Node;
const asFloat = (node: unknown) => node as FloatNode;
const vector3 = (values: readonly number[]) => vec3(values[0]!, values[1]!, values[2]!);

/** Melanin of the current tint; shared by every hair material, changed without recompiling. */
const eumelanin = uniform(HAIR_TINTS[0].eumelanin),
  pheomelanin = uniform(HAIR_TINTS[0].pheomelanin);
const eumelaninV10 = uniform(HAIR_TINTS[0].eumelanin),
  pheomelaninV10 = uniform(HAIR_TINTS[0].pheomelanin);
export function setHairTint(id: HairTint) {
  const tint = hairTint(id),
    v10 = HAIR_TINTS_V10[id];
  eumelanin.value = tint.eumelanin;
  pheomelanin.value = tint.pheomelanin;
  eumelaninV10.value = v10.eumelanin;
  pheomelaninV10.value = v10.pheomelanin;
}
/** hair-color-v1 : absorption par pigment, coloration et variations par mèche, lues seulement par v13. */
const initialColor = hairColorAbsorption(hairColorSettings());
const eumelaninV13 = uniform(new THREE.Vector3(...initialColor.eumelanin)),
  pheomelaninV13 = uniform(new THREE.Vector3(...initialColor.pheomelanin));
const dyeV13 = uniform(new THREE.Vector3(...initialColor.dye));
const randomColorV13 = uniform(hairColorSettings().randomColor),
  randomRoughnessV13 = uniform(hairColorSettings().randomRoughness);
/** hair-root-v1 : pigments de la racine, longueur et fondu en mètres ; longueur 0, la racine n'a aucun effet. */
const rootEumelanin = uniform(new THREE.Vector3()),
  rootPheomelanin = uniform(new THREE.Vector3()),
  rootPigmentLength = uniform(0),
  rootPigmentFade = uniform(0.02);
export function setHairColor(value?: Partial<HairColorSettings> | null, tint?: HairTint) {
  const settings = hairColorSettings(value, tint),
    sigma = hairColorAbsorption(settings);
  eumelaninV13.value.set(...sigma.eumelanin);
  pheomelaninV13.value.set(...sigma.pheomelanin);
  dyeV13.value.set(...sigma.dye);
  randomColorV13.value = settings.randomColor;
  randomRoughnessV13.value = settings.randomRoughness;
  const root = hairRootAbsorption(settings);
  rootEumelanin.value.set(...root.eumelanin);
  rootPheomelanin.value.set(...root.pheomelanin);
  rootPigmentLength.value = settings.rootLength / 1000;
  rootPigmentFade.value = settings.rootFade / 1000;
  return settings;
}
/** 1 for hair-shading-v2; shared by every fibre material, switched without recompiling (v1 keeps its exact nodes). */
const v2 = uniform(1),
  v3 = uniform(1),
  v4 = uniform(1),
  v5 = uniform(1),
  v8 = uniform(1),
  v11 = uniform(1),
  v12 = uniform(0),
  v13 = uniform(0),
  v14 = uniform(0),
  v16 = uniform(0),
  v17 = uniform(0),
  grazingDepth = uniform(HAIR_GRAZING_V9.depth as number);
let temporalHair = true;
const density = uniform(HAIR_APPEARANCE.density.default),
  roughnessControl = uniform(HAIR_APPEARANCE.roughness.default);
export function setHairShadingModel(model: HairShadingModel) {
  const ver = hairVersion(model);
  v2.value = ver >= 2 ? 1 : 0;
  v3.value = ver >= 3 ? 1 : 0;
  v4.value = ver >= 4 ? 1 : 0;
  v5.value = ver >= 5 ? 1 : 0;
  temporalHair = ver >= 6;
  v8.value = ver >= 8 ? 1 : 0;
  v11.value = ver >= 11 ? 1 : 0;
  v12.value = ver >= 12 ? 1 : 0;
  v13.value = ver >= 13 ? 1 : 0;
  v14.value = ver >= 14 ? 1 : 0;
  v16.value = ver >= 16 ? 1 : 0;
  v17.value = ver >= 17 ? 1 : 0;
  grazingDepth.value = model === 'hair-shading-v8' ? HAIR_GRAZING.depth : HAIR_GRAZING_V9.depth;
}
/** hair-scalp-v2 : la sous-couche du cuir chevelu n'apparaît qu'à partir de hair-shading-v17 (anciens modèles intacts). */
export function hairScalpUnderlayerGate() {
  return v17;
}
export function setHairAppearance(d?: number, r?: number) {
  const settings = hairAppearance(d, r);
  density.value = settings.density;
  roughnessControl.value = settings.roughness;
  return settings;
}
/** Même multiplicateur de profondeur optique dans la peau et les cartes. v1/v2 restent à un. */
export const hairDensityNode = () => mix(float(1), density, v3);
export const hairDensityCoverage = (coverage: FloatNode) =>
  v3.greaterThan(0.5).select(coverage.oneMinus().clamp().pow(density).oneMinus(), coverage);
/** σa of the current tint, without per-fibre variation. */
const tintAbsorption = () =>
  asVec3(
    vector3(HAIR_SHADING.eumelaninSigma).mul(eumelanin).add(vector3(HAIR_SHADING.pheomelaninSigma).mul(pheomelanin)),
  );
/** Light through one fibre of the current tint, along the mean chord: the colour of hair seen against light. */
export function hairFibreFilter(darken = 1): Vec3Node {
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  return asVec3(exp(tintAbsorption().mul(-HAIR_SHADING.meanChord * darken)).mul((1 - f0) ** 2));
}

/** 0 pour une fibre géométrique retirée en v14 (même règle entière que `thinnedFlyaway`), 1 sinon. */
const flyawayVisible = () => {
  const { liftSeed, keepEvery } = HAIR_SHADING_V14.flyaways,
    k = uv().y.mul(65535).round();
  const kept = k
    .lessThan(Math.round(liftSeed * 65535))
    .or(k.sub(k.div(keepEvery).floor().mul(keepEvery)).lessThan(0.5));
  return asFloat(v14.greaterThan(0.5).and(kept.not()).select(float(0), float(1)));
};

// ── Deep opacity map ────────────────────────────────────────────────────────────────────────────────
// Rendered from the key light's shadow camera, so the receivers' shadow coordinates address it directly.
// Front: 1/(1+s) of the nearest fibre with enough coverage, s = distance from the light in studio units.
// Layers: cumulative fibre coverage closer than each bound behind that front (additive, RGBA half float).
// Shared by every hair material and the key light's filter, like the tint: one studio renders at a time.
const placeholder = new THREE.DataTexture(new Uint8Array(4), 1, 1);
placeholder.needsUpdate = true;
const deep = {
  front: texture(placeholder),
  layers: texture(placeholder),
  coverage: texture(placeholder),
  matrix: uniform(new THREE.Matrix4()),
  zPerUnit: uniform(1),
  zAtLight: uniform(0),
  texel: uniform(1 / HAIR_SHADING.deepShadow.size),
  /** Coordonnées de carte par unité du studio. */
  perUnit: uniform(new THREE.Vector2()),
  /** 1 while the deep opacity map is rendered and hair-shading-v1 is selected. */
  enabled: uniform(0),
  strandWeight: uniform(1),
};
const deepCoordinates = (position: Vec3Node) => {
  const projected = deep.matrix.mul(vec4(position, 1));
  return vec3(projected.x, projected.y.oneMinus(), projected.z.sub(deep.zAtLight).div(deep.zPerUnit));
};
/** Cumulative coverage at depth `d` behind the front, linear between the layer bounds. */
const layerOpacity = (layers: THREE.Node<'vec4'>, d: FloatNode) => {
  const [b0, b1, b2, b3] = HAIR_SHADING.deepShadow.layers;
  return asFloat(
    layers.x
      .mul(d.div(b0).clamp())
      .add(
        layers.y.sub(layers.x).mul(
          d
            .sub(b0)
            .div(b1 - b0)
            .clamp(),
        ),
      )
      .add(
        layers.z.sub(layers.y).mul(
          d
            .sub(b1)
            .div(b2 - b1)
            .clamp(),
        ),
      )
      .add(
        layers.w.sub(layers.z).mul(
          d
            .sub(b2)
            .div(b3 - b2)
            .clamp(),
        ),
      ),
  );
};
/**
 * Fibre transmittance toward the light and coverage crossed, averaged over a small rotated Vogel disk
 * (per-pixel interleaved gradient noise, deterministic: a paused frame stays pixel-identical).
 */
const deepShadow = (coord: Vec3Node, taps: number, radiusTexels: number, offset: number, rotate = true) => {
  const { extinction } = HAIR_SHADING.deepShadow;
  // v14 : disque fixe pour l'auto-ombrage des cheveux, sans bruit par pixel qui redonnerait du grain.
  const phi = rotate ? interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2) : float(0.7);
  let transmittance: FloatNode = float(0),
    opacity: FloatNode = float(0);
  for (let i = 0; i < taps; i++) {
    const at =
      taps === 1 ? coord.xy : coord.xy.add(vogelDiskSample(int(i), int(taps), phi).mul(deep.texel.mul(radiusTexels)));
    const encoded = deep.front.sample(at).r;
    const front = encoded.greaterThan(1e-6).select(float(1).div(encoded.max(1e-6)).sub(1), float(1e5));
    // Multiplier après l'accumulation half float : garde la précision historique de la
    // carte et ne quantifie qu'une seule fois le facteur de densité, à la lecture.
    const o = layerOpacity(deep.layers.sample(at), coord.z.sub(front).sub(offset).max(0)).mul(hairDensityNode());
    transmittance = asFloat(transmittance.add(exp(o.mul(-extinction))));
    opacity = asFloat(opacity.add(o));
  }
  return { transmittance: transmittance.div(taps), opacity: opacity.div(taps) };
};

/**
 * strand-shadow-v1 (23 décembre 2026) : ombres des vraies mèches. La carte dessinait ses cases en petits blocs sur un
 * rideau en lumière rasante, et coupait net la chevelure entre clair et noir. Carte de 1024², lecture B-spline 3 × 3
 * continue d'une case à l'autre, et pénombre : une source large (`spread`, tangente de son demi-angle) étale l'ombre en
 * proportion de la distance à ce qui la fait, dans un sens propre à chaque mèche, sans bruit par pixel. Lue aux sommets
 * des rubans (`varying`) : par pixel, elle coûtait trois fois plus et laissait encore voir des cases en gros plan. Les
 * cartes de cheveux gardent la lecture de v14. Modifier ces constantes exige un nouveau modèle versionné.
 */
export const STRAND_SHADOW = { model: 'strand-shadow-v1', size: 1024, offset: 0.45, spread: 0.18, most: 2.5 } as const;
/** Distance à la mèche la plus proche de la lumière, en unités du studio (très négative sans mèche). */
const behindFront = (at: THREE.Node<'vec2'>, z: FloatNode) => {
  const encoded = deep.front.sample(at).r;
  return z.sub(encoded.greaterThan(1e-6).select(float(1).div(encoded.max(1e-6)).sub(1), float(1e5)));
};
/** Pénombre au point lu, en coordonnées de carte. */
const strandPenumbra = (coord: Vec3Node) =>
  deep.perUnit.mul(
    behindFront(coord.xy, coord.z).sub(STRAND_SHADOW.offset).mul(STRAND_SHADOW.spread).clamp(0, STRAND_SHADOW.most),
  );
/** Tourne un déplacement selon la mèche. */
const strandTurn = (x: number, y: number) => {
  const angle = uv().y.mul(1571),
    c = cos(angle),
    s = cos(angle.sub(Math.PI / 2));
  return vec2(c.mul(x).sub(s.mul(y)), s.mul(x).add(c.mul(y)));
};
const strandSelfOpacity = (coord: Vec3Node) => {
  const { extinction } = HAIR_SHADING.deepShadow,
    at = coord.xy.div(deep.texel),
    cell = at.floor(),
    f = at.sub(cell).sub(0.5),
    spread = strandPenumbra(coord).toVar(),
    even = spread.x.div(deep.texel.mul(3)).clamp();
  const weights = [
    f.sub(0.5).mul(f.sub(0.5)).mul(0.5),
    f.mul(f).negate().add(0.75),
    f.add(0.5).mul(f.add(0.5)).mul(0.5),
  ];
  let light: FloatNode = float(0);
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 3; x++) {
      const uvAt = cell
          .add(vec2(x - 0.5, y - 0.5))
          .mul(deep.texel)
          .add(strandTurn(x - 1, y - 1).mul(spread)),
        depth = behindFront(uvAt, asFloat(coord.z)).sub(STRAND_SHADOW.offset).max(0),
        o = layerOpacity(deep.layers.sample(uvAt), asFloat(depth)).mul(hairDensityNode());
      light = asFloat(
        light.add(exp(o.mul(-extinction)).mul(mix(weights[x]!.x.mul(weights[y]!.y), float(1 / 9), even))),
      );
    }
  return asFloat(light.max(1e-6).log().div(-extinction).max(0));
};
/** Ombre de la tête sur les vraies mèches : même pénombre, cinq lectures. */
const strandHeadShadow = (depth: THREE.DepthTexture, shadowCoord: Vec3Node) => {
  const z = shadowCoord.z.sub(deep.zAtLight).div(deep.zPerUnit),
    spread = strandPenumbra(vec3(shadowCoord.xy, z) as unknown as Vec3Node)
      .add(deep.texel)
      .toVar();
  let lit: FloatNode = float(0);
  for (let i = 0; i < 5; i++) {
    const r = Math.sqrt((i + 0.5) / 5) * 1.3,
      a = i * 2.39996,
      tap = texture(depth, shadowCoord.xy.add(strandTurn(r * Math.cos(a), r * Math.sin(a)).mul(spread)));
    lit = asFloat(
      lit.add(tap.compare(shadowCoord.z.add(headOcclusion.bias) as unknown as FloatNode) as unknown as FloatNode),
    );
  }
  return asFloat(lit.div(5));
};

type KeyShadowInput = {
  depthTexture: THREE.DepthTexture;
  shadowCoord: Vec3Node;
  shadow: THREE.LightShadow;
  depthLayer: FloatNode;
};
/** hair-head-occlusion-v1 : seuls les cheveux lisent la profondeur de la tête ; peau, yeux et bijoux l'ignorent. */
export function headShadowOnHair({ shadowCoord, shadow, depthLayer }: KeyShadowInput, builder: THREE.NodeBuilder) {
  if (!headTarget) return float(1);
  const head = (builder.material as HairNodeMaterial).ribbons
    ? strandHeadShadow(headTarget.depthTexture!, shadowCoord)
    : asFloat(
        (PCFShadowFilter as unknown as (inputs: object) => THREE.Node)({
          depthTexture: headTarget.depthTexture,
          shadowCoord: vec3(shadowCoord.xy, shadowCoord.z.add(headOcclusion.bias)),
          shadow,
          depthLayer,
        }),
      );
  return mix(float(1), head, headOcclusion.enabled);
}
/** Part de lumière qui traverse les cheveux jusqu'à la peau, aux yeux et aux bijoux. */
export function hairReceiverShadow(shadowCoord: Vec3Node) {
  const z = shadowCoord.z.sub(deep.zAtLight).div(deep.zPerUnit);
  const hair = deepShadow(
    vec3(shadowCoord.xy, z),
    HAIR_SHADING.deepShadow.receiverTaps,
    HAIR_SHADING.deepShadow.receiverRadius,
    0,
  ).transmittance;
  return mix(float(1), hair, deep.enabled);
}
/**
 * Shadow filter of the key light: the usual PCF on the shadow map (jewelry only), times the soft transmittance
 * of the hair in front of the receiver. Hair materials get the PCF only and apply their own fibre terms.
 */
export const keyShadowFilter = Fn(
  // Champs nommés un par un : Three passe un accès indirect, que `...` copierait vide.
  ({ depthTexture, shadowCoord, shadow, depthLayer }: KeyShadowInput, builder: THREE.NodeBuilder) => {
    const input = { depthTexture, shadowCoord, shadow, depthLayer };
    // The runtime filter takes one object (three 0.186), unlike its published typings.
    const body = asFloat((PCFShadowFilter as unknown as (inputs: object) => THREE.Node)(input));
    if (builder.material instanceof HairNodeMaterial)
      return headTarget ? body.mul(headShadowOnHair(input, builder)) : body;
    return body.mul(hairReceiverShadow(shadowCoord));
  },
);

/** Custom shadow filter of three's node renderer (absent from the published typings). */
type ShadowWithFilter = { filterNode: unknown };
export const HAIR_LAYER = 5;
const shadowFromHair = new THREE.Matrix4();
/**
 * hair-head-occlusion-v1 (8 décembre 2026, retour utilisateur : vus de dos, les cheveux paraissent éclairés à travers
 * le crâne). La peau ne projette rien dans la carte d'ombre de Three, qui ne contient que les bijoux : la lumière clé
 * atteignait donc l'arrière de la chevelure comme si la tête était transparente, avec un contre-jour clair. La passe
 * d'ombre des cheveux rend aussi la profondeur de la peau depuis la caméra d'ombre de la lumière clé ; seuls les
 * matériaux de cheveux la lisent (même PCF que la carte de Three). La peau, les yeux et les bijoux gardent exactement
 * leur éclairage. Biais en unités du studio, vers la lumière, pour que les racines posées sur le cuir chevelu ne
 * s'ombrent pas elles-mêmes. Modifier ces constantes exige un nouveau modèle versionné.
 */
export const HAIR_HEAD_OCCLUSION = { model: 'hair-head-occlusion-v1', size: 1024, bias: 0.2 } as const;
const HEAD_OCCLUDER_LAYER = 6;
/** Chevelure à projeter dans les cartes d'opacité. */
export interface ShadowHair {
  coverage: THREE.Texture;
  root?: THREE.Object3D;
  volume?: HairVolumeTextures | null;
  shadowRevision?: number;
  /** Encombrement à couvrir par la carte d'ombre ; absent : cadre fixe. */
  shadowReach?: THREE.Box3 | null;
  /** Côté des cartes d'opacité ; absent : celui du modèle de cheveux. */
  shadowSize?: number;
  beginShadow?(full: boolean): { weight: number; restore(): void };
}
/** Partagée par les studios successifs, comme les uniformes `deep` : les matériaux compilés gardent sa texture. */
let headTarget: THREE.RenderTarget | null = null;
const headOcclusion = { enabled: uniform(0), bias: uniform(0) };
const headMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, colorWrite: false });
/**
 * Renders the deep opacity map of the visible hair before each frame, from the key light's shadow camera.
 * Three's shadow map holds the jewelry only: the head is drawn into its own depth map, read by the hair alone
 * (hair-head-occlusion-v1).
 */
export class HairDeepShadow {
  private front: THREE.RenderTarget;
  private layers: THREE.RenderTarget;
  // Nearest fibre by MAX blending of 1/(1+s), not by depth test: with alpha-tested cards, the depth test gave
  // a few different texels from one frame to the next on Apple GPUs; MAX is exact and order-independent.
  private frontMaterial = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquation: THREE.MaxEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation,
  });
  private layerMaterial = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquation: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
  });
  private clear = new THREE.Color();
  private lightPosition = new THREE.Vector3();
  private lightDirection = new THREE.Vector3();
  /** Last render time on the CPU side (submission), not a GPU duration. */
  lastSubmitMs = 0;
  private cache = new HairShadowCache();
  renderedPasses = 0;
  cacheHits = 0;
  /** Qualification : même rendu en recalculant les passes à chaque image. */
  forceUpdate = false;
  /** Qualification de l'échantillonnage des fibres v2 dans les deux passes d'ombre. */
  fullFibres = false;
  invalidate() {
    this.cache.invalidate();
  }
  /** Proof harnesses only: render as if the map were empty, to measure what it changes. */
  bypass = false;

  constructor(
    private renderer: THREE.WebGPURenderer,
    private light: THREE.DirectionalLight,
  ) {
    const { size, frontCoverage, layers } = HAIR_SHADING.deepShadow;
    const options = {
      type: THREE.HalfFloatType,
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
      generateMipmaps: false,
    };
    this.front = new THREE.RenderTarget(size, size, {
      ...options,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
    this.layers = new THREE.RenderTarget(size, size, { ...options, depthBuffer: false });
    for (const target of [this.front, this.layers]) target.texture.colorSpace = THREE.NoColorSpace;
    deep.front.value = this.front.texture;
    deep.layers.value = this.layers.texture;
    if (!headTarget) {
      const { size: headSize } = HAIR_HEAD_OCCLUSION;
      const depthTexture = new THREE.DepthTexture(headSize, headSize);
      headTarget = new THREE.RenderTarget(headSize, headSize, { depthBuffer: true, depthTexture });
    }
    headTarget.depthTexture!.compareFunction = renderer.reversedDepthBuffer
      ? THREE.GreaterEqualCompare
      : THREE.LessEqualCompare;
    (light.shadow as unknown as ShadowWithFilter).filterNode = keyShadowFilter;

    // Les tubes ont une vraie section : pas de lecture de l'atlas des cartes sur leurs UV racine/pointe.
    // v14 : les frisottis retirés du rendu ne projettent pas non plus d'ombre.
    const coverage = geometryAttribute('hairStrand', 'float')
        .greaterThan(0.5)
        .select(deep.strandWeight.mul(flyawayVisible()), deep.coverage.r),
      s = deepCoordinates(asVec3(positionWorld)).z;
    this.frontMaterial.colorNode = Fn(() => {
      Discard(coverage.lessThan(frontCoverage));
      return vec4(float(1).div(s.add(1)), 0, 0, 1);
    })();
    // Fragment order is fixed by the draw order, so the additive sum is reproducible frame to frame.
    const at = deepCoordinates(asVec3(positionWorld));
    const encoded = deep.front.sample(at.xy).r;
    const d = at.z.sub(encoded.greaterThan(1e-6).select(float(1).div(encoded.max(1e-6)).sub(1), at.z)).max(0);
    const below = (bound: number) => float(1).sub(smoothstep(bound * 0.85, bound * 1.15, d));
    this.layerMaterial.colorNode = vec4(below(layers[0]), below(layers[1]), below(layers[2]), 1).mul(coverage);
  }

  /** La lumière suit la pose de tête : la carte reste valable tant que la chevelure n'a pas bougé par rapport à elle. */
  private place() {
    const { light } = this,
      e = light.shadow.matrix.elements;
    deep.matrix.value.copy(light.shadow.matrix);
    this.lightPosition.setFromMatrixPosition(light.matrixWorld);
    this.lightDirection.setFromMatrixPosition(light.target.matrixWorld).sub(this.lightPosition).normalize();
    const { x: dx, y: dy, z: dz } = this.lightDirection,
      { x: px, y: py, z: pz } = this.lightPosition;
    deep.zPerUnit.value = e[2]! * dx + e[6]! * dy + e[10]! * dz;
    deep.perUnit.value.set(Math.hypot(e[0]!, e[4]!, e[8]!), Math.hypot(e[1]!, e[5]!, e[9]!));
    deep.zAtLight.value = e[2]! * px + e[6]! * py + e[10]! * pz + e[14]!;
  }
  /** Hair to project, or null for none (the map then stays clear and transmits everything). */
  render(
    scene: THREE.Scene,
    hair: ShadowHair | null,
    enabled: boolean,
    /** Peau qui masque la lumière clé pour les cheveux (hair-head-occlusion-v1) ; absente = aucun masque. */
    head: THREE.Mesh | null = null,
  ) {
    deep.enabled.value = hair && enabled && !this.bypass ? 1 : 0;
    headOcclusion.enabled.value = 0;
    bindHairVolume(hair?.root ? { volume: hair.volume ?? null, root: hair.root } : null);
    this.lastSubmitMs = 0;
    if (!hair || !enabled || this.bypass) {
      fitKeyShadow(this.light);
      this.cache.invalidate();
      return;
    }
    this.fitMaps(hair);
    const started = performance.now(),
      renderer = this.renderer,
      light = this.light,
      camera = light.shadow.camera;
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    lockShadowCamera(light);
    light.shadow.updateMatrices(light);
    hair.root?.updateWorldMatrix(true, false);
    fitKeyShadow(light, hair.root, hair.shadowReach);
    head?.updateWorldMatrix(true, false);
    const headPosition = head?.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const state = [
      hair.shadowRevision ?? -1,
      hair.coverage.version,
      Number(this.fullFibres),
      // La tête suit la lumière (pose de tête) : seuls son maillage, sa géométrie et sa place relative comptent. Les
      // expressions du visage ne déplacent pas le crâne : la carte n'est pas refaite pour elles.
      head?.id ?? -1,
      headPosition?.version ?? -1,
      ...(hair.root ? shadowFromHair.multiplyMatrices(light.shadow.matrix, hair.root.matrixWorld) : light.shadow.matrix)
        .elements,
      ...(head ? shadowFromHair.multiplyMatrices(light.shadow.matrix, head.matrixWorld).elements : []),
    ];
    this.place();
    const { near, far } = camera as THREE.OrthographicCamera;
    headOcclusion.bias.value =
      ((renderer.reversedDepthBuffer ? 1 : -1) * HAIR_HEAD_OCCLUSION.bias) / Math.max(1e-6, far - near);
    if (!this.forceUpdate && hair.shadowRevision !== undefined && this.cache.matches(hair, state, 5)) {
      this.cacheHits++;
      headOcclusion.enabled.value = head && headTarget ? 1 : 0;
      return;
    }
    deep.coverage.value = hair.coverage;
    const draw = () => {
        renderer.render(scene, camera);
        this.renderedPasses++;
      },
      sample = hair.beginShadow?.(this.fullFibres);
    deep.strandWeight.value = sample?.weight ?? 1;
    try {
      this.inPass(scene, this.frontMaterial, this.front, draw);
      this.inPass(scene, this.layerMaterial, this.layers, draw);
      if (head && headTarget) {
        this.inPass(scene, headMaterial, headTarget, draw, head);
        headOcclusion.enabled.value = 1;
      }
      this.cache.remember(hair, state);
    } finally {
      sample?.restore();
      deep.strandWeight.value = 1;
    }
    this.lastSubmitMs = performance.now() - started;
  }
  private fitMaps(hair: ShadowHair) {
    const size = hair.shadowSize ?? (temporalHair ? HAIR_TEMPORAL.shadowSize : HAIR_SHADING.deepShadow.size);
    if (this.front.width !== size) {
      this.front.setSize(size, size);
      this.layers.setSize(size, size);
      this.cache.invalidate();
    }
    deep.texel.value = 1 / size;
    // Deux faces dans un seul dessin : ni la profondeur MAX ni la couverture additive ne dépendent de leur orientation.
    this.frontMaterial.forceSinglePass = temporalHair;
    this.layerMaterial.forceSinglePass = temporalHair;
  }
  /**
   * startup-early-brush-v1 : compile les trois passes pour une coupe encore masquée. Sans cela, cinq pipelines se
   * créaient de façon synchrone à sa première image, et le studio se figeait une seconde au tout premier chargement.
   *
   * Un matériau de remplacement emprunte à chaque objet sa déformation le temps d'un dessin, puis Three la lui retire :
   * mis en file, il compilerait sans elle un shader inutile. Il la garde donc ici jusqu'à la fin de chaque compilation,
   * une mèche après l'autre ; rien d'autre ne s'en sert tant qu'aucune coupe n'est affichée.
   */
  async prepare(scene: THREE.Scene, hair: ShadowHair & { root: THREE.Object3D }, head: THREE.Mesh | null) {
    this.fitMaps(hair);
    deep.coverage.value = hair.coverage;
    const { camera } = this.light.shadow,
      meshes: THREE.Mesh[] = [],
      { visible } = hair.root;
    hair.root.visible = true;
    // Les cheveux de lisière ne projettent pas : les passes les retirent.
    const sample = hair.beginShadow?.(this.fullFibres);
    hair.root.traverseVisible(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.layers.isEnabled(HAIR_LAYER) && !Array.isArray(mesh.material) && mesh.material.visible)
        meshes.push(mesh);
    });
    sample?.restore();
    hair.root.visible = visible;
    const compile = (root: THREE.Object3D, target: THREE.RenderTarget) => {
      // `compileAsync` lit la profondeur du canevas, pas celle de la cible : le pipeline n'aurait jamais servi.
      const { renderer } = this,
        { depth } = renderer;
      renderer.depth = target.depthBuffer;
      try {
        return renderer.compileAsync(root, camera, scene);
      } finally {
        renderer.depth = depth;
      }
    };
    const strands = async (material: THREE.MeshBasicNodeMaterial, target: THREE.RenderTarget) => {
      const own = material.positionNode;
      try {
        for (const mesh of meshes) {
          material.positionNode = (mesh.material as THREE.NodeMaterial).positionNode ?? own;
          let job!: Promise<void>;
          this.inPass(scene, material, target, () => {
            job = compile(mesh, target);
          });
          await job;
        }
      } finally {
        material.positionNode = own;
      }
    };
    const jobs = [strands(this.frontMaterial, this.front), strands(this.layerMaterial, this.layers)];
    if (head && headTarget)
      this.inPass(scene, headMaterial, headTarget, () => jobs.push(compile(head, headTarget!)), head);
    await Promise.all(jobs);
  }
  /** Pose l'état d'une passe d'ombre le temps de `run`, puis remet exactement celui du studio. */
  private inPass(
    scene: THREE.Scene,
    material: THREE.Material,
    target: THREE.RenderTarget,
    run: () => void,
    head: THREE.Mesh | null = null,
  ) {
    // The pipeline may leave its normal MRT on the renderer: these single-target passes must not inherit it.
    const { renderer } = this,
      { camera } = this.light.shadow,
      previous = renderer.getRenderTarget(),
      mrt = renderer.getMRT(),
      alpha = renderer.getClearAlpha(),
      { overrideMaterial, backgroundNode } = scene,
      layers = camera.layers.mask,
      headLayers = head?.layers.mask;
    renderer.getClearColor(this.clear);
    try {
      scene.backgroundNode = null;
      head?.layers.enable(HEAD_OCCLUDER_LAYER);
      camera.layers.set(head ? HEAD_OCCLUDER_LAYER : HAIR_LAYER);
      renderer.setClearColor(0x000000, 0);
      renderer.setMRT(null);
      scene.overrideMaterial = material;
      renderer.setRenderTarget(target);
      run();
    } finally {
      if (head) head.layers.mask = headLayers!;
      scene.overrideMaterial = overrideMaterial;
      scene.backgroundNode = backgroundNode;
      camera.layers.mask = layers;
      renderer.setRenderTarget(previous);
      renderer.setMRT(mrt);
      renderer.setClearColor(this.clear, alpha);
    }
  }

  dispose() {
    bindHairVolume(null);
    deep.enabled.value = 0;
    headOcclusion.enabled.value = 0;
    deep.front.value = placeholder;
    deep.layers.value = placeholder;
    deep.coverage.value = placeholder;
    const shadow = this.light.shadow as unknown as ShadowWithFilter;
    if (shadow.filterNode === keyShadowFilter) shadow.filterNode = null;
    this.front.dispose();
    this.layers.dispose();
    this.frontMaterial.dispose();
    this.layerMaterial.dispose();
    this.cache.invalidate();
  }
}

// ── Fibre BSDF ──────────────────────────────────────────────────────────────────────────────────────

const gaussian = (width: FloatNode, x: FloatNode) =>
  exp(x.mul(x).div(width.mul(width).mul(-2))).div(width.mul(Math.sqrt(2 * Math.PI)));
const fresnel = (cosTheta: FloatNode) => {
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  return float(1)
    .sub(cosTheta.clamp())
    .pow(5)
    .mul(1 - f0)
    .add(f0);
};

class HairLightingModel extends THREE.LightingModel {
  direct(input: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder) {
    const material = builder.material as HairNodeMaterial;
    const fibre = material.fibreNode,
      sigma = material.absorptionNode,
      width = material.widthNode;
    const L = asVec3(input.lightDirection),
      V = positionViewDirection,
      lightColor = asVec3(input.lightColor);
    const { reflectedLight } = input;
    const sinL = fibre.dot(L).clamp(-1, 1),
      sinV = fibre.dot(V).clamp(-1, 1);
    const cosD = cos(sinV.asin().sub(sinL.asin()).abs().mul(0.5)).max(0.05);
    const lp = L.sub(fibre.mul(sinL)),
      vp = V.sub(fibre.mul(sinV));
    const cosPhi = lp
      .dot(vp)
      .div(sqrt(lp.dot(lp).mul(vp.dot(vp))).max(1e-4))
      .clamp(-1, 1);
    const cosHalfPhi = sqrt(cosPhi.mul(0.5).add(0.5).clamp());
    const theta = sinL.add(sinV),
      shift = material.shiftNode;
    const variance = width.mul(width);
    // Intégration d'une empreinte de pixel : élargit seulement les lobes trop fins pour l'écran.
    const pixelVariance = theta
      .dFdx()
      .pow(2)
      .add(theta.dFdy().pow(2))
      .mul(HAIR_ANTIALIAS.specularVariance)
      .min(HAIR_ANTIALIAS.maxSpecularVariance);
    const filtered = (sigma: FloatNode) =>
      material.filterReflections ? v4.greaterThan(0.5).select(sqrt(sigma.mul(sigma).add(pixelVariance)), sigma) : sigma;

    // R: reflection at the cuticle, widened with the azimuth.
    const mR = gaussian(
      filtered(asFloat(variance.mul(Math.SQRT2).mul(cosHalfPhi).max(0.002))),
      theta.add(shift.mul(2)),
    );
    const r = mR.mul(cosHalfPhi.mul(0.25)).mul(fresnel(sqrt(L.dot(V).mul(0.5).add(0.5).clamp())));
    // TT: transmission through the fibre, strongest when lit from behind (v16: halo chaud sur pointes fines).
    const nPrime = float(1.19).div(cosD).add(cosD.mul(0.36)),
      a = float(1).div(nPrime);
    const h = cosHalfPhi.mul(a.mul(cosPhi.mul(-0.8).add(0.6)).add(1));
    const fTT = fresnel(cosD.mul(sqrt(float(1).sub(h.mul(h)).clamp())));
    const tipWeight = material.volumetric
      ? smoothstep(HAIR_SHADING_V16.tipTransmission.start, 1, material.tipNode).mul(v16).mul(float(1).sub(v17))
      : float(0);
    const pathTT = sqrt(float(1).sub(h.mul(a).pow(2)).clamp())
      .mul(2)
      .div(cosD)
      .mul(mix(float(1), float(HAIR_SHADING_V16.tipTransmission.chordScale), tipWeight));
    const tt = asVec3(exp(sigma.mul(pathTT).negate()))
      .mul(gaussian(filtered(asFloat(variance.mul(0.5).max(0.002))), theta.sub(shift)))
      .mul(exp(cosPhi.mul(-3.65).sub(3.98)))
      .mul(float(1).sub(fTT).pow(2))
      .mul(mix(float(1), float(1 + HAIR_SHADING_V16.tipTransmission.boost), tipWeight));
    // TRT: internal reflection, the tinted secondary highlight.
    const fTRT = fresnel(cosD.mul(0.5));
    const pathTRT = sqrt(float(1).sub(a.mul(a).mul(0.75)).clamp())
      .mul(4)
      .div(cosD);
    const trt = asVec3(exp(sigma.mul(pathTRT).negate()))
      .mul(gaussian(filtered(asFloat(variance.mul(2))), theta.sub(shift.mul(4))))
      .mul(exp(cosPhi.mul(17).sub(16.78)))
      .mul(float(1).sub(fTRT).pow(2).mul(fTRT));

    // Multiple scattering through the coverage crossed toward the light (deep opacity map).
    const { global, local, wrap } = HAIR_SHADING.scattering;
    const extinction = material.opacityTowardLightNode.mul(HAIR_SHADING.deepShadow.extinction);
    const direct = mix(float(1), exp(extinction.negate()), deep.enabled);
    if (material.volumetric) {
      const layers = asFloat(material.opacityTowardLightNode.mul(deep.enabled));
      const multiple = directMultipleScattering({
        theta,
        cosD,
        shift,
        width: filtered(width),
        sigma,
        layers,
        direct: asFloat(direct),
        gaussian,
      });
      // v17 : le TT traverse la masse avec l'extinction du TT d'environnement (direct^1,6) et reçoit ttGain.
      const { ttGain, ttExtinction } = HAIR_SHADING_V17;
      const ttThrough = mix(
        float(1),
        asFloat(direct)
          .max(1e-6)
          .pow(ttExtinction - 1)
          .mul(ttGain),
        v17,
      );
      asVec3(reflectedLight.directSpecular).addAssign(
        lightColor
          .mul(direct)
          .mul(r.add(tt.mul(ttThrough)).add(trt))
          .mul(material.occlusionNode),
      );
      asVec3(reflectedLight.directDiffuse).addAssign(
        lightColor.mul(multiple).mul(material.scatterOcclusionNode ?? material.occlusionNode),
      );
      return;
    }
    const forward = material.forwardAlbedoNode,
      backward = material.backwardAlbedoNode;
    const scattered = mix(vec3(1), asVec3(exp(forward.oneMinus().mul(extinction).negate())), deep.enabled);
    // Diffuse-like spread: wrapped lighting around the view-facing normal, mixed with Kajiya-Kay.
    const facing = V.sub(fibre.mul(sinV)).normalize();
    const spread = facing
      .dot(L)
      .add(wrap)
      .div((1 + wrap) ** 2)
      .clamp()
      .mix(float(1).sub(sinL.abs()), 0.33)
      .mul(1 / Math.PI);
    // Light that reached this depth through the fibres, then sent back by the volume around this fibre.
    const multiple = scattered.sub(direct).max(0).mul(global).add(direct.mul(local)).mul(backward).mul(spread);

    asVec3(reflectedLight.directSpecular).addAssign(
      lightColor.mul(direct).mul(r.add(tt).add(trt)).mul(material.occlusionNode),
    );
    asVec3(reflectedLight.directDiffuse).addAssign(lightColor.mul(multiple).mul(material.occlusionNode));
  }

  indirect(builder: THREE.NodeBuilder) {
    const material = builder.material as HairNodeMaterial;
    const environment = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment;
    if (material.volumetric && environment) {
      const { reflectedLight } = builder.context as unknown as { reflectedLight: THREE.LightingModelReflectedLight };
      const light = environmentScattering({
        fibre: material.fibreNode,
        view: positionViewDirection,
        sigma: material.absorptionNode,
        shift: material.shiftNode,
        width: material.widthNode,
        density: hairDensityNode(),
        environment,
        transmission: asFloat(mix(float(1), float(HAIR_SHADING_V17.ttGain), v17)),
      });
      asVec3(reflectedLight.indirectDiffuse).addAssign(
        light.diffuse.mul(material.scatterOcclusionNode ?? material.occlusionNode),
      );
      asVec3(reflectedLight.indirectSpecular).addAssign(light.specular.mul(material.occlusionNode));
      this.ambientOcclusion(builder);
      return;
    }
    const { radiance, iblIrradiance, irradiance, reflectedLight } = builder.context as unknown as {
      radiance: Vec3Node;
      iblIrradiance?: Vec3Node;
      irradiance: Vec3Node;
      reflectedLight: THREE.LightingModelReflectedLight;
    };
    const { specular, diffuse } = HAIR_SHADING.ambient,
      f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
    const albedo = material.backwardAlbedoNode;
    // Three r187 séparait l'éclairement de l'environnement (`iblIrradiance`, × π) de celui des lumières ambiantes
    // (`irradiance`). r188 additionne l'environnement × π dans `irradiance`. Le studio n'a aucune lumière ambiante :
    // `irradiance / π` redonne alors exactement l'ancien `iblIrradiance / π + irradiance`.
    const ambient = iblIrradiance
      ? asVec3(iblIrradiance.mul(1 / Math.PI)).add(irradiance)
      : irradiance.mul(1 / Math.PI);
    asVec3(reflectedLight.indirectDiffuse).addAssign(
      asVec3(ambient).mul(albedo).mul(diffuse).mul(material.occlusionNode),
    );
    // Cuticle reflection plus the tinted TRT highlight, from the environment along the view-facing normal.
    const tint = asVec3(exp(material.absorptionNode.mul(-3.3)))
      .mul(0.3)
      .add(f0 * 2);
    asVec3(reflectedLight.indirectSpecular).addAssign(radiance.mul(tint).mul(specular).mul(material.occlusionNode));
    this.ambientOcclusion(builder);
  }

  ambientOcclusion(builder: THREE.NodeBuilder) {
    const { ambientOcclusion, reflectedLight } = builder.context as unknown as {
      ambientOcclusion: FloatNode;
      reflectedLight: THREE.LightingModelReflectedLight;
    };
    asVec3(reflectedLight.indirectDiffuse).mulAssign(ambientOcclusion);
    asVec3(reflectedLight.indirectSpecular).mulAssign(ambientOcclusion);
  }
}

/** Card material lit by hair-shading-v1; its nodes are set by `createHairMaterial`. */
export class HairNodeMaterial extends THREE.MeshStandardNodeMaterial {
  /** Les matériaux de sourcils conservent leur modèle indépendant de la qualité des cheveux. */
  filterReflections = true;
  /** hair-shading-v10 : double diffusion et environnement par lobes, compilés à part pour laisser v1–v9 intacts. */
  volumetric = false;
  /** Vraies mèches en rubans : ombres strand-shadow-v1. */
  ribbons = false;
  /** Fibre direction in view space, unit length. */
  fibreNode: Vec3Node = vec3(0, 1, 0);
  /** σa of this fibre, per unit radius. */
  absorptionNode: Vec3Node = vec3(1);
  /** Cuticle tilt of this fibre, sin θ units. */
  shiftNode: FloatNode = float(HAIR_SHADING.cuticleShift);
  /** Longitudinal roughness of this fibre (lobe width in sin θ units = width²). */
  widthNode: FloatNode = float(HAIR_SHADING.roughness);
  forwardAlbedoNode: Vec3Node = vec3(0.5);
  backwardAlbedoNode: Vec3Node = vec3(0.1);
  /** Coverage crossed by the key light before this fragment (deep opacity map). */
  opacityTowardLightNode: FloatNode = float(0);
  occlusionNode: FloatNode = float(1);
  /** Même part pour la lumière diffusée par la masse, par couleur (hair-depth-v1) ; absente : `occlusionNode`. */
  scatterOcclusionNode: Vec3Node | null = null;
  /** Position racine (0) → pointe (1) lue dans Tangent.a pour le lobe TT contre-jour v16. */
  tipNode: FloatNode = float(0);
  setupLightingModel() {
    return new HairLightingModel() as unknown as THREE.PhysicalLightingModel;
  }
}

/** hair-depth-v1 : lumière en plus d'une mèche isolée, que ses voisines ne cachent d'aucun côté. */
export const HAIR_DEPTH_RIM = 0.2;

/** Rubans (hair-strands.ts) : direction de la fibre une fois la mèche déplacée, écrite par leur nœud de position. */
export const strandTangent = varyingProperty('vec3', 'strandTangent') as unknown as Vec3Node;
/** Cartes en mouvement (hair-card-motion.ts) : pente ajoutée à la fibre dans le repère de la carte, nulle au repos. */
export const cardMotionSlope = varyingProperty('vec3', 'cardMotionSlope') as unknown as Vec3Node;

/**
 * Builds the hair-shading-v1 material of one style. Tangent atlas: RGB fibre direction in the card's tangent space,
 * A root (0) to tip (1); the bitangent component is negated once for glTF's flipped V, as in the historical material.
 * The geometric bitangent is used (not the face-flipped one) so that both sides of a card see the same fibre.
 */
export function createHairMaterial(
  attribute: THREE.Texture,
  tangent: THREE.Texture,
  geometric = false,
  filterAtlas = true,
  volumetric = false,
  ribbons = false,
  animated = false,
) {
  const sample = (map: THREE.Texture) =>
    filterAtlas ? texture(map, uv()).bias(v5.mul(HAIR_ANTIALIAS_V5.atlasBias)) : texture(map, uv());
  const attrs = geometric ? vec4(1, 1, uv().y, 1) : sample(attribute);
  const atlas = geometric ? vec4(0, 1, 0, uv().x) : sample(tangent);
  const material = new HairNodeMaterial({
    side: THREE.DoubleSide,
    roughness: 0.5,
    metalness: 0,
    alphaTest: 0,
    alphaToCoverage: true,
  });
  material.volumetric = volumetric;
  material.ribbons = ribbons;
  const tangentView = modelViewMatrix.mul(vec4(ribbons ? strandTangent : tangentGeometry.xyz, 0)).xyz.normalize();
  const bitangentView = modelViewMatrix
    .mul(vec4(normalLocal.cross(tangentGeometry.xyz).mul(tangentGeometry.w), 0))
    .xyz.normalize();
  const direction = vec2(atlas.r.mul(2).sub(1), atlas.g.mul(2).sub(1).negate()).normalize();
  const cardFibre = asVec3(
    geometric ? tangentView : tangentView.mul(direction.x).add(bitangentView.mul(direction.y)).normalize(),
  );
  // hair-locks-v1 n'existe que sur les matériaux volumétriques : v1–v9 gardent leurs nœuds exacts.
  const locks = volumetric
    ? hairLockFactors(v11 as unknown as FloatNode, asFloat(atlas.a), asFloat(attrs.b.sub(0.5).mul(2)))
    : noHairLocks();
  const surface = modelViewMatrix.mul(vec4(normalLocal, 0)).xyz.normalize();
  const fibreV12 = asVec3(cardFibre.add(surface.mul(locks.tilt)).normalize());
  if (volumetric) {
    // v13 : axe de pousse lissé entre cartes, ramené dans le plan de la carte et orienté comme elle (le signe porte la cuticule).
    const flow = hairFlowView(),
      along = flow.axis.sub(surface.mul(flow.axis.dot(surface)));
    const aligned = along.mul(sign(along.dot(cardFibre))),
      weight = flow.confidence.mul(HAIR_FLOW.strength).mul(along.length().smoothstep(0.2, 0.5));
    const fibreV13 = asVec3(
      mix(cardFibre, aligned.normalize(), weight)
        .add(surface.mul(locks.tilt.mul(HAIR_FLOW.tilt)))
        .normalize(),
    );
    material.fibreNode = asVec3(v13.greaterThan(0.5).select(fibreV13, fibreV12));
  } else material.fibreNode = cardFibre;
  if (animated && !ribbons) {
    // hair-card-motion-v2 : la pente d(shift)/ds des guides fait tourner les reflets des cartes et de leurs fibres.
    // Nulle au repos (swing = 0), sans coût ni changement de pixels tant que la coupe ne bouge pas.
    const viewScale = modelViewMatrix
        .mul(vec4(1, 0, 0, 0))
        .xyz.length()
        .max(1e-6),
      slopeView = modelViewMatrix.mul(vec4(cardMotionSlope, 0)).xyz.div(viewScale);
    material.fibreNode = asVec3(material.fibreNode.add(slopeView).normalize());
  }

  // Per-fibre melanin and roughness from the strand seed; darker roots over the first part of the card.
  const seed = attrs.b.sub(0.5).mul(2),
    { fibreVariation, root, roughness, roughnessVariation, meanChord } = HAIR_SHADING;
  const melanin = seed
    .mul(fibreVariation)
    .add(1)
    .mul(
      float(1).add(
        float(1)
          .sub(smoothstep(0, root.extent, atlas.a))
          .mul(root.darken),
      ),
    );
  const sigmaV12 = asVec3(
    vector3(HAIR_SHADING.eumelaninSigma)
      .mul(volumetric ? eumelaninV10.mul(locks.eumelanin) : eumelanin)
      .add(vector3(HAIR_SHADING.pheomelaninSigma).mul(volumetric ? pheomelaninV10.mul(locks.pheomelanin) : pheomelanin))
      .mul(melanin),
  );
  // v13 : mêmes mèches et racines ; variation par mèche réglable comme Random Color ; coloration sans variation.
  // v16 : micro-variation décorrélée d'albedo et de rugosité issue de Attribute.b (0 texture ajoutée).
  const micro = volumetric ? attrs.b.mul(13.37).add(0.31).fract().sub(0.5).mul(2).mul(v16) : float(0);
  const rootDarken = v14.greaterThan(0.5).select(float(HAIR_SHADING_V14.rootDarken), float(root.darken));
  const melaninV13 = seed
    .mul(randomColorV13)
    .add(1)
    .max(0)
    .mul(
      float(1).add(
        float(1)
          .sub(smoothstep(0, root.extent, atlas.a))
          .mul(rootDarken),
      ),
    );
  const pigmentsV13 = (eu: Vec3Node, ph: Vec3Node) =>
    asVec3(
      eu
        .mul(locks.eumelanin)
        .mul(micro.mul(HAIR_SHADING_V16.microVariation.eumelanin).add(1))
        .add(ph.mul(locks.pheomelanin).mul(micro.mul(-HAIR_SHADING_V16.microVariation.pheomelanin).add(1)))
        .mul(melaninV13),
    );
  let sigma = sigmaV12;
  if (volumetric) {
    const lengths = asVec3(
      v13.greaterThan(0.5).select(pigmentsV13(asVec3(eumelaninV13), asVec3(pheomelaninV13)).add(dyeV13), sigmaV12),
    );
    // hair-root-v1 : fondu sur √σa, proportionnel au logarithme de la couleur (Chiang §4.2). À longueur nulle, le terme
    // ajouté vaut exactement zéro : mêmes pixels, sans recompilation.
    const roots = pigmentsV13(asVec3(rootEumelanin), asVec3(rootPheomelanin)),
      weight = hairRootWeight(
        rootPigmentLength as unknown as FloatNode,
        rootPigmentFade as unknown as FloatNode,
        asFloat(seed),
      ),
      blended = mix(sqrt(lengths.max(0)), sqrt(roots.max(0)), weight);
    const active = v13.greaterThan(0.5).and(rootPigmentLength.greaterThan(0)).select(float(1), float(0));
    sigma = asVec3(lengths.add(blended.mul(blended).sub(lengths).mul(active)));
  }
  material.absorptionNode = sigma;
  if (volumetric) material.tipNode = asFloat(atlas.a);
  const roughnessSpread = volumetric
    ? v13.greaterThan(0.5).select(randomRoughnessV13, float(roughnessVariation))
    : float(roughnessVariation);
  const baseWidth = asFloat(
    seed
      .mul(roughnessSpread)
      .add(1)
      .mul(mix(float(roughness), roughnessControl, v3)),
  );
  const baseShift = asFloat(seed.mul(HAIR_SHADING.shiftVariation).add(1).mul(HAIR_SHADING.cuticleShift));
  material.widthNode = volumetric
    ? asFloat(
        baseWidth
          .mul(locks.width)
          .mul(mix(float(1), float(HAIR_SOFT_HIGHLIGHTS.widthScale), v12))
          .mul(micro.mul(HAIR_SHADING_V16.microVariation.roughness).add(1)),
      )
    : baseWidth;
  material.shiftNode = volumetric ? asFloat(baseShift.mul(locks.shift)) : baseShift;
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  const forward = asVec3(exp(sigma.mul(-meanChord)).mul((1 - f0) ** 2));
  material.forwardAlbedoNode = forward;
  // Back-scattering of the volume: two passes through a fibre, plus the grey cuticle reflections.
  material.backwardAlbedoNode = asVec3(
    forward.mul(forward).mul(HAIR_SHADING.volume.gain).add(HAIR_SHADING.volume.grey),
  );
  material.occlusionNode = asFloat(attrs.g.mul(HAIR_SHADING.cardDepth).add(1 - HAIR_SHADING.cardDepth));
  if (ribbons) {
    // hair-depth-v1 : les reflets s'éteignent entre les mèches ; la lumière diffusée y passe de fibre en fibre et se
    // teinte, d'autant mieux que la fibre est claire. 1 tant que la mesure n'est pas arrivée, ou option éteinte.
    // Une seule valeur interpolée, au-delà de 1 pour une mèche isolée : chacune compte avec un million de triangles.
    const bytes = geometryAttribute('hairDepth', 'vec4') as unknown as THREE.Node<'vec4'>,
      light = asFloat(varying(bytes.x.add(bytes.y.mul(HAIR_DEPTH_RIM)))).toVar(),
      above = light.sub(1).max(0);
    material.occlusionNode = asFloat(light);
    material.scatterOcclusionNode = asVec3(vec3(light.min(1)).pow(forward.oneMinus()).add(above));
  }
  if (ribbons)
    // Un ruban plus fin qu'un pixel n'en contient pas le centre : sans « centroid », la valeur y serait extrapolée, parfois
    // négative, et l'exponentielle de l'ombre deviendrait un point blanc.
    material.opacityTowardLightNode = asFloat(
      varying(strandSelfOpacity(deepCoordinates(asVec3(positionWorld)))).setInterpolation(
        THREE.InterpolationSamplingType.PERSPECTIVE,
        THREE.InterpolationSamplingMode.CENTROID,
      ),
    );
  const self = deepShadow(
    deepCoordinates(asVec3(positionWorld)),
    HAIR_SHADING.deepShadow.hairTaps,
    HAIR_SHADING.deepShadow.hairRadius,
    HAIR_SHADING.deepShadow.selfOffset,
  );
  if (volumetric && !ribbons) {
    const { taps, radiusTexels, offset } = HAIR_SHADING_V14.selfShadow;
    const filtered = deepShadow(deepCoordinates(asVec3(positionWorld)), taps, radiusTexels, offset, false);
    material.opacityTowardLightNode = asFloat(v14.greaterThan(0.5).select(filtered.opacity, self.opacity));
  } else if (!ribbons) material.opacityTowardLightNode = asFloat(self.opacity);

  // Silhouette: coverage sharpened to about one pixel when magnified, kept as partial coverage when minified,
  // then dithered per pixel and per strand so that stacked cards do not pick the same MSAA samples.
  const { edge, dither, discard } = HAIR_SHADING.coverage;
  const coverage = attrs.r,
    footprint = max(fwidth(coverage), 1e-3);
  const sharp = coverage.sub(edge).div(footprint).add(0.5).clamp();
  const noise = interleavedGradientNoise(screenCoordinate.xy.add(attrs.b.mul(97)))
    .sub(0.5)
    .mul(dither);
  // hair-shading-v2: sharpen at the strand edge only while a texel spans more than a pixel; fractional coverage beyond.
  const next = HAIR_SHADING_V2.coverage,
    image = attribute.image as { width?: number; height?: number } | null;
  const texels = uv().mul(vec2(image?.width ?? 4096, image?.height ?? 4096));
  const perPixel = max(texels.dFdx().length(), texels.dFdy().length());
  const crisp = coverage.sub(next.edge).div(footprint).add(0.5).clamp();
  const minified = smoothstep(next.sharpen[0], next.sharpen[1], perPixel);
  const baseFraction = mix(crisp, coverage, max(minified, v5.mul(HAIR_ANTIALIAS_V5.minCoverageFilter)));
  // Utiliser la face réelle, avant la normale du lobe spéculaire. Les fibres géométriques
  // et les matériaux réutilisés pour les sourcils conservent leur couverture exacte.
  const supported =
    !geometric && filterAtlas
      ? Fn(() => {
          const result = vec2(baseFraction, coverage).toVar();
          If(v8.greaterThan(0.5), () => {
            const weight = smoothstep(...HAIR_GRAZING.incidence, abs(normalFlat.dot(positionViewDirection)))
              .oneMinus()
              .toVar();
            If(weight.greaterThan(0), () => {
              const local = texture(attribute, uv()).level(float(HAIR_GRAZING.mip)).r.toVar();
              result.x.assign(
                result.x
                  .oneMinus()
                  .mul(local.oneMinus().pow(weight.mul(grazingDepth)))
                  .oneMinus(),
              );
              result.y.assign(max(coverage, local.mul(weight)));
            });
          });
          return result;
        })()
      : vec2(baseFraction, coverage);
  const rawFraction = v3.greaterThan(0.5).select(hairDensityCoverage(asFloat(supported.x)), supported.x);
  const silkyCard = !geometric && filterAtlas && volumetric;
  const rootFade = silkyCard
    ? mix(
        float(1),
        mix(float(HAIR_SHADING_V16.rootFade.min), float(1), smoothstep(0, HAIR_SHADING_V16.rootFade.extent, atlas.a)),
        v16,
      )
    : float(1);
  const tipAA = silkyCard
    ? footprint
        .mul(HAIR_SHADING_V16.tipAntialias.scale)
        .mul(smoothstep(HAIR_SHADING_V16.tipAntialias.start, 1, atlas.a))
        .clamp(0, HAIR_SHADING_V16.tipAntialias.maxExtra)
        .mul(v16)
    : float(0);
  const fraction = asFloat(
    rawFraction
      .mul(rootFade)
      .mul(float(1).sub(tipAA.mul(HAIR_SHADING_V16.tipAntialias.soften)))
      .clamp(),
  );
  const threshold = interleavedGradientNoise(screenCoordinate.xy.add(attrs.b.mul(131).add(17)));
  const layered = fraction.sub(threshold).div(minified.mul(next.ramp).max(1e-3)).add(0.5).clamp();
  const ramp = float(HAIR_ANTIALIAS.coverageRamp).add(tipAA),
    halfRamp = ramp.mul(0.5),
    rampEdge = float(0.5).div(ramp);
  const centre = fraction.lessThan(rampEdge).select(
    sqrt(fraction.mul(ramp).mul(2)).sub(halfRamp),
    fraction.greaterThan(float(1).sub(rampEdge)).select(
      float(1)
        .add(halfRamp)
        .sub(sqrt(fraction.oneMinus().mul(ramp).mul(2))),
      float(0.5).add(fraction.sub(0.5).mul(ramp)),
    ),
  );
  const stable = geometric
    ? float(1)
    : centre.sub(geometryAttribute('hairCoverageSeed', 'float')).div(ramp).add(0.5).clamp();
  material.opacityNode = asFloat(
    Fn(() => {
      Discard(supported.y.lessThan(v3.greaterThan(0.5).select(float(HAIR_SHADING_V3.discard), float(discard))));
      return v4
        .greaterThan(0.5)
        .select(
          stable,
          v2.greaterThan(0.5).select(layered, sharp.add(noise.mul(abs(sharp.sub(0.5)).mul(-2).add(1))).clamp()),
        );
    })(),
  );
  if (geometric)
    material.opacityNode = volumetric
      ? asFloat(
          Fn(() => {
            Discard(flyawayVisible().lessThan(0.5));
            return float(1);
          })(),
        )
      : float(1);
  material.colorNode = material.backwardAlbedoNode;
  // Le flou IBL suit aussi le réglage de fibre, au lieu de rester figé à 0,5.
  material.roughnessNode = asFloat(mix(float(0.5), material.widthNode, v3));
  // Environment lookups follow the fibre's specular cone: the mirror direction keeps −sin θ of the view along the
  // fibre and faces the card normal across it; the normal used by three is the bisector, so that reflect(V) lands there.
  const fibre = material.fibreNode,
    V = positionViewDirection,
    sinV = fibre.dot(V);
  const across = normalView.sub(fibre.mul(fibre.dot(normalView))).normalize();
  const mirror = across.mul(sqrt(float(1).sub(sinV.mul(sinV)).max(0))).sub(fibre.mul(sinV));
  material.normalNode = asVec3(V.add(mirror).normalize());
  material.needsUpdate = true;
  return material;
}
