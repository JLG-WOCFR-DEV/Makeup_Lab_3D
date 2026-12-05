import { readPreference, writePreference } from './preference-store';

/** studio-glass-v1 (lot 40c) : identifiant du modèle ; le modèle lui-même vit dans `studio-glass-model.ts`. */
export const STUDIO_GLASS_MODEL = 'studio-glass-v1';
export type StudioGlassModel = typeof STUDIO_GLASS_MODEL | 'off';
const KEY = 'makeup-lab.studio-glass.v1';
/**
 * Verre liquide du plein écran, préférence d'affichage hors look et hors projet, activée sans préférence enregistrée.
 * Le studio ne l'applique qu'en plein écran, sur WebGPU, hors niveau Bas, `.solid-ui` et transparence réduite.
 */
export const preferredStudioGlass = (): StudioGlassModel =>
  readPreference(KEY) === 'off' ? 'off' : STUDIO_GLASS_MODEL;
export const rememberStudioGlass = (model: StudioGlassModel) => writePreference(KEY, model);
