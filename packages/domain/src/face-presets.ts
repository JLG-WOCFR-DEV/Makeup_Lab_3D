import { faceParameter, parseFaceProfile, withFaceParameter, type AnyFaceControl, type FaceProfile } from './face-profile';

interface ShapeChoice { id: string; label: string; values: Partial<Record<AnyFaceControl, number>> }
interface ShapeCategory { id: string; label: string; group: 'Visage' | 'Yeux' | 'Nez' | 'Bouche'; choices: readonly ShapeChoice[] }
/** Relative to each avatar's neutral. Categories touch disjoint controls and can be combined. */
export const FACE_PRESETS_V1: readonly ShapeCategory[] = [
  { id: 'face-outline', label: 'Contour', group: 'Visage', choices: [
    { id: 'neutral', label: 'Contour d’origine', values: { faceWidth: 0, faceLength: 0, jawWidth: 0, cheekVolume: 0, templeWidth: 0, cheekboneHeight: 0, chinWidth: 0, chinLength: 0 } },
    { id: 'round', label: 'Rond', values: { faceWidth: .65, faceLength: -.55, jawWidth: -.20, cheekVolume: .45, templeWidth: .20, cheekboneHeight: -.15, chinWidth: -.20, chinLength: -.30 } },
    { id: 'oval', label: 'Ovale', values: { faceWidth: -.15, faceLength: .25, jawWidth: -.25, cheekVolume: .10, templeWidth: 0, cheekboneHeight: .10, chinWidth: -.20, chinLength: .15 } },
    { id: 'square', label: 'Carré', values: { faceWidth: .25, faceLength: -.20, jawWidth: .80, cheekVolume: .05, templeWidth: .10, cheekboneHeight: 0, chinWidth: .65, chinLength: -.15 } },
    { id: 'long', label: 'Allongé', values: { faceWidth: -.50, faceLength: .85, jawWidth: -.25, cheekVolume: -.15, templeWidth: -.30, cheekboneHeight: 0, chinWidth: -.10, chinLength: .40 } },
    { id: 'heart', label: 'En cœur', values: { faceWidth: .15, faceLength: .10, jawWidth: -.75, cheekVolume: .30, templeWidth: .55, cheekboneHeight: .30, chinWidth: -.65, chinLength: .15 } },
  ] },
  { id: 'eye-size', label: 'Taille', group: 'Yeux', choices: [
    { id: 'neutral', label: 'Taille d’origine', values: { eyeSize: 0 } },
    { id: 'small', label: 'Petits yeux', values: { eyeSize: -.75 } },
    { id: 'large', label: 'Grands yeux', values: { eyeSize: .75 } },
  ] },
  { id: 'eye-shape', label: 'Forme', group: 'Yeux', choices: [
    { id: 'neutral', label: 'Forme d’origine', values: { eyeRoundness: 0 } },
    { id: 'almond', label: 'En amande', values: { eyeRoundness: -.85 } },
    { id: 'round', label: 'Ronds', values: { eyeRoundness: .85 } },
  ] },
  { id: 'eyelids', label: 'Paupières', group: 'Yeux', choices: [
    { id: 'neutral', label: 'Paupières d’origine', values: { upperLidDrop: 0, lidHood: 0 } },
    { id: 'drooping', label: 'Tombantes', values: { upperLidDrop: .85, lidHood: .2 } },
    { id: 'small', label: 'Petites paupières', values: { upperLidDrop: 0, lidHood: .85 } },
  ] },
  { id: 'eye-depth', label: 'Relief', group: 'Yeux', choices: [
    { id: 'neutral', label: 'Relief d’origine', values: { eyeProjection: 0 } },
    { id: 'prominent', label: 'Globuleux', values: { eyeProjection: .9 } },
    { id: 'deep', label: 'Enfoncés', values: { eyeProjection: -.75 } },
  ] },
  { id: 'nose-shape', label: 'Forme', group: 'Nez', choices: [
    { id: 'neutral', label: 'Nez d’origine', values: { noseWidth: 0, noseLength: 0, noseProjection: 0, noseTip: 0 } },
    { id: 'narrow', label: 'Fin', values: { noseWidth: -.80, noseLength: 0, noseProjection: .10, noseTip: 0 } },
    { id: 'wide', label: 'Large', values: { noseWidth: .85, noseLength: 0, noseProjection: 0, noseTip: 0 } },
    { id: 'short', label: 'Court', values: { noseWidth: 0, noseLength: -.70, noseProjection: -.30, noseTip: .10 } },
    { id: 'long', label: 'Allongé', values: { noseWidth: -.15, noseLength: .80, noseProjection: .25, noseTip: -.10 } },
    { id: 'upturned', label: 'Retroussé', values: { noseWidth: -.10, noseLength: -.25, noseProjection: 0, noseTip: .80 } },
    { id: 'downturned', label: 'Pointe tombante', values: { noseWidth: 0, noseLength: .25, noseProjection: .15, noseTip: -.85 } },
    { id: 'prominent', label: 'Saillant', values: { noseWidth: 0, noseLength: 0, noseProjection: .80, noseTip: 0 } },
  ] },
  { id: 'lip-volume', label: 'Lèvres', group: 'Bouche', choices: [
    { id: 'neutral', label: 'Naturelles', values: { lipVolume: 0, lipFullness: 0 } },
    { id: 'thin', label: 'Fines', values: { lipVolume: 0, lipFullness: -.85 } },
    { id: 'full', label: 'Pulpeuses', values: { lipVolume: 0, lipFullness: .85 } },
  ] },
  { id: 'mouth-shape', label: 'Contour', group: 'Bouche', choices: [
    { id: 'neutral', label: 'Contour d’origine', values: { mouthWidth: 0 } },
    { id: 'round', label: 'Bouche ronde', values: { mouthWidth: -.8 } },
    { id: 'wide', label: 'Bouche allongée', values: { mouthWidth: .85 } },
  ] },
];

/** v2 associe chaque contour aux proportions du crâne, sans changer le déformeur v3.
 * Les projets sauvegardent leurs coefficients : aucun ancien profil n'est migré. */
export const FACE_PRESET_MODEL = 'face-feature-presets-v2' as const;
const CRANIAL_PROPORTIONS: Record<string, Pick<Record<AnyFaceControl, number>, 'headWidth' | 'headHeight' | 'headDepth'>> = {
  neutral: { headWidth: 0, headHeight: 0, headDepth: 0 },
  round: { headWidth: .65, headHeight: -.65, headDepth: .35 },
  oval: { headWidth: -.20, headHeight: .35, headDepth: .15 },
  square: { headWidth: .55, headHeight: -.25, headDepth: .25 },
  long: { headWidth: -.50, headHeight: .80, headDepth: .45 },
  heart: { headWidth: .40, headHeight: .10, headDepth: -.25 },
};
export const FACE_PRESETS: readonly ShapeCategory[] = FACE_PRESETS_V1.map(category => category.id !== 'face-outline' ? category : {
  ...category, choices: category.choices.map(choice => ({ ...choice, values: { ...choice.values, ...CRANIAL_PROPORTIONS[choice.id]! } })),
});

export function selectedFacePreset(profile: FaceProfile, category: ShapeCategory): string {
  return category.choices.find(choice => Object.entries(choice.values).every(([id, value]) => Math.abs(faceParameter(profile, id as AnyFaceControl) - value) < 1e-8))?.id ?? 'custom';
}
export function applyFacePreset(source: FaceProfile, categoryId: string, choiceId: string): FaceProfile {
  const choice = FACE_PRESETS.find(category => category.id === categoryId)?.choices.find(entry => entry.id === choiceId);
  if (!choice) throw new Error('Forme de visage inconnue.');
  let profile = parseFaceProfile(source);
  for (const [id, value] of Object.entries(choice.values)) profile = withFaceParameter(profile, id as AnyFaceControl, value);
  return profile;
}
