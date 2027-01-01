import { LID_FOLD, type LidFoldModel } from './lid-fold';
import {
  LASH_SHADOW,
  LIP_MICROFOLD,
  POWDER_GRAIN,
  SKIN_SEBUM,
  SKIN_SEBUM_V2,
  SKIN_SSS_V2,
  type LashShadowModel,
  type LipMicrofoldModel,
  type PowderGrainModel,
  type SkinSebumModel,
  type SkinSubsurfaceModel,
} from './skin-shading';
import { TEAR_MENISCUS, type TearModel } from './eye-surround';
import { MAKEUP_SPARKLE, type SparkleModel } from '../../../packages/paint-engine/src/sparkle';
import type { TshirtModel } from './avatar-tshirt';
import { isPigmentModel, type PigmentModel } from '../../../packages/paint-engine/src/optics';
import { isHairRender, type HairRender } from './avatar-hair';
import { HAIRLINE_DEFAULTS, normalizeHairlineSettings, type HairlineSettings } from './hairline-recession';
import { isHairShadingModel, isHairTint, type HairShadingModel, type HairTint } from './hair-shading';
import { hairAppearance } from './hair-appearance';
import { hairColorSettings, type HairColorSettings } from './hair-color';
import { fibreAmount, isHairFibreMode, type HairFibreMode } from './hair-fibres';
import { isEyeColor, type EyeColorId } from './eye-color';
import { freckleSettings, type FreckleSettings } from './freckles';
import { eyelashSettings, type EyelashSettings } from './eyelash-styles';
import { vitiligoSettings, type VitiligoSettings } from './vitiligo';
import {
  readChoice,
  readJSONPreference,
  readPreference,
  writeJSONPreference,
  writePreference,
} from './preference-store';

const EYELASHES_KEY = 'makeup-lab.eyelashes.v1';
export function preferredEyelashes(): EyelashSettings {
  return readJSONPreference(
    EYELASHES_KEY,
    saved => eyelashSettings(saved as Parameters<typeof eyelashSettings>[0]),
    () => eyelashSettings(),
  );
}
export function rememberEyelashes(settings: EyelashSettings) {
  writeJSONPreference(EYELASHES_KEY, eyelashSettings(settings));
}

const FRECKLES_KEY = 'makeup-lab.freckles.v1';
export function preferredFreckles(): FreckleSettings {
  return readJSONPreference(
    FRECKLES_KEY,
    saved => freckleSettings(saved as Parameters<typeof freckleSettings>[0]),
    () => freckleSettings(),
  );
}
export function rememberFreckles(settings: FreckleSettings) {
  writeJSONPreference(FRECKLES_KEY, freckleSettings(settings));
}

const VITILIGO_KEY = 'makeup-lab.vitiligo.v1';
export function preferredVitiligo(): VitiligoSettings {
  return readJSONPreference(
    VITILIGO_KEY,
    saved => vitiligoSettings(saved as Parameters<typeof vitiligoSettings>[0]),
    () => vitiligoSettings(),
  );
}
export function rememberVitiligo(settings: VitiligoSettings) {
  writeJSONPreference(VITILIGO_KEY, vitiligoSettings(settings));
}

const STORAGE_KEY = 'makeup-lab.pigments.v1';
export const PIGMENT_MODEL_LABELS: Record<PigmentModel, { label: string; hint: string }> = {
  'pigment-km-v1': {
    label: 'Mélange · Kubelka-Munk',
    hint: 'Les produits superposés mélangent leurs pigments. Non calibré.',
  },
  alpha: { label: 'Superposition · historique', hint: 'Chaque produit recouvre le précédent par transparence.' },
};
/** Rendering choice per viewer, like the lighting: never part of a look or a project. */
export function preferredPigmentModel(): PigmentModel {
  return readChoice(STORAGE_KEY, isPigmentModel, 'pigment-km-v1');
}
export function rememberPigmentModel(model: PigmentModel) {
  writePreference(STORAGE_KEY, model);
}

const SPARKLE_KEY = 'makeup-lab.sparkle.v1';
/** makeup-sparkle-v1 désactivé par défaut : sans préférence, le rendu reste l'historique. Hors look et projet. */
export function preferredSparkle(): SparkleModel {
  return readPreference(SPARKLE_KEY) === MAKEUP_SPARKLE.model ? MAKEUP_SPARKLE.model : 'off';
}
export function rememberSparkle(model: SparkleModel) {
  writePreference(SPARKLE_KEY, model);
}

const SSS_KEY = 'makeup-lab.skin-sss.v1',
  TEAR_KEY = 'makeup-lab.tear-meniscus.v1';
/** skin-sss-v2 désactivé par défaut : sans préférence, la diffusion reste celle de skin-shading-v1. Hors look et projet. */
export function preferredSkinSubsurface(): SkinSubsurfaceModel {
  return readPreference(SSS_KEY) === SKIN_SSS_V2.model ? SKIN_SSS_V2.model : 'skin-sss-v1';
}
export function rememberSkinSubsurface(model: SkinSubsurfaceModel) {
  writePreference(SSS_KEY, model);
}
/** Le studio propose le ménisque en première ouverture et respecte la bande humide mémorisée. */
export function preferredTearModel(): TearModel {
  return readPreference(TEAR_KEY) === 'tear-line-v1' ? 'tear-line-v1' : TEAR_MENISCUS.model;
}
export function rememberTearModel(model: TearModel) {
  writePreference(TEAR_KEY, model);
}

const TSHIRT_KEY = 'makeup-lab.tshirt.v1';
/** Le studio habille le buste à la première ouverture ; un choix « sans » est respecté. Hors look et projet. */
export function preferredTshirt(): TshirtModel {
  return readPreference(TSHIRT_KEY) === 'off' ? 'off' : 'avatar-tshirt-v1';
}
export function rememberTshirt(model: TshirtModel) {
  writePreference(TSHIRT_KEY, model);
}

const SKIN_KEY = 'makeup-lab.skin-shading.v1';
/** skin-shading-v1 on by default; remembered per viewer like the other rendering choices. */
export function preferredSkinShading(): boolean {
  return readPreference(SKIN_KEY) !== 'off';
}
export function rememberSkinShading(enabled: boolean) {
  writePreference(SKIN_KEY, enabled ? 'on' : 'off');
}

const EYE_KEY = 'makeup-lab.eye-shading.v1';
/** eye-shading-v1 on by default; remembered per viewer like the other rendering choices. */
export function preferredEyeShading(): boolean {
  return readPreference(EYE_KEY) !== 'off';
}
export function rememberEyeShading(enabled: boolean) {
  writePreference(EYE_KEY, enabled ? 'on' : 'off');
}

const EYE_COLOR_KEY = 'makeup-lab.eye-color.v1',
  EYE_COLOR_RIGHT_KEY = 'makeup-lab.eye-color-right.v1';
/** eye-color-v3, blue by default; the stored colour ID keeps the v1 preference format. */
export function preferredEyeColor(): EyeColorId {
  return readChoice(EYE_COLOR_KEY, isEyeColor, 'blue');
}
export function rememberEyeColor(color: EyeColorId) {
  writePreference(EYE_COLOR_KEY, color);
}
/** Hétérochromie (lot 33) : absent ou `same` = même couleur que l'œil gauche (100 % rétrocompatible). */
export function preferredEyeColorRight(): EyeColorId | null {
  const saved = readPreference(EYE_COLOR_RIGHT_KEY);
  return isEyeColor(saved) ? saved : null;
}
export function rememberEyeColorRight(color: EyeColorId | null) {
  writePreference(EYE_COLOR_RIGHT_KEY, color ?? 'same');
}

const SKIN_VELLUS_KEY = 'makeup-lab.skin-vellus.v1';
const vellusAmount = (value: number) => (value > 0 ? Math.min(1, value) : 0);
/** skin-vellus-v1 : quantité de duvet en pourcentage, éteint par défaut. Hors look et projet. */
export const preferredSkinVellus = () => vellusAmount(Number(readPreference(SKIN_VELLUS_KEY)) / 100);
export function rememberSkinVellus(amount: number) {
  const kept = vellusAmount(amount);
  writePreference(SKIN_VELLUS_KEY, String(Math.round(kept * 100)));
  return kept;
}

const LIP_MICROFOLD_KEY = 'makeup-lab.lip-microfold.v1',
  SKIN_SEBUM_KEY = 'makeup-lab.skin-sebum.v1',
  SKIN_WRINKLES_KEY = 'makeup-lab.skin-wrinkles.v1',
  EYE_CAUSTICS_KEY = 'makeup-lab.eye-caustics.v1',
  EYE_PUPIL_KEY = 'makeup-lab.eye-pupil.v1',
  HAIR_BREEZE_KEY = 'makeup-lab.hair-breeze.v1',
  HAIR_DEPTH_KEY = 'makeup-lab.hair-depth.v1',
  EAR_LIGHT_KEY = 'makeup-lab.ear-light.v1',
  TOOTH_ENAMEL_KEY = 'makeup-lab.tooth-enamel.v1',
  PEARL_LUSTER_KEY = 'makeup-lab.pearl-luster.v1',
  POWDER_GRAIN_KEY = 'makeup-lab.powder-grain.v1',
  LASH_SHADOW_KEY = 'makeup-lab.lash-shadow.v1',
  LID_FOLD_KEY = 'makeup-lab.lid-fold.v1',
  FACE_SHADOW_KEY = 'makeup-lab.face-shadow.v1';
const readToggle = <T extends string>(key: string, ...models: T[]): 'off' | T =>
  models.find(model => model === readPreference(key)) ?? 'off';
/** Options macro lot 33, toutes désactivées par défaut pour garder 0/255 au démarrage. Hors look et projet. */
export const preferredLipMicrofold = (): LipMicrofoldModel => readToggle(LIP_MICROFOLD_KEY, LIP_MICROFOLD.model);
export const rememberLipMicrofold = (model: LipMicrofoldModel) => writePreference(LIP_MICROFOLD_KEY, model);
export const preferredSkinSebum = (): SkinSebumModel =>
  readToggle<Exclude<SkinSebumModel, 'off'>>(SKIN_SEBUM_KEY, SKIN_SEBUM.model, SKIN_SEBUM_V2.model);
export const rememberSkinSebum = (model: SkinSebumModel) => writePreference(SKIN_SEBUM_KEY, model);
/** skin-wrinkles-v1 (OP-22) : plis et rougeurs d'expression d'Epic ; chargé à la demande, éteint par défaut. */
export const preferredSkinWrinkles = (): 'off' | 'skin-wrinkles-v1' =>
  readToggle(SKIN_WRINKLES_KEY, 'skin-wrinkles-v1');
export const rememberSkinWrinkles = (model: 'off' | 'skin-wrinkles-v1') => writePreference(SKIN_WRINKLES_KEY, model);
/** eye-caustics-v1 : caustiques de la cornée sur l'iris ; chargé à la demande, éteint par défaut. */
export const preferredEyeCaustics = (): 'off' | 'eye-caustics-v1' => readToggle(EYE_CAUSTICS_KEY, 'eye-caustics-v1');
export const rememberEyeCaustics = (model: 'off' | 'eye-caustics-v1') => writePreference(EYE_CAUSTICS_KEY, model);
/** eye-pupil-v1 (OP-34) : pupilles sensibles à la lumière ; chargé à la demande, éteint par défaut. */
export const preferredEyePupil = (): 'off' | 'eye-pupil-v1' => readToggle(EYE_PUPIL_KEY, 'eye-pupil-v1');
export const rememberEyePupil = (model: 'off' | 'eye-pupil-v1') => writePreference(EYE_PUPIL_KEY, model);
/** ear-light-v1 (OP-35) : oreilles à contre-jour ; chargé à la demande, éteint par défaut. */
export const preferredEarLight = (): 'off' | 'ear-light-v1' => readToggle(EAR_LIGHT_KEY, 'ear-light-v1');
export const rememberEarLight = (model: 'off' | 'ear-light-v1') => writePreference(EAR_LIGHT_KEY, model);
/** tooth-enamel-v1 (OP-36) : émail des dents ; chargé à la demande, éteint par défaut. */
export const preferredToothEnamel = (): 'off' | 'tooth-enamel-v1' => readToggle(TOOTH_ENAMEL_KEY, 'tooth-enamel-v1');
export const rememberToothEnamel = (model: 'off' | 'tooth-enamel-v1') => writePreference(TOOTH_ENAMEL_KEY, model);
/** hair-breeze-v1 : courant d'air dans les cheveux ; chargé à la demande, éteint par défaut. */
export const preferredHairBreeze = (): 'off' | 'hair-breeze-v1' => readToggle(HAIR_BREEZE_KEY, 'hair-breeze-v1');
export const rememberHairBreeze = (model: 'off' | 'hair-breeze-v1') => writePreference(HAIR_BREEZE_KEY, model);
/** hair-depth-v1 : creux entre les vraies mèches ; allumée tant qu'elle n'a pas été éteinte. */
export const preferredHairDepth = (): 'off' | 'hair-depth-v1' =>
  readPreference(HAIR_DEPTH_KEY) === 'off' ? 'off' : 'hair-depth-v1';
export const rememberHairDepth = (model: 'off' | 'hair-depth-v1') => writePreference(HAIR_DEPTH_KEY, model);
/** pearl-luster-v1 (OP-22) : nacre des perles ; chargée à la demande, éteinte par défaut. */
export const preferredPearlLuster = (): 'off' | 'pearl-luster-v1' => readToggle(PEARL_LUSTER_KEY, 'pearl-luster-v1');
export const rememberPearlLuster = (model: 'off' | 'pearl-luster-v1') => writePreference(PEARL_LUSTER_KEY, model);
export const preferredLashShadow = (): LashShadowModel => readToggle(LASH_SHADOW_KEY, LASH_SHADOW.model);
export const rememberLashShadow = (model: LashShadowModel) => writePreference(LASH_SHADOW_KEY, model);
/** powder-grain-v1 (OP-33) : poudre sur le grain de peau, éteint par défaut. */
export const preferredPowderGrain = (): PowderGrainModel => readToggle(POWDER_GRAIN_KEY, POWDER_GRAIN.model);
export const rememberPowderGrain = (model: PowderGrainModel) => writePreference(POWDER_GRAIN_KEY, model);
export const preferredLidFold = (): LidFoldModel => readToggle(LID_FOLD_KEY, LID_FOLD.model);
export const rememberLidFold = (model: LidFoldModel) => writePreference(LID_FOLD_KEY, model);
/** face-shadow-v1 (OP-29) : le filtre d'ombre n'est chargé que si l'option est active. */
export const preferredFaceShadow = () => readToggle(FACE_SHADOW_KEY, 'face-shadow-v1');
export const rememberFaceShadow = (on: boolean) => writePreference(FACE_SHADOW_KEY, on ? 'face-shadow-v1' : 'off');

const HAIR_SHADING_KEY = 'makeup-lab.hair-shading.v1',
  HAIR_TINT_KEY = 'makeup-lab.hair-tint.v1';
export const HAIR_SHADING_LABELS: Record<HairShadingModel, { label: string; hint: string }> = {
  'hair-shading-v17': {
    label: 'Fibres · contre-jour tempéré',
    hint: 'Optique soyeuse, avec une transmission à contre-jour atténuée par l’épaisseur de la chevelure : la couleur reste fidèle vue de dos. Approximation non calibrée.',
  },
  'hair-shading-v16': {
    label: 'Fibres · optique soyeuse',
    hint: 'Fondu racine doux, halo contre-jour sur les pointes fines, micro-variation par mèche et anti-aliasing en rotation. Approximation non calibrée.',
  },
  'hair-shading-v15': {
    label: 'Fibres · lisière naturelle',
    hint: 'Ombres lisses et reflets continus, avec de courts cheveux fins à la lisière du front et des tempes. Approximation non calibrée.',
  },
  'hair-shading-v14': {
    label: 'Fibres · ombres lisses',
    hint: 'Reflets continus et couleur réglable, sans points noirs dans la masse, frisottis plus rares et racines moins sombres. Approximation non calibrée.',
  },
  'hair-shading-v13': {
    label: 'Fibres · reflets continus',
    hint: 'Reflets lissés d’une mèche à l’autre et couleur réglable par mélanine, rousseur et coloration. Approximation non calibrée.',
  },
  'hair-shading-v12': {
    label: 'Fibres · reflets doux',
    hint: 'Mèches naturelles et reflets plus larges, avec des points brillants atténués.',
  },
  'hair-shading-v11': {
    label: 'Fibres · mèches naturelles',
    hint: 'Lumière volumique, reflets interrompus par les mèches, pigmentation inégale et pointes usées. Approximation non calibrée.',
  },
  'hair-shading-v10': {
    label: 'Fibres · lumière volumique',
    hint: 'Lumière de l’environnement par reflets et transmission, occlusion dans la masse et double diffusion des fibres. Approximation non calibrée.',
  },
  'hair-shading-v9': {
    label: 'Fibres · volume renforcé',
    hint: 'Couverture renforcée des mèches vues de dessous, avec stabilisation de la caméra.',
  },
  'hair-shading-v8': {
    label: 'Fibres · volume stable',
    hint: 'Couverture des mèches vues de dessous, avec stabilisation des rotations et des zooms.',
  },
  'hair-shading-v7': {
    label: 'Fibres · caméra stable',
    hint: 'Stabilisation pendant les rotations, les zooms et les mouvements des cheveux.',
  },
  'hair-shading-v6': {
    label: 'Fibres · animation stable',
    hint: 'Stabilisation des cheveux animés et ombres optimisées pour les gros plans.',
  },
  'hair-shading-v5': {
    label: 'Fibres · gros plans',
    hint: 'Mèches fines, gros plans stables et densité progressive au zoom.',
  },
  'hair-shading-v4': {
    label: 'Fibres · rendu stable',
    hint: 'Mèches fines, transparence stable et reflets filtrés pendant les mouvements.',
  },
  'hair-shading-v3': {
    label: 'Fibres · densité réglable',
    hint: 'Mèches fines, racines, densité et reflets réglables.',
  },
  'hair-shading-v2': {
    label: 'Fibres · cuir chevelu',
    hint: 'Fibres Marschner, couverture sous-pixel des mèches fines, racines et occlusion sur la peau sous les cheveux. Approximation non calibrée.',
  },
  'hair-shading-v1': {
    label: 'Fibres · Marschner',
    hint: 'Reflets R/TT/TRT, mélanine, diffusion dans la masse et ombres douces. Approximation non calibrée.',
  },
  'epic-hair-cards-v1': {
    label: 'Cartes · historique',
    hint: 'Reflet anisotrope approché et ombre binaire, pour comparaison.',
  },
};
/** v8 adopte le renfort local ; une comparaison choisie dans la préférence v5
 * reste explicite. Les anciennes entrées sont lues sans être effacées ni réécrites. */
const HAIR_SHADING_CURRENT_KEY = 'makeup-lab.hair-shading.v13';
const LEGACY_HAIR_SHADING: readonly (readonly [string, ...HairShadingModel[]])[] = [
  ['makeup-lab.hair-shading.v12', 'hair-shading-v16'],
  ['makeup-lab.hair-shading.v11', 'hair-shading-v15'],
  ['makeup-lab.hair-shading.v10', 'hair-shading-v14'],
  ['makeup-lab.hair-shading.v9', 'hair-shading-v13'],
  ['makeup-lab.hair-shading.v8', 'hair-shading-v12'],
  ['makeup-lab.hair-shading.v7', 'hair-shading-v11'],
  ['makeup-lab.hair-shading.v6', 'hair-shading-v10'],
  ['makeup-lab.hair-shading.v5', 'hair-shading-v9'],
  ['makeup-lab.hair-shading.v4', 'hair-shading-v8'],
  ['makeup-lab.hair-shading.v3', 'hair-shading-v7'],
  ['makeup-lab.hair-shading.v2', 'hair-shading-v6'],
  [HAIR_SHADING_KEY, 'hair-shading-v4', 'hair-shading-v5'],
];
/** v17 : les anciens défauts (v16 sous v12, v15 sous v11…) adoptent le contre-jour tempéré sans réécriture ; les comparaisons explicites restent. */
export function preferredHairShading(): HairShadingModel {
  const current = readPreference(HAIR_SHADING_CURRENT_KEY);
  if (isHairShadingModel(current)) return current;
  for (const [key, ...upgraded] of LEGACY_HAIR_SHADING) {
    const saved = readPreference(key);
    if (isHairShadingModel(saved)) return upgraded.includes(saved) ? 'hair-shading-v17' : saved;
  }
  return 'hair-shading-v17';
}
export function rememberHairShading(model: HairShadingModel) {
  writePreference(HAIR_SHADING_CURRENT_KEY, model);
}
export function preferredHairTint(): HairTint {
  return readChoice(HAIR_TINT_KEY, isHairTint, 'brown');
}
export function rememberHairTint(tint: HairTint) {
  writePreference(HAIR_TINT_KEY, tint);
}

const HAIR_COLOR_KEY = 'makeup-lab.hair-color.v1';
/** hair-color-v1, hors look et projet ; une entrée absente ou corrompue reprend le préréglage de la teinte. */
export function preferredHairColor(tint: HairTint = preferredHairTint()): HairColorSettings {
  // Entrée absente ou corrompue : valeurs du préréglage.
  return readJSONPreference(
    HAIR_COLOR_KEY,
    saved => hairColorSettings(saved && typeof saved === 'object' ? (saved as Partial<HairColorSettings>) : null, tint),
    () => hairColorSettings(null, tint),
  );
}
export function rememberHairColor(settings: HairColorSettings) {
  writePreference(HAIR_COLOR_KEY, JSON.stringify(hairColorSettings(settings)));
}

const HAIR_APPEARANCE_KEY = 'makeup-lab.hair-appearance.v1';
const HAIR_FIBRES_KEY = 'makeup-lab.hair-fibres.v1';
const HAIR_FIBRE_MODE_KEY = 'makeup-lab.hair-fibres.v2';
export function preferredHairFibreMode(): HairFibreMode {
  return readChoice(HAIR_FIBRE_MODE_KEY, isHairFibreMode, 'full');
}
export function rememberHairFibreMode(mode: HairFibreMode) {
  writePreference(HAIR_FIBRE_MODE_KEY, mode);
}
const HAIR_RENDER_KEY = 'makeup-lab.hair-render.v1';
/** hair-strands-v1 : essai, cartes par défaut. */
export const preferredHairRender = (): HairRender => readChoice(HAIR_RENDER_KEY, isHairRender, 'cards');
export const rememberHairRender = (render: HairRender) => writePreference(HAIR_RENDER_KEY, render);
const HAIRLINE_KEY = 'makeup-lab.hairline.v1';
/** hairline-recession-v1 : implantation frontale et recul des tempes, hors look et hors projet. */
export function preferredHairline(): HairlineSettings {
  return readJSONPreference(
    HAIRLINE_KEY,
    saved =>
      normalizeHairlineSettings(saved && typeof saved === 'object' ? (saved as Partial<HairlineSettings>) : null),
    () => ({ ...HAIRLINE_DEFAULTS }),
  );
}
export function rememberHairline(settings: Partial<HairlineSettings>) {
  writePreference(HAIRLINE_KEY, JSON.stringify(normalizeHairlineSettings(settings)));
}
export function preferredHairFibres(): number {
  const saved = readPreference(HAIR_FIBRES_KEY);
  return saved === null ? fibreAmount() : fibreAmount(Number(saved));
}
export function rememberHairFibres(amount: number) {
  writePreference(HAIR_FIBRES_KEY, String(fibreAmount(amount)));
}
export function preferredHairAppearance(): { hairDensity: number; hairRoughness: number } {
  // Préférence absente ou corrompue : valeurs par défaut.
  const settings = readJSONPreference(
    HAIR_APPEARANCE_KEY,
    saved => {
      if (!saved || typeof saved !== 'object') return hairAppearance();
      const values = saved as Record<string, unknown>;
      return hairAppearance(
        typeof values.density === 'number' ? values.density : undefined,
        typeof values.roughness === 'number' ? values.roughness : undefined,
      );
    },
    () => hairAppearance(),
  );
  return { hairDensity: settings.density, hairRoughness: settings.roughness };
}
export function rememberHairAppearance(density: number, roughness: number) {
  writePreference(HAIR_APPEARANCE_KEY, JSON.stringify(hairAppearance(density, roughness)));
}
