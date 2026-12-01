import { SKIN_SSS_V2, type SkinSubsurfaceModel } from './skin-shading';
import { TEAR_MENISCUS, type TearModel } from './eye-surround';
import { MAKEUP_SPARKLE, type SparkleModel } from '../../../packages/paint-engine/src/sparkle';
import { isPigmentModel, type PigmentModel } from '../../../packages/paint-engine/src/optics';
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
/** tear-meniscus-v1 désactivé par défaut : sans préférence, la bande humide reste celle d'eye-surround-v1. */
export function preferredTearModel(): TearModel {
  return readPreference(TEAR_KEY) === TEAR_MENISCUS.model ? TEAR_MENISCUS.model : 'tear-line-v1';
}
export function rememberTearModel(model: TearModel) {
  writePreference(TEAR_KEY, model);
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

const EYE_COLOR_KEY = 'makeup-lab.eye-color.v1';
/** eye-color-v3, blue by default; the stored colour ID keeps the v1 preference format. */
export function preferredEyeColor(): EyeColorId {
  return readChoice(EYE_COLOR_KEY, isEyeColor, 'blue');
}
export function rememberEyeColor(color: EyeColorId) {
  writePreference(EYE_COLOR_KEY, color);
}

const HAIR_SHADING_KEY = 'makeup-lab.hair-shading.v1',
  HAIR_TINT_KEY = 'makeup-lab.hair-tint.v1';
export const HAIR_SHADING_LABELS: Record<HairShadingModel, { label: string; hint: string }> = {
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
const HAIR_SHADING_CURRENT_KEY = 'makeup-lab.hair-shading.v11';
/** v15 : un v14 mémorisé sous v10, un v13 sous v9 et un v12 sous v8 adoptent la lisière naturelle ; les autres choix explicites restent. */
export function preferredHairShading(): HairShadingModel {
  {
    const current = readPreference(HAIR_SHADING_CURRENT_KEY);
    if (isHairShadingModel(current)) return current;
    const smooth = readPreference('makeup-lab.hair-shading.v10');
    if (isHairShadingModel(smooth)) return smooth === 'hair-shading-v14' ? 'hair-shading-v15' : smooth;
    const continuous = readPreference('makeup-lab.hair-shading.v9');
    if (isHairShadingModel(continuous)) return continuous === 'hair-shading-v13' ? 'hair-shading-v15' : continuous;
    const soft = readPreference('makeup-lab.hair-shading.v8');
    if (isHairShadingModel(soft)) return soft === 'hair-shading-v12' ? 'hair-shading-v15' : soft;
    const locks = readPreference('makeup-lab.hair-shading.v7');
    if (isHairShadingModel(locks)) return locks === 'hair-shading-v11' ? 'hair-shading-v15' : locks;
    const lit = readPreference('makeup-lab.hair-shading.v6');
    if (isHairShadingModel(lit)) return lit === 'hair-shading-v10' ? 'hair-shading-v15' : lit;
    const reinforced = readPreference('makeup-lab.hair-shading.v5');
    if (isHairShadingModel(reinforced)) return reinforced === 'hair-shading-v9' ? 'hair-shading-v15' : reinforced;
    const volume = readPreference('makeup-lab.hair-shading.v4');
    if (isHairShadingModel(volume)) return volume === 'hair-shading-v8' ? 'hair-shading-v15' : volume;
    const camera = readPreference('makeup-lab.hair-shading.v3');
    if (isHairShadingModel(camera)) return camera === 'hair-shading-v7' ? 'hair-shading-v15' : camera;
    const previous = readPreference('makeup-lab.hair-shading.v2');
    if (isHairShadingModel(previous)) return previous === 'hair-shading-v6' ? 'hair-shading-v15' : previous;
    const saved = readPreference(HAIR_SHADING_KEY);
    if (isHairShadingModel(saved))
      return saved === 'hair-shading-v4' || saved === 'hair-shading-v5' ? 'hair-shading-v15' : saved;
  }
  return 'hair-shading-v15';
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
