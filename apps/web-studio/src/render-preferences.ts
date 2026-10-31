import { isPigmentModel, type PigmentModel } from '../../../packages/paint-engine/src/optics';
import { isHairShadingModel, isHairTint, type HairShadingModel, type HairTint } from './hair-shading';
import { isSkinType, type SkinType } from './skin-type';
import { isEyeColor, type EyeColorId } from './eye-shading';

const STORAGE_KEY = 'makeup-lab.pigments.v1';
export const PIGMENT_MODEL_LABELS: Record<PigmentModel, { label: string; hint: string }> = {
  'pigment-km-v1': { label: 'Mélange · Kubelka-Munk', hint: 'Les produits superposés mélangent leurs pigments. Non calibré.' },
  alpha: { label: 'Superposition · historique', hint: 'Chaque produit recouvre le précédent par transparence.' },
};
/** Rendering choice per viewer, like the lighting: never part of a look or a project. */
export function preferredPigmentModel(): PigmentModel {
  try { const saved = localStorage.getItem(STORAGE_KEY); if (isPigmentModel(saved)) return saved; } catch { /* storage unavailable */ }
  return 'pigment-km-v1';
}
export function rememberPigmentModel(model: PigmentModel) {
  try { localStorage.setItem(STORAGE_KEY, model); } catch { /* storage unavailable: choice stays for this session */ }
}

const SKIN_KEY = 'makeup-lab.skin-shading.v1';
/** skin-shading-v1 on by default; remembered per viewer like the other rendering choices. */
export function preferredSkinShading(): boolean {
  try { return localStorage.getItem(SKIN_KEY) !== 'off'; } catch { return true; }
}
export function rememberSkinShading(enabled: boolean) {
  try { localStorage.setItem(SKIN_KEY, enabled ? 'on' : 'off'); } catch { /* storage unavailable: choice stays for this session */ }
}

const SKIN_TYPE_KEY = 'makeup-lab.skin-type.v1';
/** skin-type-v1, « Normale » by default; a rendering choice per viewer, never part of a look or a project. */
export function preferredSkinType(): SkinType {
  try { const saved = localStorage.getItem(SKIN_TYPE_KEY); if (isSkinType(saved)) return saved; } catch { /* storage unavailable */ }
  return 'normal';
}
export function rememberSkinType(type: SkinType) {
  try { localStorage.setItem(SKIN_TYPE_KEY, type); } catch { /* storage unavailable: choice stays for this session */ }
}

const EYE_KEY = 'makeup-lab.eye-shading.v1';
/** eye-shading-v1 on by default; remembered per viewer like the other rendering choices. */
export function preferredEyeShading(): boolean {
  try { return localStorage.getItem(EYE_KEY) !== 'off'; } catch { return true; }
}
export function rememberEyeShading(enabled: boolean) {
  try { localStorage.setItem(EYE_KEY, enabled ? 'on' : 'off'); } catch { /* storage unavailable: choice stays for this session */ }
}

const EYE_COLOR_KEY = 'makeup-lab.eye-color.v1';
/** eye-color-v1, the Epic iris by default; remembered per viewer, never part of a look or a project. */
export function preferredEyeColor(): EyeColorId {
  try { const saved = localStorage.getItem(EYE_COLOR_KEY); if (isEyeColor(saved)) return saved; } catch { /* storage unavailable */ }
  return 'natural';
}
export function rememberEyeColor(color: EyeColorId) {
  try { localStorage.setItem(EYE_COLOR_KEY, color); } catch { /* storage unavailable: choice stays for this session */ }
}

const EYELASHES_KEY = 'makeup-lab.eyelashes.v1';
/** epic-eyelash-cards-v1 shown by default. */
export function preferredEyelashes(): boolean {
  try { return localStorage.getItem(EYELASHES_KEY) !== 'off'; } catch { return true; }
}
export function rememberEyelashes(shown: boolean) {
  try { localStorage.setItem(EYELASHES_KEY, shown ? 'on' : 'off'); } catch { /* storage unavailable: choice stays for this session */ }
}

const HAIR_SHADING_KEY = 'makeup-lab.hair-shading.v1', HAIR_TINT_KEY = 'makeup-lab.hair-tint.v1';
export const HAIR_SHADING_LABELS: Record<HairShadingModel, { label: string; hint: string }> = {
  'hair-shading-v1': { label: 'Fibres · Marschner', hint: 'Reflets R/TT/TRT, mélanine, diffusion dans la masse et ombres douces. Approximation non calibrée.' },
  'epic-hair-cards-v1': { label: 'Cartes · historique', hint: 'Reflet anisotrope approché et ombre binaire, pour comparaison.' },
};
/** hair-shading-v1 by default; remembered per viewer, never part of a look or a project. */
export function preferredHairShading(): HairShadingModel {
  try { const saved = localStorage.getItem(HAIR_SHADING_KEY); if (isHairShadingModel(saved)) return saved; } catch { /* storage unavailable */ }
  return 'hair-shading-v1';
}
export function rememberHairShading(model: HairShadingModel) {
  try { localStorage.setItem(HAIR_SHADING_KEY, model); } catch { /* storage unavailable: choice stays for this session */ }
}
export function preferredHairTint(): HairTint {
  try { const saved = localStorage.getItem(HAIR_TINT_KEY); if (isHairTint(saved)) return saved; } catch { /* storage unavailable */ }
  return 'brown';
}
export function rememberHairTint(tint: HairTint) {
  try { localStorage.setItem(HAIR_TINT_KEY, tint); } catch { /* storage unavailable: choice stays for this session */ }
}
