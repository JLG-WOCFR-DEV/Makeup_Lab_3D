import * as THREE from 'three/webgpu';
import { HAIR_APPEARANCE, hairAppearance } from './hair-appearance';
import { HAIR_TEMPORAL } from './hair-temporal';
import { HairShadowCache } from './hair-shadow-cache';
import { HAIR_ANTIALIAS, HAIR_ANTIALIAS_V5 } from './hair-antialias';
import { HAIR_GRAZING, HAIR_GRAZING_V9 } from './hair-grazing';
import { directMultipleScattering, environmentScattering } from './hair-dual-scattering';
import { bindHairVolume, type HairVolumeTextures } from './hair-volume';
import { hairLockFactors, noHairLocks } from './hair-locks';
import { hairFlowView } from './hair-volume';
import { HAIR_FLOW } from './hair-flow-map';
import { hairColorAbsorption, hairColorSettings, type HairColorSettings } from './hair-color';
import { Discard, Fn, If, PCFShadowFilter, abs, attribute as geometryAttribute, cos, exp, float, int, fwidth, interleavedGradientNoise, max, mix, modelViewMatrix, normalLocal, normalFlat, sign,
  normalView, positionViewDirection, positionWorld, screenCoordinate, smoothstep, sqrt, tangentGeometry, texture, uniform, uv, vec2, vec3, vec4,
  vogelDiskSample } from 'three/tsl';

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
  cuticleShift: .035, shiftVariation: .5,
  /** Longitudinal roughness; lobe widths are r², r²/2, 2r² (sin θ units), ±variation per fibre. */
  roughness: .3, roughnessVariation: .15,
  /** σa per unit fibre radius and per unit concentration, linear RGB. */
  eumelaninSigma: [.419, .697, 1.37], pheomelaninSigma: [.187, .4, 1.05],
  /** Melanin factor: per-fibre spread, and darker roots over the first fraction of the card. */
  fibreVariation: .35, root: { extent: .3, darken: .25 },
  /** Mean internal chord of a unit-radius fibre (π/2) for the forward albedo. */
  meanChord: Math.PI / 2,
  /**
   * Albedo of the hair volume (diffuse-like multiple scattering): gain × (one pass)² + grey cuticle part.
   * Fitted so that the default brown matches the hue and level of the historical colour (r:g:b ≈ 1 : 0.44 : 0.28).
   */
  volume: { gain: .3, grey: .015 },
  /** Weights of the multiple-scattering terms: forward spread (global) and local back-scattering. */
  scattering: { global: 1, local: 1, wrap: 1 },
  /** Image-based light: specular weight of the reflected environment and diffuse multiple scattering. */
  ambient: { specular: .22, diffuse: 1 },
  /** Depth occlusion from Attribute G, as in the historical material. */
  cardDepth: .22,
  /** Silhouette: coverage edge and dither strength for alpha-to-coverage. */
  coverage: { edge: .12, dither: .22, discard: .03 },
  /** Deep opacity map (studio units, about 1.1 cm): cumulative layer bounds, extinction per coverage. */
  deepShadow: { size: 1024, layers: [.2, .6, 1.5, 3.5], extinction: .8, frontCoverage: .35, selfOffset: .18,
    /** Receivers average a rotated Vogel disk; the cards, drawn many layers deep, read one bilinear tap. */
    receiverTaps: 4, receiverRadius: 2.5, hairTaps: 1, hairRadius: 0 },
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
  coverage: { edge: .5, sharpen: [.6, 1.4], ramp: .35 },
} as const;

/** v3 ajoute densité optique cohérente (silhouette, racines, ombres) et largeur de reflet réglable. */
export const HAIR_SHADING_V3 = { model: 'hair-shading-v3', appearance: HAIR_APPEARANCE.model, discard: 1 / 255 } as const;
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
  selfShadow: { taps: 4, radiusTexels: 1.5, offset: .45 },
  flyaways: { liftSeed: .55, keepEvery: 3 },
  rootDarken: .12,
} as const;
/** Même règle que le shader, sur la graine quantifiée (uv.y en Uint16 normalisé) : vrai si la fibre est retirée en v14. */
export function thinnedFlyaway(seed: number) {
  const { liftSeed, keepEvery } = HAIR_SHADING_V14.flyaways, k = Math.round(seed * 65535);
  return k >= Math.round(liftSeed * 65535) && k % keepEvery !== 0;
}
/** v15 = v14 + cheveux courts de la lisière (hair-baby-hairs-v1), géométrie séparée ; mêmes nœuds de shader que v14. */
export const HAIR_SHADING_V15 = { model: 'hair-shading-v15', babyHairs: 'hair-baby-hairs-v1' } as const;
/**
 * hair-tint-gradient-v1 : dégradé des teintes qui en déclarent un, des racines vers les pointes le long de la mèche
 * (canal A de l'atlas Tangent), variation par carte et absorption complémentaire. Concentrations en unités pbrt,
 * comme HAIR_TINTS_V10. Créé le 8 novembre sur la branche claude/integration-portrait, où il formait un premier
 * « hair-shading-v13 » jamais publié sur la ligne principale ; constantes reprises à l'identique le 11 novembre.
 */
export const HAIR_TINT_GRADIENTS = {
  model: 'hair-tint-gradient-v1',
  tints: {
    'ombre-blond': { tip: { eumelanin: .03, pheomelanin: .17 }, streak: .08, extra: [0, 0, 0] },
    copper: { tip: { eumelanin: .007, pheomelanin: .8 }, streak: .06, extra: [0, .22, .42] },
  },
} as const;
export interface HairTintGradient { tip: { eumelanin: number; pheomelanin: number }; streak: number; extra: readonly number[] }
/**
 * v16 = v15 + hair-tint-gradient-v1 pour Blond ombré et Roux cuivré (fusion R0 du 11 novembre). La racine suit la couleur
 * hair-color-v1 (curseurs compris), la pointe la concentration du dégradé. Choisi par sélection : toute autre teinte
 * garde exactement l'absorption de v15.
 */
export const HAIR_SHADING_V16 = { model: 'hair-shading-v16', gradient: HAIR_TINT_GRADIENTS.model } as const;
export const HAIR_SHADING_MODELS = ['hair-shading-v16', 'hair-shading-v15', 'hair-shading-v14', 'hair-shading-v13', 'hair-shading-v12', 'hair-shading-v11', 'hair-shading-v10', 'hair-shading-v9', 'hair-shading-v8', 'hair-shading-v7', 'hair-shading-v6', 'hair-shading-v5', 'hair-shading-v4', 'hair-shading-v3', 'hair-shading-v2', 'hair-shading-v1', 'epic-hair-cards-v1'] as const;
export type HairShadingModel = typeof HAIR_SHADING_MODELS[number];
export function isHairShadingModel(value: unknown): value is HairShadingModel {
  return HAIR_SHADING_MODELS.includes(value as HairShadingModel);
}
/** Models drawn with the fibre material and the deep opacity map. */
export function isFibreModel(model: HairShadingModel) { return model !== 'epic-hair-cards-v1'; }
export function hasHairAppearance(model: HairShadingModel) { return model === 'hair-shading-v3' || hasStableHairCoverage(model); }
export function hasStableHairCoverage(model: HairShadingModel) { return model === 'hair-shading-v4' || hasCloseupHair(model); }
export function hasVolumetricHair(model: HairShadingModel) { return model === 'hair-shading-v10' || model === 'hair-shading-v11' || model === 'hair-shading-v12' || model === 'hair-shading-v13' || model === 'hair-shading-v14' || model === 'hair-shading-v15' || model === 'hair-shading-v16'; }
/** Modèles qui montrent les cheveux courts de la lisière. */
export function hasBabyHairs(model: HairShadingModel) { return model === 'hair-shading-v15' || model === 'hair-shading-v16'; }
/** Modèles qui lisent hair-color-v1 (curseurs de couleur façon Blender). */
export function hasBlenderHairColor(model: HairShadingModel) { return model === 'hair-shading-v13' || model === 'hair-shading-v14' || model === 'hair-shading-v15' || model === 'hair-shading-v16'; }
/** Modèles qui retirent une partie des frisottis (rendu, ombre, picking). */
export function hasThinnedFlyaways(model: HairShadingModel) { return model === 'hair-shading-v14' || model === 'hair-shading-v15' || model === 'hair-shading-v16'; }
/** Modèles qui rendent le dégradé des teintes de HAIR_TINT_GRADIENTS (les autres rendent la teinte des racines). */
export function hasTintGradient(model: HairShadingModel) { return model === 'hair-shading-v16'; }
export function hasGrazingHair(model: HairShadingModel) { return model === 'hair-shading-v8' || model === 'hair-shading-v9' || hasVolumetricHair(model); }
export function hasCameraHair(model: HairShadingModel) { return model === 'hair-shading-v7' || hasGrazingHair(model); }
export function hasTemporalHair(model: HairShadingModel) { return model === 'hair-shading-v6' || hasCameraHair(model); }
export function hasCloseupHair(model: HairShadingModel) { return model === 'hair-shading-v5' || hasTemporalHair(model); }
/** Concentrations in pbrt units (brown ≈ 1.3 eumelanin). The default matches the historical brown. */
export const HAIR_TINTS = [
  { id: 'brown', label: 'Brun', eumelanin: 1, pheomelanin: .75 },
  { id: 'black', label: 'Noir', eumelanin: 4, pheomelanin: .3 },
  { id: 'chestnut', label: 'Châtain clair', eumelanin: .5, pheomelanin: .5 },
  { id: 'auburn', label: 'Auburn', eumelanin: .3, pheomelanin: 1.4 },
  { id: 'blond', label: 'Blond', eumelanin: .12, pheomelanin: .25 },
  { id: 'beige-blond', label: 'Blond beige', eumelanin: .22, pheomelanin: .18 },
  // Ajoutées le 8 novembre (branche portrait) ; leur dégradé n'existe qu'en hair-shading-v16, les autres modèles en rendent la teinte des racines.
  { id: 'ombre-blond', label: 'Blond ombré', eumelanin: .30, pheomelanin: .05 },
  { id: 'copper', label: 'Roux cuivré', eumelanin: .10, pheomelanin: 1.9 },
] as const;
/** Les six teintes historiques, avant l'ajout des teintes à dégradé (sourcils, comparaisons). */
export const HAIR_TINTS_V1 = HAIR_TINTS.slice(0, 6) as unknown as readonly (typeof HAIR_TINTS)[0 | 1 | 2 | 3 | 4 | 5][];
export type HairTint = typeof HAIR_TINTS[number]['id'];
/** Concentrations de hair-shading-v10 : la diffusion n'est plus calée sur le brun historique. Mêmes identifiants, aucune préférence modifiée. */
export const HAIR_TINTS_V10: Record<HairTint, { eumelanin: number; pheomelanin: number }> = {
  brown: { eumelanin: .55, pheomelanin: .38 }, black: { eumelanin: 5, pheomelanin: .2 }, chestnut: { eumelanin: .24, pheomelanin: .24 },
  auburn: { eumelanin: .08, pheomelanin: 1 }, blond: { eumelanin: .05, pheomelanin: .08 }, 'beige-blond': { eumelanin: .07, pheomelanin: .03 },
  'ombre-blond': { eumelanin: .15, pheomelanin: .16 }, copper: { eumelanin: .012, pheomelanin: .95 },
};
export function isHairTint(value: unknown): value is HairTint { return HAIR_TINTS.some(tint => tint.id === value); }
export function hairTint(id: HairTint) { return HAIR_TINTS.find(tint => tint.id === id)!; }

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
const eumelanin = uniform(HAIR_TINTS[0].eumelanin), pheomelanin = uniform(HAIR_TINTS[0].pheomelanin);
const eumelaninV10 = uniform(HAIR_TINTS[0].eumelanin), pheomelaninV10 = uniform(HAIR_TINTS[0].pheomelanin);
const tipEumelanin = uniform(0), tipPheomelanin = uniform(0), streakAmount = uniform(0), tintExtra = uniform(new THREE.Vector3()), gradientOn = uniform(0);
let gradientTint = false, gradientModel = false;
export function setHairTint(id: HairTint) {
  const tint = hairTint(id), v10 = HAIR_TINTS_V10[id];
  eumelanin.value = tint.eumelanin; pheomelanin.value = tint.pheomelanin; eumelaninV10.value = v10.eumelanin; pheomelaninV10.value = v10.pheomelanin;
  const gradient = (HAIR_TINT_GRADIENTS.tints as Partial<Record<HairTint, HairTintGradient>>)[id];
  tipEumelanin.value = gradient?.tip.eumelanin ?? 0; tipPheomelanin.value = gradient?.tip.pheomelanin ?? 0; streakAmount.value = gradient?.streak ?? 0;
  tintExtra.value.set(...(gradient?.extra ?? [0, 0, 0]) as [number, number, number]);
  gradientTint = !!gradient; gradientOn.value = gradientTint && gradientModel ? 1 : 0;
}
/** hair-color-v1 : absorption par pigment, coloration et variations par mèche, lues seulement par v13. */
const initialColor = hairColorAbsorption(hairColorSettings());
const eumelaninV13 = uniform(new THREE.Vector3(...initialColor.eumelanin)), pheomelaninV13 = uniform(new THREE.Vector3(...initialColor.pheomelanin));
const dyeV13 = uniform(new THREE.Vector3(...initialColor.dye));
const randomColorV13 = uniform(hairColorSettings().randomColor), randomRoughnessV13 = uniform(hairColorSettings().randomRoughness);
export function setHairColor(value?: Partial<HairColorSettings> | null, tint?: HairTint) {
  const settings = hairColorSettings(value, tint), sigma = hairColorAbsorption(settings);
  eumelaninV13.value.set(...sigma.eumelanin); pheomelaninV13.value.set(...sigma.pheomelanin); dyeV13.value.set(...sigma.dye);
  randomColorV13.value = settings.randomColor; randomRoughnessV13.value = settings.randomRoughness;
  return settings;
}
/** 1 for hair-shading-v2; shared by every fibre material, switched without recompiling (v1 keeps its exact nodes). */
const v2 = uniform(1), v3 = uniform(1), v4 = uniform(1), v5 = uniform(1), v8 = uniform(1), v11 = uniform(1), v12 = uniform(0), v13 = uniform(0), v14 = uniform(0), grazingDepth = uniform(HAIR_GRAZING_V9.depth as number);
let temporalHair = true;
const density = uniform(HAIR_APPEARANCE.density.default), roughnessControl = uniform(HAIR_APPEARANCE.roughness.default);
export function setHairShadingModel(model: HairShadingModel) {
  v2.value = model === 'hair-shading-v2' || hasHairAppearance(model) ? 1 : 0;
  v3.value = hasHairAppearance(model) ? 1 : 0;
  v4.value = hasStableHairCoverage(model) ? 1 : 0;
  v5.value = hasCloseupHair(model) ? 1 : 0; temporalHair = hasTemporalHair(model);
  v8.value = hasGrazingHair(model) ? 1 : 0;
  // v15 ne change aucun nœud : il montre en plus la géométrie des cheveux de lisière (AvatarHair). v16 = v15 + dégradé.
  const from = (version: number) => hasVolumetricHair(model) && Number(model.slice('hair-shading-v'.length)) >= version ? 1 : 0;
  v11.value = from(11); v12.value = from(12); v13.value = from(13); v14.value = from(14);
  gradientModel = hasTintGradient(model); gradientOn.value = gradientTint && gradientModel ? 1 : 0;
  grazingDepth.value = model === 'hair-shading-v8' ? HAIR_GRAZING.depth : HAIR_GRAZING_V9.depth;
}
export function setHairAppearance(d?: number, r?: number) {
  const settings = hairAppearance(d, r);
  density.value = settings.density; roughnessControl.value = settings.roughness;
  return settings;
}
/** Même multiplicateur de profondeur optique dans la peau et les cartes. v1/v2 restent à un. */
export const hairDensityNode = () => mix(float(1), density, v3);
export const hairDensityCoverage = (coverage: FloatNode) => v3.greaterThan(.5).select(coverage.oneMinus().clamp().pow(density).oneMinus(), coverage);
/** σa of the current tint, without per-fibre variation. */
const tintAbsorption = () => asVec3(vector3(HAIR_SHADING.eumelaninSigma).mul(eumelanin).add(vector3(HAIR_SHADING.pheomelaninSigma).mul(pheomelanin)));
/** Light through one fibre of the current tint, along the mean chord: the colour of hair seen against light. */
export function hairFibreFilter(darken = 1): Vec3Node {
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  return asVec3(exp(tintAbsorption().mul(-HAIR_SHADING.meanChord * darken)).mul((1 - f0) ** 2));
}

/** 0 pour une fibre géométrique retirée en v14 (même règle entière que `thinnedFlyaway`), 1 sinon. */
const flyawayVisible = () => {
  const { liftSeed, keepEvery } = HAIR_SHADING_V14.flyaways, k = uv().y.mul(65535).round();
  const kept = k.lessThan(Math.round(liftSeed * 65535)).or(k.sub(k.div(keepEvery).floor().mul(keepEvery)).lessThan(.5));
  return asFloat(v14.greaterThan(.5).and(kept.not()).select(float(0), float(1)));
};

// ── Deep opacity map ────────────────────────────────────────────────────────────────────────────────
// Rendered from the key light's shadow camera, so the receivers' shadow coordinates address it directly.
// Front: 1/(1+s) of the nearest fibre with enough coverage, s = distance from the light in studio units.
// Layers: cumulative fibre coverage closer than each bound behind that front (additive, RGBA half float).
// Shared by every hair material and the key light's filter, like the tint: one studio renders at a time.
const placeholder = new THREE.DataTexture(new Uint8Array(4), 1, 1); placeholder.needsUpdate = true;
const deep = {
  front: texture(placeholder), layers: texture(placeholder), coverage: texture(placeholder),
  matrix: uniform(new THREE.Matrix4()), zPerUnit: uniform(1), zAtLight: uniform(0), texel: uniform(1 / HAIR_SHADING.deepShadow.size),
  /** 1 while the deep opacity map is rendered and hair-shading-v1 is selected. */
  enabled: uniform(0), strandWeight: uniform(1), cardWeight: uniform(1),
};
const deepCoordinates = (position: Vec3Node) => {
  const projected = deep.matrix.mul(vec4(position, 1));
  return vec3(projected.x, projected.y.oneMinus(), projected.z.sub(deep.zAtLight).div(deep.zPerUnit));
};
/** Cumulative coverage at depth `d` behind the front, linear between the layer bounds. */
const layerOpacity = (layers: THREE.Node<'vec4'>, d: FloatNode) => {
  const [b0, b1, b2, b3] = HAIR_SHADING.deepShadow.layers;
  return asFloat(layers.x.mul(d.div(b0).clamp())
    .add(layers.y.sub(layers.x).mul(d.sub(b0).div(b1 - b0).clamp()))
    .add(layers.z.sub(layers.y).mul(d.sub(b1).div(b2 - b1).clamp()))
    .add(layers.w.sub(layers.z).mul(d.sub(b2).div(b3 - b2).clamp())));
};
/**
 * Fibre transmittance toward the light and coverage crossed, averaged over a small rotated Vogel disk
 * (per-pixel interleaved gradient noise, deterministic: a paused frame stays pixel-identical).
 */
const deepShadow = (coord: Vec3Node, taps: number, radiusTexels: number, offset: number, rotate = true) => {
  const { extinction } = HAIR_SHADING.deepShadow;
  // v14 : disque fixe pour l'auto-ombrage des cheveux, sans bruit par pixel qui redonnerait du grain.
  const phi = rotate ? interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2) : float(.7);
  let transmittance: FloatNode = float(0), opacity: FloatNode = float(0);
  for (let i = 0; i < taps; i++) {
    const at = taps === 1 ? coord.xy : coord.xy.add(vogelDiskSample(int(i), int(taps), phi).mul(deep.texel.mul(radiusTexels)));
    const encoded = deep.front.sample(at).r;
    const front = encoded.greaterThan(1e-6).select(float(1).div(encoded.max(1e-6)).sub(1), float(1e5));
    // Multiplier après l'accumulation half float : garde la précision historique de la
    // carte et ne quantifie qu'une seule fois le facteur de densité, à la lecture.
    const o = layerOpacity(deep.layers.sample(at), coord.z.sub(front).sub(offset).max(0)).mul(hairDensityNode());
    transmittance = asFloat(transmittance.add(exp(o.mul(-extinction)))); opacity = asFloat(opacity.add(o));
  }
  return { transmittance: transmittance.div(taps), opacity: opacity.div(taps) };
};

/**
 * Shadow filter of the key light: the usual PCF on the shadow map (head and body), times the soft transmittance
 * of the hair in front of the receiver. Hair materials get the PCF only and apply their own fibre terms.
 */
const keyShadowFilter = Fn(({ depthTexture, shadowCoord, shadow, depthLayer }: { depthTexture: THREE.DepthTexture; shadowCoord: Vec3Node; shadow: THREE.LightShadow; depthLayer: FloatNode },
  builder: THREE.NodeBuilder) => {
  // The runtime filter takes one object (three 0.186), unlike its published typings.
  const body = asFloat((PCFShadowFilter as unknown as (inputs: object) => THREE.Node)({ depthTexture, shadowCoord, shadow, depthLayer }));
  if (builder.material instanceof HairNodeMaterial) return body;
  const z = shadowCoord.z.sub(deep.zAtLight).div(deep.zPerUnit);
  const hair = deepShadow(vec3(shadowCoord.xy, z), HAIR_SHADING.deepShadow.receiverTaps, HAIR_SHADING.deepShadow.receiverRadius, 0).transmittance;
  return body.mul(mix(float(1), hair, deep.enabled));
});

/** Custom shadow filter of three's node renderer (absent from the published typings). */
type ShadowWithFilter = { filterNode: unknown };
export const HAIR_LAYER = 5;
/**
 * Renders the deep opacity map of the visible hair before each frame, from the key light's shadow camera.
 * Three's shadow map then holds the head only (hair-shading-v1 cards do not cast into it).
 */
export class HairDeepShadow {
  private front: THREE.RenderTarget;
  private layers: THREE.RenderTarget;
  // Nearest fibre by MAX blending of 1/(1+s), not by depth test: with alpha-tested cards, the depth test gave
  // a few different texels from one frame to the next on Apple GPUs; MAX is exact and order-independent.
  private frontMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.MaxEquation,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, blendEquationAlpha: THREE.MaxEquation });
  private layerMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, blendEquationAlpha: THREE.AddEquation });
  private clear = new THREE.Color();
  private lightPosition = new THREE.Vector3();
  private lightDirection = new THREE.Vector3();
  /** Last render time on the CPU side (submission), not a GPU duration. */
  lastSubmitMs = 0;
  private cache = new HairShadowCache();
  renderedPasses = 0;
  private skipFrame = false;
  cacheHits = 0;
  /** Qualification : même rendu en recalculant les passes à chaque image. */
  forceUpdate = false;
  /** Qualification de l'échantillonnage des fibres v2 dans les deux passes d'ombre. */
  fullFibres = false;
  invalidate() { this.cache.invalidate(); }
  /** Proof harnesses only: render as if the map were empty, to measure what it changes. */
  bypass = false;

  constructor(private renderer: THREE.WebGPURenderer, private light: THREE.DirectionalLight) {
    const { size, frontCoverage, layers } = HAIR_SHADING.deepShadow;
    const options = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false };
    this.front = new THREE.RenderTarget(size, size, { ...options, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false });
    this.layers = new THREE.RenderTarget(size, size, { ...options, depthBuffer: false });
    for (const target of [this.front, this.layers]) target.texture.colorSpace = THREE.NoColorSpace;
    deep.front.value = this.front.texture; deep.layers.value = this.layers.texture;
    (light.shadow as unknown as ShadowWithFilter).filterNode = keyShadowFilter;

    // Les tubes ont une vraie section : pas de lecture de l'atlas des cartes sur leurs UV racine/pointe.
    // v14 : les frisottis retirés du rendu ne projettent pas non plus d'ombre ; guided-cards-v1 pondère les exemplaires de cartes.
    const coverage = geometryAttribute('hairStrand', 'float').greaterThan(.5).select(deep.strandWeight.mul(flyawayVisible()), deep.coverage.r.mul(deep.cardWeight)), s = deepCoordinates(asVec3(positionWorld)).z;
    this.frontMaterial.colorNode = Fn(() => { Discard(coverage.lessThan(frontCoverage)); return vec4(float(1).div(s.add(1)), 0, 0, 1); })();
    // Fragment order is fixed by the draw order, so the additive sum is reproducible frame to frame.
    const at = deepCoordinates(asVec3(positionWorld));
    const encoded = deep.front.sample(at.xy).r;
    const d = at.z.sub(encoded.greaterThan(1e-6).select(float(1).div(encoded.max(1e-6)).sub(1), at.z)).max(0);
    const below = (bound: number) => float(1).sub(smoothstep(bound * .85, bound * 1.15, d));
    this.layerMaterial.colorNode = vec4(below(layers[0]), below(layers[1]), below(layers[2]), 1).mul(coverage);
  }

  /** Hair to project, or null for none (the map then stays clear and transmits everything). */
  render(scene: THREE.Scene, hair: { coverage: THREE.Texture; root?: THREE.Object3D; volume?: HairVolumeTextures | null; shadowRevision?: number; shadowStride?: number; beginShadow?(full: boolean): { weight: number; cardWeight?: number; restore(): void } } | null, enabled: boolean) {
    deep.enabled.value = hair && enabled && !this.bypass ? 1 : 0;
    bindHairVolume(hair?.root ? { volume: hair.volume ?? null, root: hair.root } : null);
    this.lastSubmitMs = 0;
    if (!hair || !enabled || this.bypass) { this.cache.invalidate(); return; }
    const size = temporalHair ? HAIR_TEMPORAL.shadowSize : HAIR_SHADING.deepShadow.size;
    if (this.front.width !== size) { this.front.setSize(size, size); this.layers.setSize(size, size); this.cache.invalidate(); }
    deep.texel.value = 1 / size;
    // Deux faces dans un seul dessin : ni la profondeur MAX ni la couverture additive ne dépendent de leur orientation.
    this.frontMaterial.forceSinglePass = temporalHair; this.layerMaterial.forceSinglePass = temporalHair;
    const started = performance.now(), renderer = this.renderer, light = this.light, camera = light.shadow.camera;
    light.updateMatrixWorld(); light.target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    hair.root?.updateWorldMatrix(true, false);
    const state = [hair.shadowRevision ?? -1, hair.coverage.version, Number(this.fullFibres), ...light.shadow.matrix.elements, ...(hair.root?.matrixWorld.elements ?? [])];
    if (!this.forceUpdate && hair.shadowRevision !== undefined && this.cache.matches(hair, state)) { this.cacheHits++; return; }
    // Coupe à exemplaires de cartes (guided-cards-v1) : en mouvement, l'ombre n'est recalculée qu'une image sur deux.
    if ((hair.shadowStride ?? 1) > 1 && this.renderedPasses > 0 && !this.forceUpdate && (this.skipFrame = !this.skipFrame)) return;
    deep.matrix.value.copy(light.shadow.matrix);
    const e = light.shadow.matrix.elements;
    this.lightPosition.setFromMatrixPosition(light.matrixWorld);
    this.lightDirection.setFromMatrixPosition(light.target.matrixWorld).sub(this.lightPosition).normalize();
    const { x: dx, y: dy, z: dz } = this.lightDirection, { x: px, y: py, z: pz } = this.lightPosition;
    deep.zPerUnit.value = e[2]! * dx + e[6]! * dy + e[10]! * dz;
    deep.zAtLight.value = e[2]! * px + e[6]! * py + e[10]! * pz + e[14]!;
    deep.coverage.value = hair.coverage;

    // The pipeline may leave its normal MRT on the renderer: these single-target passes must not inherit it.
    const target = renderer.getRenderTarget(), mrt = renderer.getMRT(), alpha = renderer.getClearAlpha(), override = scene.overrideMaterial;
    const background = scene.backgroundNode, layers = camera.layers.mask;
    renderer.getClearColor(this.clear);
    const sample = hair.beginShadow?.(this.fullFibres); deep.strandWeight.value = sample?.weight ?? 1; deep.cardWeight.value = sample?.cardWeight ?? 1;
    try {
      scene.backgroundNode = null; camera.layers.set(HAIR_LAYER); renderer.setClearColor(0x000000, 0); renderer.setMRT(null);
      scene.overrideMaterial = this.frontMaterial; renderer.setRenderTarget(this.front); renderer.render(scene, camera);
      scene.overrideMaterial = this.layerMaterial; renderer.setRenderTarget(this.layers); renderer.render(scene, camera);
      this.renderedPasses += 2; this.cache.remember(hair, state);
    } finally {
      sample?.restore(); deep.strandWeight.value = 1; deep.cardWeight.value = 1;
      scene.overrideMaterial = override; scene.backgroundNode = background; camera.layers.mask = layers;
      renderer.setRenderTarget(target); renderer.setMRT(mrt); renderer.setClearColor(this.clear, alpha);
    }
    this.lastSubmitMs = performance.now() - started;
  }

  dispose() {
    bindHairVolume(null);
    deep.enabled.value = 0; deep.front.value = placeholder; deep.layers.value = placeholder; deep.coverage.value = placeholder;
    const shadow = this.light.shadow as unknown as ShadowWithFilter;
    if (shadow.filterNode === keyShadowFilter) shadow.filterNode = null;
    this.front.dispose(); this.layers.dispose(); this.frontMaterial.dispose(); this.layerMaterial.dispose();
    this.cache.invalidate();
  }
}

// ── Fibre BSDF ──────────────────────────────────────────────────────────────────────────────────────

const gaussian = (width: FloatNode, x: FloatNode) => exp(x.mul(x).div(width.mul(width).mul(-2))).div(width.mul(Math.sqrt(2 * Math.PI)));
const fresnel = (cosTheta: FloatNode) => {
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  return float(1).sub(cosTheta.clamp()).pow(5).mul(1 - f0).add(f0);
};

class HairLightingModel extends THREE.LightingModel {
  direct(input: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder) {
    const material = builder.material as HairNodeMaterial;
    const fibre = material.fibreNode, sigma = material.absorptionNode, width = material.widthNode;
    const L = asVec3(input.lightDirection), V = positionViewDirection, lightColor = asVec3(input.lightColor);
    const { reflectedLight } = input;
    const sinL = fibre.dot(L).clamp(-1, 1), sinV = fibre.dot(V).clamp(-1, 1);
    const cosD = cos(sinV.asin().sub(sinL.asin()).abs().mul(.5)).max(.05);
    const lp = L.sub(fibre.mul(sinL)), vp = V.sub(fibre.mul(sinV));
    const cosPhi = lp.dot(vp).div(sqrt(lp.dot(lp).mul(vp.dot(vp))).max(1e-4)).clamp(-1, 1);
    const cosHalfPhi = sqrt(cosPhi.mul(.5).add(.5).clamp());
    const theta = sinL.add(sinV), shift = material.shiftNode;
    const variance = width.mul(width);
    // Intégration d'une empreinte de pixel : élargit seulement les lobes trop fins pour l'écran.
    const pixelVariance = theta.dFdx().pow(2).add(theta.dFdy().pow(2)).mul(HAIR_ANTIALIAS.specularVariance).min(HAIR_ANTIALIAS.maxSpecularVariance);
    const filtered = (sigma: FloatNode) => material.filterReflections
      ? v4.greaterThan(.5).select(sqrt(sigma.mul(sigma).add(pixelVariance)), sigma) : sigma;

    // R: reflection at the cuticle, widened with the azimuth.
    const mR = gaussian(filtered(asFloat(variance.mul(Math.SQRT2).mul(cosHalfPhi).max(.002))), theta.add(shift.mul(2)));
    const r = mR.mul(cosHalfPhi.mul(.25)).mul(fresnel(sqrt(L.dot(V).mul(.5).add(.5).clamp())));
    // TT: transmission through the fibre, strongest when lit from behind.
    const nPrime = float(1.19).div(cosD).add(cosD.mul(.36)), a = float(1).div(nPrime);
    const h = cosHalfPhi.mul(a.mul(cosPhi.mul(-.8).add(.6)).add(1));
    const fTT = fresnel(cosD.mul(sqrt(float(1).sub(h.mul(h)).clamp())));
    const pathTT = sqrt(float(1).sub(h.mul(a).pow(2)).clamp()).mul(2).div(cosD);
    const tt = asVec3(exp(sigma.mul(pathTT).negate())).mul(gaussian(filtered(asFloat(variance.mul(.5).max(.002))), theta.sub(shift)))
      .mul(exp(cosPhi.mul(-3.65).sub(3.98))).mul(float(1).sub(fTT).pow(2));
    // TRT: internal reflection, the tinted secondary highlight.
    const fTRT = fresnel(cosD.mul(.5));
    const pathTRT = sqrt(float(1).sub(a.mul(a).mul(.75)).clamp()).mul(4).div(cosD);
    const trt = asVec3(exp(sigma.mul(pathTRT).negate())).mul(gaussian(filtered(asFloat(variance.mul(2))), theta.sub(shift.mul(4))))
      .mul(exp(cosPhi.mul(17).sub(16.78))).mul(float(1).sub(fTRT).pow(2).mul(fTRT));

    // Multiple scattering through the coverage crossed toward the light (deep opacity map).
    const { global, local, wrap } = HAIR_SHADING.scattering;
    const extinction = material.opacityTowardLightNode.mul(HAIR_SHADING.deepShadow.extinction);
    const direct = mix(float(1), exp(extinction.negate()), deep.enabled);
    if (material.volumetric) {
      const layers = asFloat(material.opacityTowardLightNode.mul(deep.enabled));
      const multiple = directMultipleScattering({ theta, cosD, shift, width: filtered(width), sigma, layers, direct: asFloat(direct), gaussian });
      asVec3(reflectedLight.directSpecular).addAssign(lightColor.mul(direct).mul(r.add(tt).add(trt)).mul(material.occlusionNode));
      asVec3(reflectedLight.directDiffuse).addAssign(lightColor.mul(multiple).mul(material.occlusionNode));
      return;
    }
    const forward = material.forwardAlbedoNode, backward = material.backwardAlbedoNode;
    const scattered = mix(vec3(1), asVec3(exp(forward.oneMinus().mul(extinction).negate())), deep.enabled);
    // Diffuse-like spread: wrapped lighting around the view-facing normal, mixed with Kajiya-Kay.
    const facing = V.sub(fibre.mul(sinV)).normalize();
    const spread = facing.dot(L).add(wrap).div((1 + wrap) ** 2).clamp().mix(float(1).sub(sinL.abs()), .33).mul(1 / Math.PI);
    // Light that reached this depth through the fibres, then sent back by the volume around this fibre.
    const multiple = scattered.sub(direct).max(0).mul(global).add(direct.mul(local)).mul(backward).mul(spread);

    asVec3(reflectedLight.directSpecular).addAssign(lightColor.mul(direct).mul(r.add(tt).add(trt)).mul(material.occlusionNode));
    asVec3(reflectedLight.directDiffuse).addAssign(lightColor.mul(multiple).mul(material.occlusionNode));
  }

  indirect(builder: THREE.NodeBuilder) {
    const material = builder.material as HairNodeMaterial;
    const environment = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment;
    if (material.volumetric && environment) {
      const { reflectedLight } = builder.context as unknown as { reflectedLight: THREE.LightingModelReflectedLight };
      const light = environmentScattering({ fibre: material.fibreNode, view: positionViewDirection, sigma: material.absorptionNode, shift: material.shiftNode, width: material.widthNode, density: hairDensityNode(), environment });
      asVec3(reflectedLight.indirectDiffuse).addAssign(light.diffuse.mul(material.occlusionNode));
      asVec3(reflectedLight.indirectSpecular).addAssign(light.specular.mul(material.occlusionNode));
      this.ambientOcclusion(builder);
      return;
    }
    const { radiance, iblIrradiance, irradiance, reflectedLight } = builder.context as unknown as { radiance: Vec3Node; iblIrradiance: Vec3Node; irradiance: Vec3Node;
      reflectedLight: THREE.LightingModelReflectedLight };
    const { specular, diffuse } = HAIR_SHADING.ambient, f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
    const albedo = material.backwardAlbedoNode;
    asVec3(reflectedLight.indirectDiffuse).addAssign(asVec3(iblIrradiance.mul(1 / Math.PI)).add(irradiance).mul(albedo).mul(diffuse).mul(material.occlusionNode));
    // Cuticle reflection plus the tinted TRT highlight, from the environment along the view-facing normal.
    const tint = asVec3(exp(material.absorptionNode.mul(-3.3))).mul(.3).add(f0 * 2);
    asVec3(reflectedLight.indirectSpecular).addAssign(radiance.mul(tint).mul(specular).mul(material.occlusionNode));
    this.ambientOcclusion(builder);
  }

  ambientOcclusion(builder: THREE.NodeBuilder) {
    const { ambientOcclusion, reflectedLight } = builder.context as unknown as { ambientOcclusion: FloatNode; reflectedLight: THREE.LightingModelReflectedLight };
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
  /** Fibre direction in view space, unit length. */
  fibreNode: Vec3Node = vec3(0, 1, 0);
  /** σa of this fibre, per unit radius. */
  absorptionNode: Vec3Node = vec3(1);
  /** Cuticle tilt of this fibre, sin θ units. */
  shiftNode: FloatNode = float(HAIR_SHADING.cuticleShift);
  /** Longitudinal roughness of this fibre (lobe width in sin θ units = width²). */
  widthNode: FloatNode = float(HAIR_SHADING.roughness);
  forwardAlbedoNode: Vec3Node = vec3(.5);
  backwardAlbedoNode: Vec3Node = vec3(.1);
  /** Coverage crossed by the key light before this fragment (deep opacity map). */
  opacityTowardLightNode: FloatNode = float(0);
  occlusionNode: FloatNode = float(1);
  setupLightingModel() { return new HairLightingModel() as unknown as THREE.PhysicalLightingModel; }
}

/**
 * Builds the hair-shading-v1 material of one style. Tangent atlas: RGB fibre direction in the card's tangent space,
 * A root (0) to tip (1); the bitangent component is negated once for glTF's flipped V, as in the historical material.
 * The geometric bitangent is used (not the face-flipped one) so that both sides of a card see the same fibre.
 */
export function createHairMaterial(attribute: THREE.Texture, tangent: THREE.Texture, geometric = false, filterAtlas = true, volumetric = false) {
  const sample = (map: THREE.Texture) => filterAtlas ? texture(map, uv()).bias(v5.mul(HAIR_ANTIALIAS_V5.atlasBias)) : texture(map, uv());
  const attrs = geometric ? vec4(1, 1, uv().y, 1) : sample(attribute);
  const atlas = geometric ? vec4(0, 1, 0, uv().x) : sample(tangent);
  const material = new HairNodeMaterial({ side: THREE.DoubleSide, roughness: .5, metalness: 0, alphaTest: 0, alphaToCoverage: true });
  material.volumetric = volumetric;
  const tangentView = modelViewMatrix.mul(vec4(tangentGeometry.xyz, 0)).xyz.normalize();
  const bitangentView = modelViewMatrix.mul(vec4(normalLocal.cross(tangentGeometry.xyz).mul(tangentGeometry.w), 0)).xyz.normalize();
  const direction = vec2(atlas.r.mul(2).sub(1), atlas.g.mul(2).sub(1).negate()).normalize();
  const cardFibre = asVec3(geometric ? tangentView : tangentView.mul(direction.x).add(bitangentView.mul(direction.y)).normalize());
  // hair-locks-v1 n'existe que sur les matériaux volumétriques : v1–v9 gardent leurs nœuds exacts.
  const locks = volumetric ? hairLockFactors(v11 as unknown as FloatNode, asFloat(atlas.a), asFloat(attrs.b.sub(.5).mul(2))) : noHairLocks();
  const surface = modelViewMatrix.mul(vec4(normalLocal, 0)).xyz.normalize();
  const fibreV12 = asVec3(cardFibre.add(surface.mul(locks.tilt)).normalize());
  if (volumetric) {
    // v13 : axe de pousse lissé entre cartes, ramené dans le plan de la carte et orienté comme elle (le signe porte la cuticule).
    const flow = hairFlowView(), along = flow.axis.sub(surface.mul(flow.axis.dot(surface)));
    const aligned = along.mul(sign(along.dot(cardFibre))), weight = flow.confidence.mul(HAIR_FLOW.strength).mul(along.length().smoothstep(.2, .5));
    const fibreV13 = asVec3(mix(cardFibre, aligned.normalize(), weight).add(surface.mul(locks.tilt.mul(HAIR_FLOW.tilt))).normalize());
    material.fibreNode = asVec3(v13.greaterThan(.5).select(fibreV13, fibreV12));
  } else material.fibreNode = cardFibre;

  // Per-fibre melanin and roughness from the strand seed; darker roots over the first part of the card.
  const seed = attrs.b.sub(.5).mul(2), { fibreVariation, root, roughness, roughnessVariation, meanChord } = HAIR_SHADING;
  const melanin = seed.mul(fibreVariation).add(1).mul(float(1).add(float(1).sub(smoothstep(0, root.extent, atlas.a)).mul(root.darken)));
  const sigmaV12 = asVec3(vector3(HAIR_SHADING.eumelaninSigma).mul(volumetric ? eumelaninV10.mul(locks.eumelanin) : eumelanin).add(vector3(HAIR_SHADING.pheomelaninSigma).mul(volumetric ? pheomelaninV10.mul(locks.pheomelanin) : pheomelanin)).mul(melanin));
  // v13 : mêmes mèches et racines ; variation par mèche réglable comme Random Color ; coloration sans variation.
  const rootDarken = v14.greaterThan(.5).select(float(HAIR_SHADING_V14.rootDarken), float(root.darken));
  const melaninV13 = seed.mul(randomColorV13).add(1).max(0).mul(float(1).add(float(1).sub(smoothstep(0, root.extent, atlas.a)).mul(rootDarken)));
  const sigmaV13 = asVec3(eumelaninV13.mul(locks.eumelanin).add(pheomelaninV13.mul(locks.pheomelanin)).mul(melaninV13).add(dyeV13));
  // v16 : hair-tint-gradient-v1, racine = couleur hair-color-v1, pointe = concentration du dégradé (unités pbrt) ;
  // le canal A de l'atlas Tangent va de la racine (0) à la pointe (1). Variation par carte, pas sur les fibres géométriques.
  const along = asFloat(atlas.a), strand = geometric ? float(1) : float(1).add(geometryAttribute('hairCoverageSeed', 'float').sub(.5).mul(2).mul(streakAmount));
  const tipEu = vector3(HAIR_SHADING.eumelaninSigma).mul(tipEumelanin), tipPh = vector3(HAIR_SHADING.pheomelaninSigma).mul(tipPheomelanin);
  const sigmaV16 = asVec3(mix(eumelaninV13, tipEu, along).mul(locks.eumelanin).add(mix(pheomelaninV13, tipPh, along).mul(locks.pheomelanin)).mul(melaninV13).mul(strand).add(dyeV13).add(tintExtra));
  const sigma = volumetric ? asVec3(gradientOn.greaterThan(.5).select(sigmaV16, v13.greaterThan(.5).select(sigmaV13, sigmaV12))) : sigmaV12;
  material.absorptionNode = sigma;
  const roughnessSpread = volumetric ? v13.greaterThan(.5).select(randomRoughnessV13, float(roughnessVariation)) : float(roughnessVariation);
  const baseWidth = asFloat(seed.mul(roughnessSpread).add(1).mul(mix(float(roughness), roughnessControl, v3)));
  const baseShift = asFloat(seed.mul(HAIR_SHADING.shiftVariation).add(1).mul(HAIR_SHADING.cuticleShift));
  material.widthNode = volumetric ? asFloat(baseWidth.mul(locks.width).mul(mix(float(1), float(HAIR_SOFT_HIGHLIGHTS.widthScale), v12))) : baseWidth;
  material.shiftNode = volumetric ? asFloat(baseShift.mul(locks.shift)) : baseShift;
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  const forward = asVec3(exp(sigma.mul(-meanChord)).mul((1 - f0) ** 2));
  material.forwardAlbedoNode = forward;
  // Back-scattering of the volume: two passes through a fibre, plus the grey cuticle reflections.
  material.backwardAlbedoNode = asVec3(forward.mul(forward).mul(HAIR_SHADING.volume.gain).add(HAIR_SHADING.volume.grey));
  material.occlusionNode = asFloat(attrs.g.mul(HAIR_SHADING.cardDepth).add(1 - HAIR_SHADING.cardDepth));
  const self = deepShadow(deepCoordinates(asVec3(positionWorld)), HAIR_SHADING.deepShadow.hairTaps, HAIR_SHADING.deepShadow.hairRadius, HAIR_SHADING.deepShadow.selfOffset);
  if (volumetric) {
    const { taps, radiusTexels, offset } = HAIR_SHADING_V14.selfShadow;
    const filtered = deepShadow(deepCoordinates(asVec3(positionWorld)), taps, radiusTexels, offset, false);
    material.opacityTowardLightNode = asFloat(v14.greaterThan(.5).select(filtered.opacity, self.opacity));
  } else material.opacityTowardLightNode = asFloat(self.opacity);

  // Silhouette: coverage sharpened to about one pixel when magnified, kept as partial coverage when minified,
  // then dithered per pixel and per strand so that stacked cards do not pick the same MSAA samples.
  const { edge, dither, discard } = HAIR_SHADING.coverage;
  const coverage = attrs.r, footprint = max(fwidth(coverage), 1e-3);
  const sharp = coverage.sub(edge).div(footprint).add(.5).clamp();
  const noise = interleavedGradientNoise(screenCoordinate.xy.add(attrs.b.mul(97))).sub(.5).mul(dither);
  // hair-shading-v2: sharpen at the strand edge only while a texel spans more than a pixel; fractional coverage beyond.
  const next = HAIR_SHADING_V2.coverage, image = attribute.image as { width?: number; height?: number } | null;
  const texels = uv().mul(vec2(image?.width ?? 4096, image?.height ?? 4096));
  const perPixel = max(texels.dFdx().length(), texels.dFdy().length());
  const crisp = coverage.sub(next.edge).div(footprint).add(.5).clamp();
  const minified = smoothstep(next.sharpen[0], next.sharpen[1], perPixel);
  const baseFraction = mix(crisp, coverage, max(minified, v5.mul(HAIR_ANTIALIAS_V5.minCoverageFilter)));
  // Utiliser la face réelle, avant la normale du lobe spéculaire. Les fibres géométriques
  // et les matériaux réutilisés pour les sourcils conservent leur couverture exacte.
  const supported = !geometric && filterAtlas ? Fn(() => {
    const result = vec2(baseFraction, coverage).toVar();
    If(v8.greaterThan(.5), () => {
      const weight = smoothstep(...HAIR_GRAZING.incidence, abs(normalFlat.dot(positionViewDirection))).oneMinus().toVar();
      If(weight.greaterThan(0), () => {
        const local = texture(attribute, uv()).level(float(HAIR_GRAZING.mip)).r.toVar();
        result.x.assign(result.x.oneMinus().mul(local.oneMinus().pow(weight.mul(grazingDepth))).oneMinus());
        result.y.assign(max(coverage, local.mul(weight)));
      });
    });
    return result;
  })() : vec2(baseFraction, coverage);
  const fraction = v3.greaterThan(.5).select(hairDensityCoverage(asFloat(supported.x)), supported.x);
  const threshold = interleavedGradientNoise(screenCoordinate.xy.add(attrs.b.mul(131).add(17)));
  const layered = fraction.sub(threshold).div(minified.mul(next.ramp).max(1e-3)).add(.5).clamp();
  const ramp = HAIR_ANTIALIAS.coverageRamp;
  const centre = fraction.lessThan(ramp / 2).select(sqrt(fraction.mul(2 * ramp)).sub(ramp / 2),
    fraction.greaterThan(1 - ramp / 2).select(float(1 + ramp / 2).sub(sqrt(fraction.oneMinus().mul(2 * ramp))), fraction));
  const stable = geometric ? float(1) : centre.sub(geometryAttribute('hairCoverageSeed', 'float')).div(ramp).add(.5).clamp();
  material.opacityNode = asFloat(Fn(() => {
    Discard(supported.y.lessThan(v3.greaterThan(.5).select(float(HAIR_SHADING_V3.discard), float(discard))));
    return v4.greaterThan(.5).select(stable, v2.greaterThan(.5).select(layered, sharp.add(noise.mul(abs(sharp.sub(.5)).mul(-2).add(1))).clamp()));
  })());
  if (geometric) material.opacityNode = volumetric ? asFloat(Fn(() => { Discard(flyawayVisible().lessThan(.5)); return float(1); })()) : float(1);
  material.colorNode = material.backwardAlbedoNode;
  // Le flou IBL suit aussi le réglage de fibre, au lieu de rester figé à 0,5.
  material.roughnessNode = asFloat(mix(float(.5), material.widthNode, v3));
  // Environment lookups follow the fibre's specular cone: the mirror direction keeps −sin θ of the view along the
  // fibre and faces the card normal across it; the normal used by three is the bisector, so that reflect(V) lands there.
  const fibre = material.fibreNode, V = positionViewDirection, sinV = fibre.dot(V);
  const across = normalView.sub(fibre.mul(fibre.dot(normalView))).normalize();
  const mirror = across.mul(sqrt(float(1).sub(sinV.mul(sinV)).max(0))).sub(fibre.mul(sinV));
  material.normalNode = asVec3(V.add(mirror).normalize());
  material.needsUpdate = true;
  return material;
}
