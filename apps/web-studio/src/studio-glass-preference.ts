import { readPreference, writePreference } from './preference-store';

/** studio-glass-v1 (lot 40c) : identifiant du modèle ; le modèle lui-même vit dans `studio-glass-model.ts`. */
export const STUDIO_GLASS_MODEL = 'studio-glass-v1';
export type StudioGlassModel = typeof STUDIO_GLASS_MODEL | 'off';
const KEY = 'makeup-lab.studio-glass.v1';
/**
 * Verre liquide du plein écran, préférence d'affichage hors look et hors projet. Depuis le 7 décembre, à la demande de
 * l'utilisateur (tous les menus en verre dépoli), elle est désactivée sans préférence enregistrée : les îlots gardent
 * leur flou CSS. Le choix explicite « studio-glass-v1 » reste respecté.
 * Le studio ne l'applique qu'en plein écran, sur WebGPU, hors niveau Bas, `.solid-ui` et transparence réduite.
 */
export const preferredStudioGlass = (): StudioGlassModel =>
  readPreference(KEY) === STUDIO_GLASS_MODEL ? STUDIO_GLASS_MODEL : 'off';
export const rememberStudioGlass = (model: StudioGlassModel) => writePreference(KEY, model);
