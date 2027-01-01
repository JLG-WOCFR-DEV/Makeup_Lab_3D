import { LID_FOLD } from './lid-fold';
import { useStudioReading, type StudioReadings } from './studio-readings';
import { GuideNotes } from './guide-context';
import { useContext } from 'react';
import { createPortal } from 'react-dom';
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BROW_STYLES, BROW_TINTS, isBrowStyle, isBrowTint, rememberBrows, rememberBrowTint } from './brows';
import { DialRoot, useDialKitController, type DialConfig } from 'dialkit';
import './dialkit-styles';
import type { StudioOptions, StudioSnapshot } from './studio';
type HairSalonLink = import('./HairGallery').HairSalonLink;
const HairGallery = lazy(() => import('./HairGallery').then(m => ({ default: m.HairGallery })));
import { applyFxMood, fxMood, fxMoodAt, subscribeFxMood, type FxMoodTarget } from './fx-mood';
import { LightingPreview } from './LightingPreview';
const LightingGuide = lazy(() => import('./LightingGuide'));
import type { CaptureLightingPreviews } from './lighting-previews';
import { rememberHairMotion } from './hair-motion';
import { HAIR_APPEARANCE, hairAppearance } from './hair-appearance';
import {
  rememberHairAppearance,
  rememberHairColor,
  rememberHairFibres,
  rememberHairFibreMode,
  rememberHairline,
  rememberHairRender,
} from './render-preferences';
import { HAIR_ROOTS, hairColorForTint, hairColorSettings, type HairColorSettings } from './hair-color';
import { fibreAmount, isHairFibreMode } from './hair-fibres';
import { HAIR_RENDERS, isHairRender } from './avatar-hair';
import {
  KELVIN_RANGE,
  LIGHTING_PRESETS,
  TONE_MAPPINGS,
  isLightingPreset,
  isToneMapping,
  lightingPreset,
  lightingSettings,
  rememberLighting,
  type LightingSettings,
} from './lighting';
import {
  HAIR_SHADING_LABELS,
  PIGMENT_MODEL_LABELS,
  rememberEyeColor,
  rememberEyeColorRight,
  rememberEyeShading,
  rememberEyeCaustics,
  rememberEarLight,
  rememberToothEnamel,
  rememberEyePupil,
  rememberHairBreeze,
  rememberHairDepth,
  rememberPearlLuster,
  rememberHairShading,
  rememberHairTint,
  rememberLashShadow,
  rememberPowderGrain,
  rememberLidFold,
  rememberLipMicrofold,
  rememberSkinVellus,
  rememberSkinWrinkles,
  rememberPigmentModel,
  rememberSkinSebum,
  rememberSkinShading,
} from './render-preferences';
import {
  HAIR_SHADING_MODELS,
  HAIR_TINTS,
  hasBlenderHairColor,
  hasHairAppearance,
  hasVolumetricHair,
  isFibreModel,
  isHairShadingModel,
  isHairTint,
} from './hair-shading';
import { EYE_COLORS, isEyeColor } from './eye-color';
import { PIGMENT_MODELS, isPigmentModel } from '../../../packages/paint-engine/src/optics';
import {
  DEFAULT_FRECKLES,
  FRECKLES,
  FRECKLE_TINTS,
  freckleSettings,
  isFreckleTint,
  type FreckleSettings,
} from './freckles';
import {
  rememberFreckles,
  rememberSkinSubsurface,
  rememberSparkle,
  rememberTearModel,
  rememberTshirt,
  rememberVitiligo,
} from './render-preferences';
import { LASH_SHADOW, LIP_MICROFOLD, POWDER_GRAIN, SKIN_SEBUM_V2, SKIN_SSS_V2 } from './skin-shading';
import { TEAR_MENISCUS } from './eye-surround';
import { STUDIO_GLASS_MODEL, rememberStudioGlass } from './studio-glass-preference';
import { MAKEUP_SPARKLE } from '../../../packages/paint-engine/src/sparkle';
import { DEFAULT_VITILIGO, VITILIGO, vitiligoSettings, type VitiligoSettings } from './vitiligo';
import { GRAPHICS_LEVELS, isGraphicsLevel, rememberGraphics } from './graphics-quality';
import { rememberEyelashes } from './render-preferences';
import {
  DEFAULT_EYELASH_ROW,
  EYELASH_LIMITS,
  EYELASH_STYLES,
  eyelashSettings,
  isEyelashStyle,
  type EyelashSettings,
  type EyelashRow,
  type EyelashRowSettings,
} from './eyelash-styles';
import { EYELASH_COLORS, eyelashColorChoice, eyelashPickerColor } from './eyelash-color';
import { jewelrySettings, rememberJewelry } from './jewelry';
import { rememberJewelryMotion } from './jewelry-motion';
import {
  FACE_MOTION_INTENSITY,
  faceMotionSettings,
  rememberFaceMotion,
  rememberSalonTalk,
  type FaceMotionSettings,
} from './face-motion';
import { JEWELRY_PATH, JEWELRY_PATHS, editJewelryDial, jewelryDialConfig, jewelryDialValues } from './jewelry-dials';
import { ZONE_OUTLINE_MODES, isZoneOutlineMode, rememberZoneOutlines } from './zone-outlines';
import { advancedDialCount, isAdvancedDial, simpleDialConfig, type RenderDetail } from './render-detail';

interface Props {
  ready: boolean;
  options: StudioOptions;
  snapshot: StudioSnapshot;
  readings?: StudioReadings;
  patchOptions: (patch: Partial<StudioOptions>) => void;
  captureLightingPreviews: CaptureLightingPreviews;
  playLips?: () => void;
  /** hair-probe-v1 : sphère de test des cheveux (galerie Coiffure). */
  hairProbe?: (active: boolean) => Promise<boolean>;
  hairSalon?: HairSalonLink;
  groups?: readonly string[];
  /** render-detail-v1 : « simple » masque les réglages experts. Absent : tout, comme avant (bancs). */
  detail?: RenderDetail;
  onDetail?: (detail: RenderDetail) => void;
  /** Réglages experts hors DialKit montrés par le panneau à cette étape (vues techniques, atlas, mesures). */
  extraAdvanced?: number;
  /** Lot 41d : bascule Interface opaque (`makeup-lab.liquid-glass.v1`) exposée dans Graphismes. */
  solidUiPreference?: boolean;
  onSolidUiPreference?: (opaque: boolean) => void;
  /** fx-mood : l'ambiance de soirée remplace le préréglage ; choisir un éclairage ici la retire. */
  onFxMood?: FxMoodTarget['setFxMood'];
}
type Value = string | number | boolean;

// DialKit labels come from the keys: no dot (path separator); a capital gets a space before it.
const PATH = {
  brows: 'Sourcils.Style',
  browTint: 'Sourcils.Couleur',
  hairMotion: 'Cheveux.Animer les mèches',
  hairBreeze: 'Cheveux.Courant d’air',
  hairDepth: 'Cheveux.Creux entre les mèches',
  hairRender: 'Cheveux.Rendu',
  hairShading: 'Cheveux.Qualité',
  hairTint: 'Cheveux.Teinte',
  hairDensity: 'Cheveux.Densité · %',
  hairRoughness: 'Cheveux.Douceur des reflets',
  hairReset: 'Cheveux.Rétablir',
  hairFibres: 'Cheveux.Quantité de fibres · %',
  hairFibreMode: 'Cheveux.Répartition des fibres',
  hairMelanin: 'Cheveux.Mélanine · %',
  hairRedness: 'Cheveux.Rousseur · %',
  hairDye: 'Cheveux.Coloration',
  hairDyeAmount: 'Cheveux.Intensité de coloration · %',
  hairRootLength: 'Cheveux.Racines · longueur en mm',
  hairRootTint: 'Cheveux.Racines · couleur',
  hairRootFade: 'Cheveux.Racines · fondu en mm',
  hairRandomColor: 'Cheveux.Variation de couleur · %',
  hairRandomRoughness: 'Cheveux.Variation des reflets · %',
  preset: 'Éclairage.Ambiance',
  kelvin: 'Éclairage.Température · K',
  exposureEV: 'Éclairage.Exposition',
  reset: 'Éclairage.Rétablir',
  guide: 'Éclairage.Guide illustré',
  toneMapping: 'Éclairage.Rendu des couleurs',
  ambientOcclusion: 'Éclairage.Ombres de contact',
  faceMotion: 'Visage vivant.Animer le visage',
  faceSalonTalk: 'Visage vivant.Discussion au salon',
  faceContact: 'Visage vivant.Suivre la caméra du regard',
  faceIntensity: 'Visage vivant.Intensité · %',
  faceEyes: 'Visage vivant.Fermer les yeux aux étapes',
  faceLips: 'Visage vivant.Moue après les lèvres',
  faceLipsPlay: 'Visage vivant.Faire la moue',
  skinDetails: 'Peau.Détails de peau',
  skinShading: 'Peau.Peau vivante',
  skinSubsurface: 'Peau.Diffusion selon la courbure',
  skinVellus: 'Peau.Duvet du visage · %',
  skinWrinkles: 'Peau.Plis et rougeurs d’expression',
  lipMicrofold: 'Peau.Plis des lèvres dynamiques',
  skinSebum: 'Peau.Sébum zone T et matification',
  powderGrain: 'Peau.Poudre sur le grain de peau',
  earLight: 'Peau.Oreilles à contre-jour',
  toothEnamel: 'Peau.Émail des dents',
  tearModel: 'Yeux.Ménisque lacrymal',
  tshirt: 'Vêtement.T-shirt',
  eyeColor: 'Yeux.Couleur',
  eyeHeterochromia: 'Yeux.Hétérochromie',
  eyeColorRight: 'Yeux.Œil droit',
  eyeShading: 'Yeux.Cornée et larmes',
  eyeCaustics: 'Yeux.Caustiques de la cornée',
  eyePupil: 'Yeux.Pupilles sensibles à la lumière',
  lashShadow: 'Yeux.Ombre douce des cils',
  lidFold: 'Yeux.Paupières dépliées',
  pigmentModel: 'Pigments.Composition',
  sparkle: 'Pigments.Paillettes et nacres',
  freckles: 'Taches de rousseur.Activer',
  freckleDensity: 'Taches de rousseur.Densité',
  freckleIntensity: 'Taches de rousseur.Intensité',
  freckleSize: 'Taches de rousseur.Taille',
  freckleSpread: 'Taches de rousseur.Étendue',
  freckleTint: 'Taches de rousseur.Teinte',
  freckleShuffle: 'Taches de rousseur.Disposition',
  freckleReset: 'Taches de rousseur.Rétablir',
  vitiligo: 'Vitiligo.Activer',
  vitiligoCoverage: 'Vitiligo.Étendue · %',
  vitiligoIntensity: 'Vitiligo.Contraste · %',
  vitiligoSoftness: 'Vitiligo.Douceur des bords · %',
  vitiligoSymmetry: 'Vitiligo.Symétrie · %',
  vitiligoShuffle: 'Vitiligo.Disposition',
  vitiligoReset: 'Vitiligo.Rétablir',
  graphics: 'Graphismes.Niveau',
  studioGlass: 'Graphismes.Verre liquide',
  solidUi: 'Graphismes.Interface opaque',
  zoneOutlines: 'Zones.Contours en pointillés',
} as const;
/** Controls that were disabled while the studio is busy; lighting always stays editable. */
const GUARDED = new Set<string>([
  PATH.sparkle,
  PATH.skinSubsurface,
  PATH.lipMicrofold,
  PATH.skinVellus,
  PATH.skinWrinkles,
  PATH.skinSebum,
  PATH.powderGrain,
  PATH.earLight,
  PATH.toothEnamel,
  PATH.tearModel,
  PATH.tshirt,
  PATH.lashShadow,
  PATH.lidFold,
  PATH.hairMotion,
  PATH.hairShading,
  PATH.hairTint,
  PATH.skinDetails,
  PATH.skinShading,
  PATH.eyeColor,
  PATH.eyeHeterochromia,
  PATH.eyeColorRight,
  PATH.eyeShading,
  PATH.eyeCaustics,
  PATH.eyePupil,
  PATH.hairBreeze,
  PATH.hairDepth,
  PATH.pigmentModel,
]);
GUARDED.add(PATH.hairDensity);
GUARDED.add(PATH.hairRoughness);
GUARDED.add(PATH.hairFibres);
GUARDED.add(PATH.hairFibreMode);
GUARDED.add(PATH.hairRender);
/** hair-color-v1 : champs en pourcentage, la coloration à part (sélecteur de couleur). */
const HAIR_COLOR_FIELDS = new Map<string, 'melanin' | 'redness' | 'dyeAmount' | 'randomColor' | 'randomRoughness'>([
  [PATH.hairMelanin, 'melanin'],
  [PATH.hairRedness, 'redness'],
  [PATH.hairDyeAmount, 'dyeAmount'],
  [PATH.hairRandomColor, 'randomColor'],
  [PATH.hairRandomRoughness, 'randomRoughness'],
]);
/** hair-root-v1 : champs en millimètres. */
const HAIR_ROOT_FIELDS = new Map<string, 'rootLength' | 'rootFade'>([
  [PATH.hairRootLength, 'rootLength'],
  [PATH.hairRootFade, 'rootFade'],
]);
for (const path of [...HAIR_COLOR_FIELDS.keys(), ...HAIR_ROOT_FIELDS.keys(), PATH.hairDye, PATH.hairRootTint])
  GUARDED.add(path);
for (const path of [
  PATH.faceMotion,
  PATH.faceSalonTalk,
  PATH.faceContact,
  PATH.faceIntensity,
  PATH.faceEyes,
  PATH.faceLips,
])
  GUARDED.add(path);
const FRECKLE_FIELDS = new Map<string, 'density' | 'intensity' | 'size' | 'spread'>([
  [PATH.freckleDensity, 'density'],
  [PATH.freckleIntensity, 'intensity'],
  [PATH.freckleSize, 'size'],
  [PATH.freckleSpread, 'spread'],
]);
for (const path of [PATH.freckles, PATH.freckleTint, ...FRECKLE_FIELDS.keys()]) GUARDED.add(path);
const VITILIGO_FIELDS = new Map<string, 'coverage' | 'intensity' | 'softness' | 'symmetry'>([
  [PATH.vitiligoCoverage, 'coverage'],
  [PATH.vitiligoIntensity, 'intensity'],
  [PATH.vitiligoSoftness, 'softness'],
  [PATH.vitiligoSymmetry, 'symmetry'],
]);
for (const path of [PATH.vitiligo, ...VITILIGO_FIELDS.keys()]) GUARDED.add(path);
GUARDED.add(PATH.brows);
GUARDED.add(PATH.browTint);
const LASH_ROWS = [
  { row: 'upper', label: 'Cils du haut' },
  { row: 'lower', label: 'Cils du bas' },
] as const;
const LASH_STYLES = new Map<string, EyelashRow>(LASH_ROWS.map(({ row, label }) => [`Cils.${label}.Style`, row]));
const LASH_COLORS = new Map<string, EyelashRow>(LASH_ROWS.map(({ row, label }) => [`Cils.${label}.Couleur`, row]));
const LASH_SHADES = new Map<string, EyelashRow>(LASH_ROWS.map(({ row, label }) => [`Cils.${label}.Nuance`, row]));
const LASH_INTENSITIES = new Map<string, EyelashRow>(
  LASH_ROWS.map(({ row, label }) => [`Cils.${label}.Intensité de la couleur · %`, row]),
);
const LASH_RESETS = new Map<string, EyelashRow>(LASH_ROWS.map(({ row, label }) => [`Cils.${label}.Rétablir`, row]));
const LASH_LABELS = {
  length: 'Longueur · %',
  thickness: 'Épaisseur · %',
  density: 'Densité · %',
  curl: 'Courbure · %',
} as const;
const LASH_FIELDS = new Map<string, { row: EyelashRow; key: keyof EyelashRowSettings }>(
  LASH_ROWS.flatMap(({ row, label }) =>
    (Object.keys(LASH_LABELS) as (keyof EyelashRowSettings)[]).map(
      key => [`Cils.${label}.${LASH_LABELS[key]}`, { row, key }] as const,
    ),
  ),
);
for (const path of [
  ...LASH_STYLES.keys(),
  ...LASH_COLORS.keys(),
  ...LASH_SHADES.keys(),
  ...LASH_INTENSITIES.keys(),
  ...LASH_FIELDS.keys(),
])
  GUARDED.add(path);
for (const path of JEWELRY_PATHS) GUARDED.add(path);
GUARDED.add(JEWELRY_PATH.motion);
GUARDED.add(JEWELRY_PATH.nacre);

// DialKit 2.2 photographie toute la page (environ 0,5 s) pour la vignette de sa galerie de versions, et n'offre pas d'option
// pour l'éviter. Il s'abstient tant qu'un élément de cette classe existe ; ouvrir la galerie prend encore la photo.
const NO_APPSHOT = { display: 'none' } as const;

const leaf = (path: string) => path.slice(path.indexOf('.') + 1);
const read = (values: Record<string, unknown>, path: string) => {
  let value: unknown = values;
  for (const part of path.split('.'))
    value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
  return value as Value | undefined;
};
const normalize = (path: string, value: Value) =>
  path === PATH.kelvin
    ? Math.round(Number(value) / 100) * 100
    : path === PATH.exposureEV
      ? Math.round(Number(value) * 10) / 10
      : path === PATH.hairDensity ||
          path === PATH.hairRoughness ||
          path === PATH.hairFibres ||
          HAIR_COLOR_FIELDS.has(path) ||
          HAIR_ROOT_FIELDS.has(path) ||
          LASH_FIELDS.has(path) ||
          LASH_INTENSITIES.has(path)
        ? Math.round(Number(value))
        : value;

/**
 * Rendering settings in a DialKit panel. Like the former controls, they never touch the look,
 * its fields or the project; preferences are still remembered under their own keys.
 */
function MeasuredFrameRate({ readings, snapshot }: { readings?: StudioReadings; snapshot: StudioSnapshot }) {
  const fps = useStudioReading(readings, value => Math.round(value.fps), snapshot);
  return fps > 0 ? ` · mesuré : ${fps} FPS` : null;
}

export function RenderDials({
  ready,
  options,
  snapshot,
  readings,
  patchOptions,
  captureLightingPreviews,
  playLips,
  hairProbe,
  hairSalon,
  groups,
  detail,
  onDetail,
  extraAdvanced = 0,
  solidUiPreference,
  onSolidUiPreference,
  onFxMood,
}: Props) {
  const simple = detail === 'simple';
  // Groupes affichés à cette étape du parcours ; sans la liste, tous (bancs et usages historiques).
  const shows = (group: string) => !groups || groups.includes(group);
  const [guideOpen, setGuideOpen] = useState(false);
  const settings = lightingSettings(options),
    preset = lightingPreset(settings.preset);
  const metahuman = snapshot.avatar === 'metahuman',
    hairStyle = options.hairStyle ?? 'bob';
  const pigmentModel = options.pigmentModel ?? 'pigment-km-v1',
    eyeColor = options.eyeColor ?? 'blue',
    eyeColorRight = options.eyeColorRight ?? null,
    eyeHeterochromia = eyeColorRight !== null;
  const hairShading = options.hairShading ?? 'hair-shading-v12',
    hairTint = options.hairTint ?? 'brown';
  const hair = hairAppearance(options.hairDensity, options.hairRoughness);
  const hairColor = hairColorSettings(options.hairColor, hairTint),
    blenderColor = hasBlenderHairColor(hairShading);
  const freckles = freckleSettings(options.freckles);
  const vitiligo = vitiligoSettings(options.vitiligo),
    graphics = options.graphics ?? 'high';
  const zoneOutlines = options.zoneOutlines ?? 'off';
  const eyelashes = eyelashSettings(options.eyelashes);
  const browStyle = options.brows ?? 'none',
    browTint = options.browTint ?? 'hair';
  const jewelry = jewelrySettings(options.jewelry),
    nacre = (options.pearlLuster ?? 'off') !== 'off';
  const face = faceMotionSettings(options.faceMotion);
  const mood = useSyncExternalStore(subscribeFxMood, fxMood, fxMood);
  const adjusted = settings.kelvin !== preset.kelvin || settings.exposureEV !== 0;

  // What the studio currently renders, by control path; also the defaults of new controls.
  const everything: Record<string, Value> = {
    ...(metahuman &&
      hairStyle !== 'none' && {
        [PATH.hairMotion]: snapshot.hairMotionEnabled,
        [PATH.hairBreeze]: (options.hairBreeze ?? 'off') !== 'off',
        // Les cartes ont déjà leur profondeur d'atlas : le réglage n'agit que sur les vraies mèches.
        ...(snapshot.hairRender === 'strands' && { [PATH.hairDepth]: (options.hairDepth ?? 'off') !== 'off' }),
        ...(hasVolumetricHair(hairShading) && { [PATH.hairRender]: options.hairRender ?? 'cards' }),
        [PATH.hairShading]: hairShading,
        ...(isFibreModel(hairShading) && { [PATH.hairTint]: hairTint }),
        ...(blenderColor && {
          [PATH.hairDye]: hairColor.dye,
          ...Object.fromEntries([...HAIR_COLOR_FIELDS].map(([path, key]) => [path, Math.round(hairColor[key] * 100)])),
          [PATH.hairRootTint]: hairColor.rootTint,
          ...Object.fromEntries([...HAIR_ROOT_FIELDS].map(([path, key]) => [path, Math.round(hairColor[key])])),
        }),
        ...(hasHairAppearance(hairShading) && {
          [PATH.hairFibreMode]: options.hairFibreMode ?? 'full',
          [PATH.hairFibres]: Math.round(fibreAmount(options.hairFibres) * 100),
          [PATH.hairDensity]: Math.round(hair.density * 100),
          [PATH.hairRoughness]: Math.round(hair.roughness * 100),
        }),
      }),
    [PATH.preset]: settings.preset,
    [PATH.kelvin]: settings.kelvin,
    [PATH.exposureEV]: settings.exposureEV,
    [PATH.toneMapping]: settings.toneMapping,
    [PATH.ambientOcclusion]: settings.ambientOcclusion,
    ...(snapshot.skinDetailsAvailable && { [PATH.skinDetails]: snapshot.skinDetailsEnabled }),
    ...(snapshot.skinShadingAvailable && {
      [PATH.skinShading]: snapshot.skinShadingEnabled,
      [PATH.skinSubsurface]: (options.skinSubsurface ?? 'skin-sss-v1') !== 'skin-sss-v1',
      [PATH.skinVellus]: Math.round((options.skinVellus ?? 0) * 100),
      [PATH.skinWrinkles]: (options.skinWrinkles ?? 'off') !== 'off',
      [PATH.lipMicrofold]: (options.lipMicrofold ?? 'off') !== 'off',
      [PATH.skinSebum]: (options.skinSebum ?? 'off') !== 'off',
      [PATH.powderGrain]: (options.powderGrain ?? 'off') !== 'off',
      [PATH.earLight]: (options.earLight ?? 'off') !== 'off',
      [PATH.toothEnamel]: (options.toothEnamel ?? 'off') !== 'off',
    }),
    ...(metahuman && {
      [PATH.freckles]: freckles.enabled,
      ...(freckles.enabled && {
        [PATH.freckleDensity]: Math.round(freckles.density * 100),
        [PATH.freckleIntensity]: Math.round(freckles.intensity * 100),
        [PATH.freckleSize]: Math.round(freckles.size * 100),
        [PATH.freckleSpread]: Math.round(freckles.spread * 100),
        [PATH.freckleTint]: freckles.tint,
      }),
    }),
    ...(metahuman && {
      [PATH.vitiligo]: vitiligo.enabled,
      ...(vitiligo.enabled &&
        Object.fromEntries([...VITILIGO_FIELDS].map(([path, key]) => [path, Math.round(vitiligo[key] * 100)]))),
    }),
    [PATH.graphics]: graphics,
    [PATH.studioGlass]: options.studioGlass === STUDIO_GLASS_MODEL,
    ...(solidUiPreference !== undefined && { [PATH.solidUi]: solidUiPreference }),
    [PATH.zoneOutlines]: zoneOutlines,
    ...(snapshot.eyeShadingAvailable && {
      [PATH.eyeColor]: eyeColor,
      [PATH.eyeHeterochromia]: eyeHeterochromia,
      ...(eyeHeterochromia && { [PATH.eyeColorRight]: eyeColorRight }),
      [PATH.eyeShading]: snapshot.eyeShadingEnabled,
      [PATH.eyeCaustics]: (options.eyeCaustics ?? 'off') !== 'off',
      [PATH.eyePupil]: (options.eyePupil ?? 'off') !== 'off',
      [PATH.tearModel]: (options.tearModel ?? 'tear-line-v1') !== 'tear-line-v1',
      ...(snapshot.skinShadingAvailable && {
        [PATH.lashShadow]: (options.lashShadow ?? 'off') !== 'off',
        [PATH.lidFold]: (options.lidFold ?? 'off') !== 'off',
      }),
    }),
    ...(metahuman && { [PATH.brows]: browStyle, [PATH.browTint]: browTint }),
    ...(metahuman && { [PATH.tshirt]: (options.tshirt ?? 'off') !== 'off' }),
    ...(metahuman && {
      ...Object.fromEntries([...LASH_STYLES].map(([path, row]) => [path, eyelashes[row].style])),
      ...Object.fromEntries(
        [...LASH_FIELDS].map(([path, { row, key }]) => [path, Math.round(eyelashes[row][key] * 100)]),
      ),
    }),
    ...(metahuman && {
      ...Object.fromEntries([...LASH_COLORS].map(([path, row]) => [path, eyelashColorChoice(eyelashes[row].color)])),
      ...Object.fromEntries(
        [...LASH_SHADES]
          .filter(([, row]) => eyelashes[row].color !== 'native')
          .map(([path, row]) => [path, eyelashes[row].color]),
      ),
    }),
    ...(metahuman &&
      Object.fromEntries(
        [...LASH_INTENSITIES].map(([path, row]) => [path, Math.round(eyelashes[row].colorIntensity * 100)]),
      )),
    ...(metahuman && {
      ...jewelryDialValues(jewelry),
      [JEWELRY_PATH.motion]: snapshot.jewelryMotionEnabled,
      [JEWELRY_PATH.nacre]: nacre,
    }),
    ...(snapshot.faceMotionAvailable && {
      [PATH.faceMotion]: snapshot.faceMotionEnabled,
      [PATH.faceSalonTalk]: !!face.salonTalk,
      [PATH.faceContact]: !!face.eyeContact,
      [PATH.faceIntensity]: Math.round(face.intensity * 100),
      [PATH.faceEyes]: face.eyeSteps,
      [PATH.faceLips]: face.lipFinish,
    }),
    [PATH.pigmentModel]: pigmentModel,
    ...(metahuman && { [PATH.sparkle]: (options.sparkle ?? 'off') !== 'off' }),
  };
  // Un groupe masqué n'a ni contrôle ni synchronisation : le studio garde sa valeur.
  // Le mode Simple suit le même mécanisme pour ses réglages experts.
  const current: Record<string, Value> = Object.fromEntries(
    Object.entries(everything).filter(
      ([path]) => shows(path.slice(0, path.indexOf('.'))) && !(simple && isAdvancedDial(path)),
    ),
  );
  const has = (path: string) => path in current;
  const fullConfig: DialConfig = {
    ...(has(PATH.hairMotion) && {
      Cheveux: {
        [leaf(PATH.hairMotion)]: snapshot.hairMotionEnabled,
        ...(has(PATH.hairBreeze) && { [leaf(PATH.hairBreeze)]: (options.hairBreeze ?? 'off') !== 'off' }),
        ...(has(PATH.hairDepth) && { [leaf(PATH.hairDepth)]: (options.hairDepth ?? 'off') !== 'off' }),
        ...(has(PATH.hairRender) && {
          [leaf(PATH.hairRender)]: {
            type: 'select',
            options: HAIR_RENDERS.map(({ id, label }) => ({ value: id, label })),
            default: options.hairRender ?? 'cards',
          },
        }),
        ...(has(PATH.hairShading) && {
          [leaf(PATH.hairShading)]: {
            type: 'select',
            options: HAIR_SHADING_MODELS.map(model => ({ value: model, label: HAIR_SHADING_LABELS[model].label })),
            default: hairShading,
          },
        }),
        ...(has(PATH.hairTint) && {
          [leaf(PATH.hairTint)]: {
            type: 'select',
            options: HAIR_TINTS.map(({ id, label }) => ({ value: id, label })),
            default: hairTint,
          },
        }),
        ...(has(PATH.hairMelanin) && {
          [leaf(PATH.hairMelanin)]: [Math.round(hairColor.melanin * 100), 0, 100, 1],
          [leaf(PATH.hairRedness)]: [Math.round(hairColor.redness * 100), 0, 100, 1],
          [leaf(PATH.hairDye)]: { type: 'color', default: hairColor.dye },
          [leaf(PATH.hairDyeAmount)]: [Math.round(hairColor.dyeAmount * 100), 0, 100, 5],
          [leaf(PATH.hairRootLength)]: [
            Math.round(hairColor.rootLength),
            HAIR_ROOTS.length.min,
            HAIR_ROOTS.length.max,
            1,
          ],
          [leaf(PATH.hairRootTint)]: {
            type: 'select',
            options: HAIR_TINTS.map(({ id, label }) => ({ value: id, label })),
            default: hairColor.rootTint,
          },
          [leaf(PATH.hairRootFade)]: [Math.round(hairColor.rootFade), HAIR_ROOTS.fade.min, HAIR_ROOTS.fade.max, 1],
          [leaf(PATH.hairRandomColor)]: [Math.round(hairColor.randomColor * 100), 0, 100, 5],
          [leaf(PATH.hairRandomRoughness)]: [Math.round(hairColor.randomRoughness * 100), 0, 100, 5],
        }),
        ...(has(PATH.hairDensity) && {
          [leaf(PATH.hairFibreMode)]: {
            type: 'select',
            options: [
              { value: 'full', label: 'Toute la chevelure' },
              { value: 'edges', label: 'Lisière · précédent' },
            ],
            default: options.hairFibreMode ?? 'full',
          },
          [leaf(PATH.hairFibres)]: [Math.round(fibreAmount(options.hairFibres) * 100), 0, 100, 5],
          [leaf(PATH.hairDensity)]: [
            Math.round(hair.density * 100),
            Math.round(HAIR_APPEARANCE.density.min * 100),
            Math.round(HAIR_APPEARANCE.density.max * 100),
            5,
          ],
          [leaf(PATH.hairRoughness)]: [
            Math.round(hair.roughness * 100),
            Math.round(HAIR_APPEARANCE.roughness.min * 100),
            Math.round(HAIR_APPEARANCE.roughness.max * 100),
            1,
          ],
          [leaf(PATH.hairReset)]: { type: 'action', label: 'Valeurs des cheveux' },
        }),
      },
    }),
    ...(shows('Éclairage') && {
      Éclairage: {
        [leaf(PATH.preset)]: {
          type: 'select',
          options: LIGHTING_PRESETS.map(({ id, label }) => ({ value: id, label })),
          default: settings.preset,
        },
        [leaf(PATH.guide)]: { type: 'action', label: `Voir les ${LIGHTING_PRESETS.length} éclairages` },
        [leaf(PATH.kelvin)]: [settings.kelvin, KELVIN_RANGE.min, KELVIN_RANGE.max, 100],
        [leaf(PATH.exposureEV)]: [settings.exposureEV, -2, 2, 0.1],
        ...(adjusted && { [leaf(PATH.reset)]: { type: 'action', label: 'Valeurs de l’éclairage' } }),
        [leaf(PATH.toneMapping)]: {
          type: 'select',
          options: TONE_MAPPINGS.map(({ id, label }) => ({ value: id, label })),
          default: settings.toneMapping,
        },
        [leaf(PATH.ambientOcclusion)]: settings.ambientOcclusion,
      },
    }),
    ...((has(PATH.skinDetails) || has(PATH.skinShading)) && {
      Peau: {
        ...(has(PATH.skinDetails) && { [leaf(PATH.skinDetails)]: snapshot.skinDetailsEnabled }),
        ...(has(PATH.skinShading) && { [leaf(PATH.skinShading)]: snapshot.skinShadingEnabled }),
        ...(has(PATH.skinSubsurface) && { [leaf(PATH.skinSubsurface)]: current[PATH.skinSubsurface] as boolean }),
        ...(has(PATH.skinVellus) && {
          [leaf(PATH.skinVellus)]: [Math.round((options.skinVellus ?? 0) * 100), 0, 100, 5],
        }),
        ...(has(PATH.skinWrinkles) && { [leaf(PATH.skinWrinkles)]: current[PATH.skinWrinkles] as boolean }),
        ...(has(PATH.lipMicrofold) && { [leaf(PATH.lipMicrofold)]: current[PATH.lipMicrofold] as boolean }),
        ...(has(PATH.skinSebum) && { [leaf(PATH.skinSebum)]: current[PATH.skinSebum] as boolean }),
        ...(has(PATH.powderGrain) && { [leaf(PATH.powderGrain)]: current[PATH.powderGrain] as boolean }),
        ...(has(PATH.earLight) && { [leaf(PATH.earLight)]: current[PATH.earLight] as boolean }),
        ...(has(PATH.toothEnamel) && { [leaf(PATH.toothEnamel)]: current[PATH.toothEnamel] as boolean }),
      },
    }),
    ...(metahuman &&
      shows('Taches de rousseur') && {
        'Taches de rousseur': {
          [leaf(PATH.freckles)]: freckles.enabled,
          ...(freckles.enabled && {
            [leaf(PATH.freckleDensity)]: [Math.round(freckles.density * 100), 0, 100, 1],
            [leaf(PATH.freckleIntensity)]: [Math.round(freckles.intensity * 100), 0, 100, 1],
            [leaf(PATH.freckleSize)]: [Math.round(freckles.size * 100), 0, 100, 1],
            [leaf(PATH.freckleSpread)]: [Math.round(freckles.spread * 100), 0, 100, 1],
            [leaf(PATH.freckleTint)]: {
              type: 'select',
              options: FRECKLE_TINTS.map(({ id, label }) => ({ value: id, label })),
              default: freckles.tint,
            },
            [leaf(PATH.freckleShuffle)]: { type: 'action', label: 'Nouvelle disposition' },
            [leaf(PATH.freckleReset)]: { type: 'action', label: 'Réinitialiser les taches' },
          }),
        },
      }),
    ...(has(PATH.vitiligo) && {
      Vitiligo: {
        [leaf(PATH.vitiligo)]: vitiligo.enabled,
        ...(vitiligo.enabled && {
          ...Object.fromEntries(
            [...VITILIGO_FIELDS].map(([path, key]) => [leaf(path), [Math.round(vitiligo[key] * 100), 0, 100, 1]]),
          ),
          [leaf(PATH.vitiligoShuffle)]: { type: 'action', label: 'Nouvelle disposition' },
          [leaf(PATH.vitiligoReset)]: { type: 'action', label: 'Réinitialiser le vitiligo' },
        }),
      },
    }),
    ...(has(PATH.zoneOutlines) && {
      Zones: {
        [leaf(PATH.zoneOutlines)]: {
          type: 'select',
          options: ZONE_OUTLINE_MODES.map(({ id, label }) => ({ value: id, label })),
          default: zoneOutlines,
        },
      },
    }),
    ...(has(PATH.graphics) && {
      Graphismes: {
        [leaf(PATH.graphics)]: {
          type: 'select',
          options: GRAPHICS_LEVELS.map(({ id, label }) => ({ value: id, label })),
          default: graphics,
        },
        ...(has(PATH.studioGlass) && { [leaf(PATH.studioGlass)]: options.studioGlass === STUDIO_GLASS_MODEL }),
        ...(has(PATH.solidUi) && { [leaf(PATH.solidUi)]: solidUiPreference! }),
      },
    }),
    ...(has(PATH.eyeColor) && {
      Yeux: (() => {
        const eyeColorOptions = EYE_COLORS.map(({ id, label }) => ({ value: id, label }));
        return {
          [leaf(PATH.eyeColor)]: { type: 'select' as const, options: eyeColorOptions, default: eyeColor },
          ...(has(PATH.eyeHeterochromia) && { [leaf(PATH.eyeHeterochromia)]: eyeHeterochromia }),
          ...(has(PATH.eyeColorRight) && {
            [leaf(PATH.eyeColorRight)]: { type: 'select' as const, options: eyeColorOptions, default: eyeColorRight! },
          }),
          [leaf(PATH.eyeShading)]: snapshot.eyeShadingEnabled,
          [leaf(PATH.eyeCaustics)]: (options.eyeCaustics ?? 'off') !== 'off',
          [leaf(PATH.eyePupil)]: (options.eyePupil ?? 'off') !== 'off',
          [leaf(PATH.tearModel)]: (options.tearModel ?? 'tear-line-v1') !== 'tear-line-v1',
          ...(snapshot.skinShadingAvailable && {
            [leaf(PATH.lashShadow)]: (options.lashShadow ?? 'off') !== 'off',
            [leaf(PATH.lidFold)]: (options.lidFold ?? 'off') !== 'off',
          }),
        };
      })(),
    }),
    ...(has(PATH.tshirt) && { Vêtement: { [leaf(PATH.tshirt)]: (options.tshirt ?? 'off') !== 'off' } }),
    ...(metahuman &&
      shows('Cils') && {
        Cils: Object.fromEntries(
          LASH_ROWS.map(({ row, label }) => [
            label,
            {
              Style: {
                type: 'select',
                options: EYELASH_STYLES.map(({ id, label }) => ({ value: id, label })),
                default: eyelashes[row].style,
              },
              Couleur: {
                type: 'select',
                options: [...EYELASH_COLORS, { value: 'custom', label: 'Autre couleur' }],
                default: eyelashColorChoice(eyelashes[row].color),
              },
              ...(eyelashes[row].color !== 'native' && { Nuance: { type: 'color', default: eyelashes[row].color } }),
              'Intensité de la couleur · %': [Math.round(eyelashes[row].colorIntensity * 100), 0, 100, 5],
              ...Object.fromEntries(
                (Object.keys(LASH_LABELS) as (keyof EyelashRowSettings)[]).map(key => [
                  LASH_LABELS[key],
                  [
                    Math.round(eyelashes[row][key] * 100),
                    EYELASH_LIMITS[key][0] * 100,
                    EYELASH_LIMITS[key][1] * 100,
                    5,
                  ],
                ]),
              ),
              Rétablir: { type: 'action', label: row === 'upper' ? 'Proportions du haut' : 'Proportions du bas' },
            },
          ]),
        ),
      }),
    ...(metahuman &&
      shows('Sourcils') && {
        Sourcils: {
          [leaf(PATH.brows)]: {
            type: 'select',
            options: BROW_STYLES.map(({ id, label }) => ({ value: id, label })),
            default: browStyle,
          },
          [leaf(PATH.browTint)]: {
            type: 'select',
            options: BROW_TINTS.map(({ id, label }) => ({ value: id, label })),
            default: browTint,
          },
        },
      }),
    ...(metahuman &&
      shows('Bijoux') && {
        Bijoux: jewelryDialConfig(jewelry, snapshot.jewelryMotionEnabled, groups?.length !== 1, nacre),
      }),
    ...(has(PATH.faceMotion) && {
      'Visage vivant': {
        _collapsed: true,
        [leaf(PATH.faceMotion)]: snapshot.faceMotionEnabled,
        [leaf(PATH.faceSalonTalk)]: !!face.salonTalk,
        [leaf(PATH.faceContact)]: !!face.eyeContact,
        [leaf(PATH.faceIntensity)]: [
          Math.round(face.intensity * 100),
          FACE_MOTION_INTENSITY.min * 100,
          FACE_MOTION_INTENSITY.max * 100,
          FACE_MOTION_INTENSITY.step * 100,
        ],
        [leaf(PATH.faceEyes)]: face.eyeSteps,
        [leaf(PATH.faceLips)]: face.lipFinish,
        [leaf(PATH.faceLipsPlay)]: { type: 'action', label: 'Faire la moue' },
      },
    }),
    ...(shows('Pigments') && {
      Pigments: {
        [leaf(PATH.pigmentModel)]: {
          type: 'select',
          options: PIGMENT_MODELS.slice()
            .reverse()
            .map(model => ({ value: model, label: PIGMENT_MODEL_LABELS[model].label })),
          default: pigmentModel,
        },
        ...(has(PATH.sparkle) && { [leaf(PATH.sparkle)]: (options.sparkle ?? 'off') !== 'off' }),
      },
    }),
  };

  const config = simple ? simpleDialConfig(fullConfig) : fullConfig;
  const advanced = advancedDialCount(fullConfig) + extraAdvanced;
  const updateLighting = (patch: Partial<LightingSettings>) => {
    if (patch.preset && onFxMood && fxMood() !== null) applyFxMood({ setFxMood: onFxMood }, null);
    const next = { ...settings, ...patch };
    rememberLighting(next);
    patchOptions({
      lighting: next.preset,
      kelvin: next.kelvin,
      exposureEV: next.exposureEV,
      toneMapping: next.toneMapping,
      ambientOcclusion: next.ambientOcclusion,
    });
  };
  const dial = useDialKitController('Réglages de rendu', config, {
    onAction: path => {
      if (path === PATH.reset) updateLighting({ kelvin: preset.kelvin, exposureEV: 0 });
      if (path === PATH.guide) setGuideOpen(true);
      if (ready && LASH_RESETS.has(path)) {
        const row = LASH_RESETS.get(path)!;
        const next = { ...eyelashes, [row]: { ...eyelashes[row], ...DEFAULT_EYELASH_ROW } };
        rememberEyelashes(next);
        patchOptions({ eyelashes: next });
      }
      if (path === PATH.faceLipsPlay) playLips?.();
      if (ready && path === JEWELRY_PATH.reset) {
        const next = jewelrySettings({ ...jewelry, slots: {} });
        rememberJewelry(next);
        patchOptions({ jewelry: next });
      }
      if (ready && path === PATH.hairReset) {
        const defaults = hairAppearance();
        rememberHairAppearance(defaults.density, defaults.roughness);
        // La couleur revient au préréglage de la teinte choisie, sans coloration ni variation modifiée.
        const color = hairColorSettings(null, hairTint);
        rememberHairColor(color);
        rememberHairFibres(1);
        rememberHairFibreMode('full');
        patchOptions({
          hairDensity: defaults.density,
          hairRoughness: defaults.roughness,
          hairFibres: 1,
          hairFibreMode: 'full',
          hairColor: color,
        });
      }
      if (ready && (path === PATH.vitiligoShuffle || path === PATH.vitiligoReset)) {
        const next: VitiligoSettings =
          path === PATH.vitiligoReset
            ? { ...DEFAULT_VITILIGO, enabled: true }
            : { ...vitiligo, seed: (vitiligo.seed + 1) % (VITILIGO.maxSeed + 1) };
        rememberVitiligo(next);
        patchOptions({ vitiligo: next });
      }
      if (!ready || (path !== PATH.freckleShuffle && path !== PATH.freckleReset)) return;
      const next =
        path === PATH.freckleReset
          ? { ...DEFAULT_FRECKLES }
          : { ...freckles, seed: (freckles.seed + 1) % (FRECKLES.maxSeed + 1) };
      rememberFreckles(next);
      patchOptions({ freckles: next });
    },
  });

  // DialKit keeps its own values: reconcile them with the studio in both directions.
  // `synced` is the studio state last mirrored in the panel; `pending` holds user edits not yet reported back.
  // DialKit écrit « Off / On » en dur (bilan UX du 8 décembre) : le texte des boutons devient « Non / Oui », pour
  // l'écran comme pour les lecteurs d'écran. Plus de libellé CSS en `::after`, qui doublait le texte en plein écran.
  // DialKit ne réécrit jamais ce texte (libellés constants), et seul l'ajout de nœuds est observé.
  const dialsRoot = useRef<HTMLDivElement>(null);
  // Une étape sans réglage ne rend pas le panneau : l'observateur se rebranche quand il réapparaît.
  const empty = groups?.length === 0;
  useEffect(() => {
    const root = dialsRoot.current;
    if (empty || !root) return;
    const relabel = () => {
      for (const button of root.querySelectorAll('.dialkit-segmented-button')) {
        const text = button.firstChild;
        if (text?.nodeType !== Node.TEXT_NODE) continue;
        if (text.nodeValue === 'Off') text.nodeValue = 'Non';
        else if (text.nodeValue === 'On') text.nodeValue = 'Oui';
      }
    };
    relabel();
    const observer = new MutationObserver(relabel);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [empty]);
  const synced = useRef(current),
    pending = useRef(new Map<string, Value>());
  const currentKey = JSON.stringify(current);
  useEffect(() => {
    const previous = synced.current,
      toPanel: Record<string, Value> = {};
    const lighting: Partial<LightingSettings> = {},
      patch: Partial<StudioOptions> = {};
    const frecklePatch: Partial<FreckleSettings> = {};
    const vitiligoPatch: Partial<VitiligoSettings> = {};
    const lashPatch: Partial<EyelashSettings> = {};
    const facePatch: Partial<FaceMotionSettings> = {};
    const colorPatch: Partial<HairColorSettings> = {};
    for (const [path, value] of Object.entries(current)) {
      const shown = read(dial.values, path);
      if (value !== previous[path]) {
        // The studio changed (preset defaults, restored state, availability): it wins over the panel.
        pending.current.delete(path);
        if (shown !== undefined && normalize(path, shown) !== value) toPanel[path] = value;
        continue;
      }
      if (shown === undefined) continue;
      const edited = normalize(path, shown);
      if (edited === value) {
        pending.current.delete(path);
        continue;
      }
      if (pending.current.get(path) === edited) continue;
      if (!ready && GUARDED.has(path)) {
        toPanel[path] = value;
        continue;
      }
      pending.current.set(path, edited);
      if (path === PATH.hairMotion) {
        rememberHairMotion(edited === true);
        patch.hairMotion = edited === true;
      } else if (path === JEWELRY_PATH.motion) {
        rememberJewelryMotion(edited === true);
        patch.jewelryMotion = edited === true;
      } else if (path === JEWELRY_PATH.nacre)
        rememberPearlLuster((patch.pearlLuster = edited === true ? 'pearl-luster-v1' : 'off'));
      else if (path === PATH.faceMotion) facePatch.enabled = edited === true;
      else if (path === PATH.faceSalonTalk) {
        facePatch.salonTalk = edited === true;
        rememberSalonTalk(edited === true);
      } else if (path === PATH.faceContact) facePatch.eyeContact = edited === true;
      else if (path === PATH.faceIntensity && typeof edited === 'number' && Number.isFinite(edited))
        facePatch.intensity = edited / 100;
      else if (path === PATH.faceEyes) facePatch.eyeSteps = edited === true;
      else if (path === PATH.faceLips) facePatch.lipFinish = edited === true;
      else if (path === PATH.hairShading && isHairShadingModel(edited)) {
        rememberHairShading(edited);
        patch.hairShading = edited;
      } else if (path === PATH.hairTint && isHairTint(edited)) {
        rememberHairTint(edited);
        patch.hairTint = edited;
        // Un préréglage remplace mélanine et rousseur ; coloration et variations restent.
        Object.assign(colorPatch, hairColorForTint(hairColorSettings({ ...hairColor, ...colorPatch }), edited));
      } else if (HAIR_COLOR_FIELDS.has(path) && typeof edited === 'number' && Number.isFinite(edited)) {
        colorPatch.tint ??= hairTint;
        colorPatch[HAIR_COLOR_FIELDS.get(path)!] = edited / 100;
      } else if (HAIR_ROOT_FIELDS.has(path) && typeof edited === 'number' && Number.isFinite(edited)) {
        colorPatch[HAIR_ROOT_FIELDS.get(path)!] = edited;
      } else if (path === PATH.hairRootTint && isHairTint(edited)) {
        colorPatch.rootTint = edited;
      } else if (path === PATH.hairDye && eyelashPickerColor(edited)) colorPatch.dye = eyelashPickerColor(edited)!;
      else if (path === PATH.hairDensity) patch.hairDensity = hairAppearance(Number(edited) / 100).density;
      else if (path === PATH.hairFibres) {
        patch.hairFibres = fibreAmount(Number(edited) / 100);
        rememberHairFibres(patch.hairFibres);
      } else if (path === PATH.hairRender && isHairRender(edited)) {
        patch.hairRender = edited;
        rememberHairRender(edited);
      } else if (path === PATH.hairFibreMode && isHairFibreMode(edited)) {
        patch.hairFibreMode = edited;
        rememberHairFibreMode(edited);
      } else if (path === PATH.hairRoughness)
        patch.hairRoughness = hairAppearance(undefined, Number(edited) / 100).roughness;
      else if (path === PATH.preset && isLightingPreset(edited))
        Object.assign(lighting, { preset: edited, kelvin: lightingPreset(edited).kelvin, exposureEV: 0 });
      // A new ambiance resets its own temperature and exposure.
      else if (path === PATH.kelvin && !('preset' in lighting)) lighting.kelvin = Number(edited);
      else if (path === PATH.exposureEV && !('preset' in lighting)) lighting.exposureEV = Number(edited);
      else if (path === PATH.toneMapping && isToneMapping(edited)) lighting.toneMapping = edited;
      else if (path === PATH.ambientOcclusion) lighting.ambientOcclusion = edited === true;
      else if (path === PATH.skinDetails) patch.skinDetails = edited === true;
      else if (path === PATH.skinShading) {
        rememberSkinShading(edited === true);
        patch.skinShading = edited === true;
      } else if (path === PATH.vitiligo) vitiligoPatch.enabled = edited === true;
      else if (VITILIGO_FIELDS.has(path) && typeof edited === 'number' && Number.isFinite(edited))
        vitiligoPatch[VITILIGO_FIELDS.get(path)!] = edited / 100;
      else if (path === PATH.graphics && isGraphicsLevel(edited)) {
        rememberGraphics(edited);
        patch.graphics = edited;
      } else if (path === PATH.studioGlass && typeof edited === 'boolean') {
        const model = edited ? STUDIO_GLASS_MODEL : 'off';
        rememberStudioGlass(model);
        patch.studioGlass = model;
      } else if (path === PATH.solidUi && typeof edited === 'boolean') {
        onSolidUiPreference?.(edited);
      } else if (path === PATH.zoneOutlines && isZoneOutlineMode(edited)) {
        rememberZoneOutlines(edited);
        patch.zoneOutlines = edited;
      } else if (path === PATH.freckles) frecklePatch.enabled = edited === true;
      else if (path === PATH.freckleTint && isFreckleTint(edited)) frecklePatch.tint = edited;
      else if (FRECKLE_FIELDS.has(path) && typeof edited === 'number' && Number.isFinite(edited))
        frecklePatch[FRECKLE_FIELDS.get(path)!] = edited / 100;
      else if (path === PATH.eyeColor && isEyeColor(edited)) {
        rememberEyeColor(edited);
        patch.eyeColor = edited;
      } else if (path === PATH.eyeHeterochromia && typeof edited === 'boolean') {
        const nextRight = edited ? (eyeColor === 'blue' ? 'green' : 'blue') : null;
        rememberEyeColorRight(nextRight);
        patch.eyeColorRight = nextRight;
      } else if (path === PATH.eyeColorRight && isEyeColor(edited)) {
        rememberEyeColorRight(edited);
        patch.eyeColorRight = edited;
      } else if (path === PATH.eyeShading) {
        rememberEyeShading(edited === true);
        patch.eyeShading = edited === true;
      } else if (path === PATH.hairBreeze && typeof edited === 'boolean') {
        rememberHairBreeze((patch.hairBreeze = edited ? 'hair-breeze-v1' : 'off'));
      } else if (path === PATH.hairDepth && typeof edited === 'boolean') {
        rememberHairDepth((patch.hairDepth = edited ? 'hair-depth-v1' : 'off'));
      } else if (path === PATH.eyePupil && typeof edited === 'boolean') {
        rememberEyePupil((patch.eyePupil = edited ? 'eye-pupil-v1' : 'off'));
      } else if (path === PATH.eyeCaustics && typeof edited === 'boolean') {
        rememberEyeCaustics((patch.eyeCaustics = edited ? 'eye-caustics-v1' : 'off'));
      } else if (path === PATH.skinSubsurface && typeof edited === 'boolean') {
        const model = edited ? SKIN_SSS_V2.model : 'skin-sss-v1';
        rememberSkinSubsurface(model);
        patch.skinSubsurface = model;
      } else if (path === PATH.skinVellus) {
        patch.skinVellus = rememberSkinVellus(Number(edited) / 100);
      } else if (path === PATH.skinWrinkles && typeof edited === 'boolean') {
        rememberSkinWrinkles((patch.skinWrinkles = edited ? 'skin-wrinkles-v1' : 'off'));
      } else if (path === PATH.lipMicrofold && typeof edited === 'boolean') {
        rememberLipMicrofold((patch.lipMicrofold = edited ? LIP_MICROFOLD.model : 'off'));
      } else if (path === PATH.skinSebum && typeof edited === 'boolean') {
        rememberSkinSebum((patch.skinSebum = edited ? SKIN_SEBUM_V2.model : 'off'));
      } else if (path === PATH.earLight && typeof edited === 'boolean') {
        rememberEarLight((patch.earLight = edited ? 'ear-light-v1' : 'off'));
      } else if (path === PATH.toothEnamel && typeof edited === 'boolean') {
        rememberToothEnamel((patch.toothEnamel = edited ? 'tooth-enamel-v1' : 'off'));
      } else if (path === PATH.powderGrain && typeof edited === 'boolean') {
        rememberPowderGrain((patch.powderGrain = edited ? POWDER_GRAIN.model : 'off'));
      } else if (path === PATH.lidFold && typeof edited === 'boolean') {
        rememberLidFold((patch.lidFold = edited ? LID_FOLD.model : 'off'));
      } else if (path === PATH.lashShadow && typeof edited === 'boolean') {
        rememberLashShadow((patch.lashShadow = edited ? LASH_SHADOW.model : 'off'));
      } else if (path === PATH.tshirt && typeof edited === 'boolean') {
        rememberTshirt((patch.tshirt = edited ? 'avatar-tshirt-v1' : 'off'));
      } else if (path === PATH.tearModel && typeof edited === 'boolean') {
        const model = edited ? TEAR_MENISCUS.model : 'tear-line-v1';
        rememberTearModel(model);
        patch.tearModel = model;
      } else if (LASH_STYLES.has(path) && isEyelashStyle(edited)) {
        const row = LASH_STYLES.get(path)!;
        lashPatch[row] = { ...eyelashes[row], ...lashPatch[row], style: edited };
      } else if (
        (LASH_COLORS.has(path) && (edited === 'custom' || EYELASH_COLORS.some(entry => entry.value === edited))) ||
        (LASH_SHADES.has(path) && eyelashPickerColor(edited))
      ) {
        const row = (LASH_COLORS.get(path) ?? LASH_SHADES.get(path))!;
        lashPatch[row] = {
          ...eyelashes[row],
          ...lashPatch[row],
          color: edited === 'custom' ? '#6b4fa8' : eyelashPickerColor(edited)!,
        };
      } else if (LASH_INTENSITIES.has(path) && typeof edited === 'number' && Number.isFinite(edited)) {
        const row = LASH_INTENSITIES.get(path)!;
        lashPatch[row] = { ...eyelashes[row], ...lashPatch[row], colorIntensity: edited / 100 };
      } else if (LASH_FIELDS.has(path) && typeof edited === 'number' && Number.isFinite(edited)) {
        const { row, key } = LASH_FIELDS.get(path)!;
        lashPatch[row] = { ...eyelashes[row], ...lashPatch[row], [key]: edited / 100 };
      } else if (path === PATH.brows && isBrowStyle(edited)) {
        rememberBrows(edited);
        patch.brows = edited;
      } else if (path === PATH.browTint && isBrowTint(edited)) {
        rememberBrowTint(edited);
        patch.browTint = edited;
      } else if (JEWELRY_PATHS.includes(path)) {
        const next = editJewelryDial(patch.jewelry ?? jewelry, path, edited);
        if (next) patch.jewelry = next;
        else {
          pending.current.delete(path);
          toPanel[path] = value;
        }
      } else if (path === PATH.pigmentModel && isPigmentModel(edited)) {
        rememberPigmentModel(edited);
        patch.pigmentModel = edited;
      } else if (path === PATH.sparkle && typeof edited === 'boolean') {
        const model = edited ? MAKEUP_SPARKLE.model : 'off';
        rememberSparkle(model);
        patch.sparkle = model;
      } else {
        pending.current.delete(path);
        toPanel[path] = value;
      }
    }
    synced.current = current;
    if (Object.keys(lashPatch).length) {
      patch.eyelashes = eyelashSettings({ ...eyelashes, ...lashPatch });
      rememberEyelashes(patch.eyelashes);
    }
    if (patch.jewelry) rememberJewelry(patch.jewelry);
    if (Object.keys(colorPatch).length) {
      patch.hairColor = hairColorSettings({ ...hairColor, ...colorPatch }, patch.hairTint ?? hairTint);
      rememberHairColor(patch.hairColor);
    }
    if (Object.keys(facePatch).length) {
      patch.faceMotion = faceMotionSettings({ ...face, ...facePatch });
      rememberFaceMotion(patch.faceMotion);
    }
    if (Object.keys(frecklePatch).length) {
      patch.freckles = freckleSettings({ ...freckles, ...frecklePatch });
      rememberFreckles(patch.freckles);
    }
    if (Object.keys(vitiligoPatch).length) {
      patch.vitiligo = vitiligoSettings({ ...vitiligo, ...vitiligoPatch });
      rememberVitiligo(patch.vitiligo);
    }
    if (Object.keys(lighting).length) updateLighting(lighting);
    if (patch.hairDensity !== undefined || patch.hairRoughness !== undefined)
      rememberHairAppearance(patch.hairDensity ?? hair.density, patch.hairRoughness ?? hair.roughness);
    if (Object.keys(patch).length) patchOptions(patch);
    if (Object.keys(toPanel).length) for (const [path, value] of Object.entries(toPanel)) dial.setValue(path, value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dial.values, currentKey, ready]);

  const notesTarget = useContext(GuideNotes);
  // Étape sans réglage (maquillage, Styles) : ni cadre DialKit vide ni bascule Simple / Avancé dans le tiroir.
  if (empty) return null;
  return (
    <>
      {detail && onDetail && advanced > 0 && (
        <div className="render-detail" role="group" aria-label="Niveau des réglages">
          <div className="render-detail-choices">
            {(
              [
                ['simple', 'Simple'],
                ['advanced', 'Avancé'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={detail === id} onClick={() => onDetail(id)}>
                {label}
              </button>
            ))}
          </div>
          <p className="microcopy">
            {simple
              ? `${advanced} réglage${advanced > 1 ? 's' : ''} expert${advanced > 1 ? 's' : ''} masqué${advanced > 1 ? 's' : ''} (modèles de comparaison, versions précédentes, réglages fins). Leurs valeurs restent appliquées.`
              : 'Tous les réglages, y compris les modèles de comparaison et les réglages fins.'}
          </p>
        </div>
      )}
      {metahuman && shows('Cheveux') && (
        <Suspense fallback={null}>
          <HairGallery
            ready={ready}
            style={hairStyle}
            shown={snapshot.hairShown}
            loading={snapshot.hairLoading}
            error={snapshot.hairError}
            onChange={style => patchOptions({ hairStyle: style })}
            onProbe={hairProbe}
            salon={hairSalon}
            hairRender={snapshot.hairRender}
            hairline={options.hairline}
            onHairline={next => {
              rememberHairline(next);
              const needsStrands =
                snapshot.hairRender === 'cards' &&
                (next.frontMm > 0 || next.leftTempleMm > 0 || next.rightTempleMm > 0 || next.density < 100);
              if (needsStrands) rememberHairRender('strands');
              patchOptions({
                hairline: next,
                ...(needsStrands ? { hairRender: 'strands' } : {}),
              });
            }}
          />
        </Suspense>
      )}
      {/* Le menu parent reçoit Échap depuis un bouton. DialKit garde les touches de saisie et de navigation. */}
      <div
        ref={dialsRoot}
        className="render-dials"
        hidden={!Object.keys(config).length}
        aria-busy={!ready}
        onKeyDown={event => {
          const escape =
            event.key === 'Escape' &&
            !event.defaultPrevented &&
            !event.nativeEvent.isComposing &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey;
          if (
            escape &&
            event.target instanceof HTMLButtonElement &&
            event.target === document.activeElement &&
            event.currentTarget.closest('.canvas-tools-layout.inspector-open')
          ) {
            if (!event.target.matches('.dialkit-select-trigger[aria-expanded="true"]')) return;
            // Le focus peut être encore sur le bouton pendant l’ouverture de la liste.
            event.preventDefault();
            event.target.click();
          }
          event.stopPropagation();
        }}
      >
        <DialRoot mode="inline" theme="light" productionEnabled />
        <span className="dialkit-appshot" style={NO_APPSHOT} aria-hidden="true" />
      </div>
      {notesTarget &&
        shows('Éclairage') &&
        createPortal(<LightingPreview preset={settings.preset} onOpen={() => setGuideOpen(true)} />, notesTarget)}
      {guideOpen && (
        <Suspense fallback={null}>
          <LightingGuide
            current={settings.preset}
            capturePreviews={captureLightingPreviews}
            onClose={() => setGuideOpen(false)}
            onChoose={id => updateLighting({ preset: id, kelvin: lightingPreset(id).kelvin, exposureEV: 0 })}
          />
        </Suspense>
      )}
      {shows('Sourcils') && snapshot.browLoading && (
        <p className="microcopy" role="status">
          Chargement des sourcils…
        </p>
      )}
      {shows('Sourcils') && snapshot.browError && (
        <p className="microcopy" role="status">
          Sourcils indisponibles : {snapshot.browError}
        </p>
      )}
      {shows('Bijoux') && snapshot.jewelryError && (
        <p className="microcopy" role="status">
          Bijoux : {snapshot.jewelryError}
        </p>
      )}
      {shows('Bijoux') && Object.values(jewelry.slots).includes('grab3d-drop') && (
        <p className="microcopy">
          Perle et pierre :{' '}
          <a href="https://grab3d.com/models/props/earrings/" target="_blank" rel="noreferrer">
            Grab3D
          </a>
          , CC0. Géométrie adaptée au visage.
        </p>
      )}
      {notesTarget &&
        createPortal(
          <>
            {shows('Éclairage') && (
              <p className="microcopy" id="lighting-hint">
                {mood === null
                  ? `Éclairage : ${preset.hint.charAt(0).toLocaleLowerCase('fr-FR') + preset.hint.slice(1)}.`
                  : `Ambiance de soirée « ${fxMoodAt(mood).label} » posée : elle remplace cet éclairage. En choisir un autre la retire.`}
              </p>
            )}
            {has(PATH.zoneOutlines) && (
              <p className="microcopy" id="zone-outlines-hint">
                Zones : {ZONE_OUTLINE_MODES.find(mode => mode.id === zoneOutlines)!.hint}. Affichage seulement, mémorisé
                sur cet appareil.
              </p>
            )}
            {has(PATH.graphics) && (
              <p className="microcopy" id="graphics-hint">
                Graphismes : {GRAPHICS_LEVELS.find(level => level.id === graphics)!.hint}. Vos autres réglages sont
                conservés.
              </p>
            )}
            {has(PATH.graphics) && graphics === 'auto' && (
              <p className="microcopy">
                Détail actuel : {['minimal', 'léger', 'équilibré', 'fin', 'maximal'][(snapshot.autoQuality ?? 5) - 1]}.
                Cible : 30 FPS
                <MeasuredFrameRate readings={readings} snapshot={snapshot} />.
              </p>
            )}
            {has(PATH.vitiligo) && vitiligo.enabled && (
              <p className="microcopy">
                Vitiligo : plages de peau dépigmentée, sous le maquillage. L’étendue les agrandit sans les déplacer ; la
                symétrie rapproche les deux côtés du visage. Rendu approché, mémorisé sur cet appareil.
              </p>
            )}
            {metahuman && shows('Taches de rousseur') && freckles.enabled && (
              <p className="microcopy">
                Taches ajoutées à la peau, sous le maquillage. L’étendue les prolonge vers le front et le bas des joues.
                Le choix est mémorisé sur cet appareil.
              </p>
            )}
            {metahuman && shows('Cils') && (
              <p className="microcopy">
                Les choix du haut et du bas sont indépendants. Intensité de la couleur : 0 % pour le natif, 100 % pour
                la teinte choisie. Les proportions à 100 % suivent le style ; courbure de 0 % (droits) à 200 %. Choix
                mémorisés sur cet appareil.
              </p>
            )}
            {has(PATH.faceMotion) && (
              <p className="microcopy">
                Visage vivant : clignements, regard et respiration, suspendus quand le pinceau approche. Le regard suit
                la caméra quand vous tournez autour du visage ; en Rotation, la tête l’accompagne un peu. Les yeux se
                ferment pour les fards, la base paupières et l’eyeliner ; le bouton œil à côté d’Annuler les force
                ouverts ou fermés partout. La moue est visuelle et ne déplace pas le maquillage.
              </p>
            )}
            {has(PATH.lidFold) && (
              <p className="microcopy">
                Paupières dépliées : l’ombre du pli s’efface quand l’œil se ferme. Sans effet sur Asha, Vivian et Zuri.
              </p>
            )}
            {shows('Bijoux') && snapshot.jewelryCount > 0 && (
              <p className="microcopy">
                Bijoux mémorisés sur cet appareil. Gauche et droite sont celles du personnage.
              </p>
            )}

            {shows('Bijoux') && nacre && (
              <p className="microcopy">
                Nacre des perles : corps crème, reflets roses et verts. Sur « Chaîne et perle », « Perle et pierre » et
                les perles posées sur la peau.
              </p>
            )}
            {shows('Bijoux') && Object.values(jewelry.slots).some(style => style.startsWith('atelier-')) && (
              <p className="microcopy">
                Bijoux d’atelier : créations Blender de Makeup Lab 3D, d’après des références photo. Le métal et la
                taille se règlent séparément pour chaque bijou.
              </p>
            )}
            {has(PATH.pigmentModel) && (
              <p className="microcopy" id="pigment-model-hint">
                Pigments : {PIGMENT_MODEL_LABELS[pigmentModel].hint}
              </p>
            )}
            {has(PATH.sparkle) && (options.sparkle ?? 'off') !== 'off' && (
              <p className="microcopy">
                Paillettes et nacres : reflets ponctuels des fards cuivre, or rose, bronze et ivoire, et nacre fine des
                highlighters. Ils scintillent quand la lumière ou la caméra bougent. Rendu approché, mémorisé sur cet
                appareil.
              </p>
            )}
            {has(PATH.hairRender) && snapshot.hairRender !== 'cards' && (
              <p className="microcopy">
                {snapshot.hairRender === 'missing'
                  ? 'Cette coupe n’a pas de vraies mèches : elle reste en cartes.'
                  : 'Vraies mèches : rendu à l’essai, plus lourd à charger. Les bijoux ne les écartent pas.'}
              </p>
            )}
            {has(PATH.hairDensity) && (
              <p className="microcopy">
                Cheveux : 100 % retrouve la densité de la coupe.
                {has(PATH.hairRoughness) && ' Une douceur élevée élargit les reflets.'}
              </p>
            )}
            {has(PATH.hairMelanin) && (
              <p className="microcopy">
                Couleur des cheveux comme dans Blender : la mélanine fonce, la rousseur réchauffe, la coloration teint
                par-dessus et se voit peu sur des cheveux foncés, comme en réalité. Une teinte choisie remplace mélanine
                et rousseur. Les racines gardent leur propre couleur, sans coloration ; à 0 mm, elles suivent les
                longueurs.
              </p>
            )}
            {has(PATH.hairFibres) && (
              <p className="microcopy">
                Fibres en volume : leur nombre s’adapte au zoom pour préserver la fluidité. À 0 %, seules les cartes
                restent visibles.
              </p>
            )}
          </>,
          notesTarget,
        )}
    </>
  );
}
