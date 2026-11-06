import { ALL_FACE_CONTROLS, completeFaceProfile, faceParameter, neutralFaceProfile, parseFaceProfile, type AnyFaceControl, type FaceProfile } from './face-profile';
import { FACE_INSPIRATIONS_V1, FACE_INSPIRATIONS_V2 } from './face-inspirations';

/** Directions morphologiques relatives au personnage ouvert. Aucun identifiant de personne réelle. */
export const FACE_PORTRAITS_V1 = [
  { id: 'elise', label: 'Élise', description: 'Ovale sculpté, pommettes hautes, regard en amande et lèvres généreuses.', values: {
    headWidth: -.08, headHeight: -.15, headDepth: .12, faceWidth: .12, faceLength: -.15, jawWidth: .22,
    cheekVolume: .18, templeWidth: -.15, cheekboneHeight: .45, chinWidth: .10, chinLength: -.20, chinProjection: .12,
    eyeSize: -.15, eyeSpacing: .10, eyeTilt: .20, eyeRoundness: -.55, upperLidDrop: .20, lidHood: .25, eyeProjection: -.12,
    noseWidth: -.20, noseLength: -.10, noseProjection: .12, noseTip: .15, mouthWidth: .25, lipVolume: .10, lipFullness: .65,
  } },
  { id: 'clara', label: 'Clara', description: 'Visage en cœur, joues douces, menton fin, grands yeux aux paupières détendues.', values: {
    headWidth: -.14, headHeight: .10, headDepth: -.08, faceWidth: .04, faceLength: .10, jawWidth: -.40,
    cheekVolume: .32, templeWidth: .14, cheekboneHeight: .12, chinWidth: -.55, chinLength: .12, chinProjection: -.10,
    eyeSize: .32, eyeSpacing: .08, eyeTilt: -.16, eyeRoundness: .12, upperLidDrop: .50, lidHood: .30, eyeProjection: .06,
    noseWidth: -.32, noseLength: -.22, noseProjection: -.20, noseTip: .35, mouthWidth: .06, lipFullness: .42,
  } },
  { id: 'maelle', label: 'Maëlle', description: 'Visage allongé, mâchoire dessinée, regard étiré et nez affirmé.', values: {
    headWidth: -.28, headHeight: .38, headDepth: .22, faceLength: .32, jawWidth: .30, cheekVolume: -.20,
    templeWidth: -.10, cheekboneHeight: .35, chinWidth: .28, chinLength: .32, chinProjection: .28,
    eyeSize: -.12, eyeTilt: .30, eyeRoundness: -.50, eyeProjection: -.20, noseProjection: .38, noseLength: .25,
    mouthWidth: .28, lipFullness: -.12,
  } },
  { id: 'ines', label: 'Inès', description: 'Contour arrondi, joues pleines, menton court et regard ouvert.', values: {
    headWidth: .28, headHeight: -.25, headDepth: .12, faceWidth: .15, faceLength: -.30, jawWidth: -.20,
    cheekVolume: .50, cheekboneHeight: -.12, chinWidth: -.25, chinLength: -.35, chinProjection: -.18,
    eyeSize: .25, eyeRoundness: .45, upperLidDrop: -.15, noseLength: -.25, noseProjection: -.20,
    noseTip: .28, mouthWidth: -.20, lipFullness: .30,
  } },
] as const satisfies readonly { id: string; label: string; description: string; values: Partial<Record<AnyFaceControl, number>> }[];

/** Deuxième palette : silhouettes et rapports yeux/bouche volontairement plus contrastés.
 * Seuls les choix futurs changent : les projets enregistrent leurs coefficients, jamais un ID.
 * Les champs du déformeur local-face-shape-v3 gardent leurs amplitudes qualifiées. */
export const FACE_PORTRAITS_V2 = [
  { id: 'elise', label: 'Élise', description: 'Ovale court et sculpté, mâchoire dessinée, pommettes hautes, yeux étirés et bouche compacte très pulpeuse.', values: {
    headWidth: .25, headHeight: -.45, headDepth: .30, faceWidth: .30, faceLength: -.15, jawWidth: .75,
    cheekVolume: -.20, templeWidth: -.10, cheekboneHeight: .95, chinWidth: .40, chinLength: -.40, chinProjection: .45,
    eyeSize: -.28, eyeSpacing: .05, eyeTilt: .35, eyeRoundness: -.90, upperLidDrop: .35, lidHood: .60, eyeProjection: -.25,
    noseWidth: -.35, noseLength: -.55, noseProjection: -.15, noseTip: .65, mouthWidth: -.25, lipVolume: .50, lipFullness: 1,
  } },
  { id: 'clara', label: 'Clara', description: 'Visage en cœur, tempes ouvertes et menton fin ; grands yeux légèrement tombants, paupières basses et bouche large.', values: {
    headWidth: -.20, headHeight: .25, headDepth: -.25, faceWidth: .20, faceLength: .20, jawWidth: -.95,
    cheekVolume: .45, templeWidth: .55, cheekboneHeight: .25, chinWidth: -.95, chinLength: .30, chinProjection: -.15,
    eyeSize: .80, eyeSpacing: .20, eyeTilt: -.60, eyeRoundness: -.35, upperLidDrop: .90, lidHood: .55, eyeProjection: .15,
    noseWidth: -.65, noseLength: -.70, noseProjection: -.45, noseTip: .80, mouthWidth: .65, lipVolume: -.10, lipFullness: .65,
  } },
  { id: 'maelle', label: 'Maëlle', description: 'Silhouette longue et anguleuse, joues creusées, menton affirmé, regard effilé, nez saillant et lèvres fines.', values: {
    headWidth: -.45, headHeight: .60, headDepth: .40, faceWidth: -.35, faceLength: .55, jawWidth: .50,
    cheekVolume: -.50, templeWidth: -.35, cheekboneHeight: .70, chinWidth: .50, chinLength: .60, chinProjection: .65,
    eyeSize: -.30, eyeSpacing: -.10, eyeTilt: .55, eyeRoundness: -.65, upperLidDrop: .10, lidHood: -.15, eyeProjection: -.50,
    noseWidth: -.25, noseLength: .70, noseProjection: .75, noseTip: -.40, mouthWidth: .50, lipVolume: -.15, lipFullness: -.50,
  } },
  { id: 'ines', label: 'Inès', description: 'Visage court et rond, joues pleines, petit menton, grands yeux ronds, nez court et petite bouche charnue.', values: {
    headWidth: .55, headHeight: -.55, headDepth: .30, faceWidth: .55, faceLength: -.60, jawWidth: -.35,
    cheekVolume: .80, templeWidth: .30, cheekboneHeight: -.35, chinWidth: -.50, chinLength: -.65, chinProjection: -.35,
    eyeSize: .35, eyeSpacing: .30, eyeTilt: -.10, eyeRoundness: .55, upperLidDrop: -.05, lidHood: -.15, eyeProjection: .15,
    noseWidth: .30, noseLength: -.65, noseProjection: -.40, noseTip: .60, mouthWidth: -.55, lipVolume: .20, lipFullness: .50,
  } },
] as const satisfies readonly { id: string; label: string; description: string; values: Record<AnyFaceControl, number> }[];
/** Troisième palette : proportions proches du neutre, sans cumul d’étirements.
 * Les écarts portent sur plusieurs traits modérés ; l’apparence complète les silhouettes.
 * V1/V2 restent disponibles et les projets sauvegardés gardent leurs valeurs. */
export const FACE_PORTRAITS_V3 = [
  { id: 'elise', label: 'Élise', description: 'Ovale équilibré, pommettes légèrement hautes, regard en amande et lèvres douces.', values: {
    headWidth: .04, headHeight: -.08, headDepth: .04, faceWidth: .06, faceLength: -.04, jawWidth: .20,
    cheekVolume: .04, templeWidth: -.04, cheekboneHeight: .28, chinWidth: .10, chinLength: -.08, chinProjection: .08,
    eyeSize: -.06, eyeSpacing: .03, eyeTilt: .08, eyeRoundness: -.22, upperLidDrop: .10, lidHood: .16, eyeProjection: -.06,
    noseWidth: -.12, noseLength: -.12, noseProjection: -.02, noseTip: .12, mouthWidth: .02, lipVolume: .04, lipFullness: .32,
  } },
  { id: 'clara', label: 'Clara', description: 'Ovale doux en cœur, menton délicat et regard légèrement ouvert aux paupières détendues.', values: {
    headWidth: -.04, headHeight: .02, headDepth: -.03, faceWidth: .04, faceLength: .02, jawWidth: -.24,
    cheekVolume: .14, templeWidth: .10, cheekboneHeight: .08, chinWidth: -.26, chinLength: .04, chinProjection: -.04,
    eyeSize: .16, eyeSpacing: .04, eyeTilt: -.12, eyeRoundness: -.08, upperLidDrop: .28, lidHood: .18, eyeProjection: .02,
    noseWidth: -.20, noseLength: -.16, noseProjection: -.08, noseTip: .18, mouthWidth: .16, lipVolume: 0, lipFullness: .20,
  } },
  { id: 'maelle', label: 'Maëlle', description: 'Ovale régulier, mâchoire souple, nez droit et lèvres discrètement dessinées.', values: {
    headWidth: -.04, headHeight: .03, headDepth: .02, faceWidth: -.04, faceLength: .06, jawWidth: .08,
    cheekVolume: -.06, templeWidth: -.02, cheekboneHeight: .12, chinWidth: .06, chinLength: .05, chinProjection: .06,
    eyeSize: -.02, eyeSpacing: 0, eyeTilt: .04, eyeRoundness: -.10, upperLidDrop: .04, lidHood: .04, eyeProjection: -.04,
    noseWidth: -.04, noseLength: .08, noseProjection: .10, noseTip: -.02, mouthWidth: .10, lipVolume: 0, lipFullness: -.08,
  } },
  { id: 'ines', label: 'Inès', description: 'Contour doucement arrondi, joues naturelles, menton court et regard ouvert.', values: {
    headWidth: .08, headHeight: -.08, headDepth: .03, faceWidth: .08, faceLength: -.08, jawWidth: -.08,
    cheekVolume: .20, templeWidth: .04, cheekboneHeight: -.04, chinWidth: -.10, chinLength: -.12, chinProjection: -.04,
    eyeSize: .08, eyeSpacing: .06, eyeTilt: -.02, eyeRoundness: .12, upperLidDrop: .02, lidHood: .04, eyeProjection: 0,
    noseWidth: .06, noseLength: -.12, noseProjection: -.06, noseTip: .12, mouthWidth: -.10, lipVolume: .02, lipFullness: .16,
  } },
] as const satisfies readonly { id: string; label: string; description: string; values: Record<AnyFaceControl, number> }[];
/** Ajout explicite de deux inspirations ; les quatre portraits v3 restent identiques. */
export const FACE_PORTRAITS_V4 = [...FACE_PORTRAITS_V3, ...FACE_INSPIRATIONS_V1] as const;
export const FACE_PORTRAITS_V5 = [...FACE_PORTRAITS_V3, ...FACE_INSPIRATIONS_V2] as const;
export const FACE_PORTRAIT_PALETTE = 'face-portraits-v5';
export const FACE_PORTRAITS = FACE_PORTRAITS_V5;

/** Un portrait remplace toute la forme en une action. Le projet garde les valeurs, pas cet ID. */
export function facePortrait(id: string): FaceProfile {
  const preset = FACE_PORTRAITS.find(portrait => portrait.id === id);
  if (!preset) throw new Error('Préréglage de portrait inconnu.');
  const profile = completeFaceProfile(neutralFaceProfile());
  Object.assign(profile.parameters, preset.values);
  return parseFaceProfile(profile);
}
export function selectedFacePortrait(profile: FaceProfile): string {
  if (ALL_FACE_CONTROLS.every(({ id }) => faceParameter(profile, id) === 0)) return 'neutral';
  return FACE_PORTRAITS.find(preset => ALL_FACE_CONTROLS.every(({ id }) =>
    Math.abs(faceParameter(profile, id) - ((preset.values as Partial<Record<AnyFaceControl, number>>)[id] ?? 0)) < 1e-8))?.id ?? 'custom';
}
