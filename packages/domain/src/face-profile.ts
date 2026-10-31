/** Local, synthetic avatar settings; deliberately independent of MakeupLook. */
const V1_CONTROLS = [
  { id: 'faceWidth', label: 'Largeur du visage', group: 'Visage' },
  { id: 'faceLength', label: 'Longueur du visage', group: 'Visage' },
  { id: 'jawWidth', label: 'Largeur de la mâchoire', group: 'Visage' },
  { id: 'cheekVolume', label: 'Volume des joues', group: 'Visage' },
  { id: 'eyeSize', label: 'Taille des yeux', group: 'Yeux' },
  { id: 'eyeSpacing', label: 'Écartement des yeux', group: 'Yeux' },
  { id: 'eyeTilt', label: 'Inclinaison des yeux', group: 'Yeux' },
  { id: 'noseWidth', label: 'Largeur du nez', group: 'Nez' },
  { id: 'noseLength', label: 'Longueur du nez', group: 'Nez' },
  { id: 'mouthWidth', label: 'Largeur de la bouche', group: 'Bouche' },
  { id: 'lipVolume', label: 'Volume des lèvres', group: 'Bouche' },
] as const;
/**
 * local-face-shape-v2 adds these fields to the eleven of v1, which keep their coefficients: a v1 profile
 * is the v2 profile with these at zero, and is still written as v1 (readable by older studios).
 */
const V2_CONTROLS = [
  { id: 'browLift', label: 'Hauteur des sourcils', group: 'Yeux' },
  { id: 'noseBridge', label: 'Largeur de l’arête', group: 'Nez' },
  { id: 'noseHump', label: 'Bosse de l’arête', group: 'Nez' },
  { id: 'noseTip', label: 'Volume de la pointe', group: 'Nez' },
  { id: 'noseTipLift', label: 'Pointe relevée', group: 'Nez' },
  { id: 'nostrilWidth', label: 'Largeur des ailes', group: 'Nez' },
  { id: 'upperLip', label: 'Lèvre supérieure', group: 'Bouche' },
  { id: 'lowerLip', label: 'Lèvre inférieure', group: 'Bouche' },
  { id: 'lipProjection', label: 'Projection des lèvres', group: 'Bouche' },
  { id: 'mouthCorners', label: 'Coins de la bouche', group: 'Bouche' },
] as const;
export const FACE_CONTROLS = [...V1_CONTROLS, ...V2_CONTROLS] as const;
export const FACE_GROUPS = ['Visage', 'Yeux', 'Nez', 'Bouche'] as const;
export type FaceControl = typeof FACE_CONTROLS[number]['id'];
export type FaceParameters = Record<FaceControl, number>;
export type FaceShapeModel = 'local-face-shape-v1' | 'local-face-shape-v2';
/** In memory, a profile is always v2; `storedFaceProfile` chooses the version written to a project. */
export interface FaceProfile { model: 'local-face-shape-v2'; parameters: FaceParameters }
export interface StoredFaceProfile { model: FaceShapeModel; parameters: Partial<FaceParameters> }

const IDS: Record<FaceShapeModel, readonly FaceControl[]> = {
  'local-face-shape-v1': V1_CONTROLS.map(control => control.id),
  'local-face-shape-v2': FACE_CONTROLS.map(control => control.id),
};
export function neutralFaceProfile(): FaceProfile {
  return { model: 'local-face-shape-v2', parameters: Object.fromEntries(FACE_CONTROLS.map(control => [control.id, 0])) as FaceParameters };
}
/** Strict check of a v1 or v2 profile, returned as v2 (absent v2 fields are zero for a v1 profile). */
export function parseFaceProfile(source: unknown): FaceProfile {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Profil de visage invalide.');
  const value = source as Record<string, unknown>, model = value.model as FaceShapeModel;
  if (Object.keys(value).sort().join('|') !== 'model|parameters' || !(model in IDS) ||
      !value.parameters || typeof value.parameters !== 'object' || Array.isArray(value.parameters)) throw new Error('Modèle de visage inconnu.');
  const parameters = value.parameters as Record<string, unknown>, ids = IDS[model];
  if (Object.keys(parameters).sort().join('|') !== [...ids].sort().join('|') ||
      ids.some(id => typeof parameters[id] !== 'number' || !Number.isFinite(parameters[id]) || Math.abs(parameters[id] as number) > 1)) throw new Error('Réglages du visage hors limites.');
  const profile = neutralFaceProfile();
  for (const id of ids) profile.parameters[id] = parameters[id] as number;
  return profile;
}
/** v1 while every v2 field is zero, so that a profile made with the v1 controls stays byte-identical. */
export function storedFaceProfile(source: FaceProfile): StoredFaceProfile {
  const profile = parseFaceProfile(source);
  if (V2_CONTROLS.some(({ id }) => profile.parameters[id] !== 0)) return profile;
  return { model: 'local-face-shape-v1', parameters: Object.fromEntries(IDS['local-face-shape-v1'].map(id => [id, profile.parameters[id]])) };
}

/** One-click starting points; each sets only its own fields and stays editable afterwards. */
export const FACE_PRESETS = [
  { id: 'rhinoplasty', label: 'Nez affiné', parameters: { noseWidth: -.3, noseBridge: -.75, noseHump: -.7, noseTip: -.7, noseTipLift: .45, nostrilWidth: -.6 } },
  { id: 'lipFiller', label: 'Lèvres repulpées', parameters: { upperLip: .7, lowerLip: .55, lipProjection: .45, mouthCorners: .3 } },
  { id: 'browLift', label: 'Sourcils liftés', parameters: { browLift: .6 } },
] as const satisfies readonly { id: string; label: string; parameters: Partial<FaceParameters> }[];
export type FacePresetId = typeof FACE_PRESETS[number]['id'];
export function withFacePreset(profile: FaceProfile, id: FacePresetId): FaceProfile {
  const preset = FACE_PRESETS.find(entry => entry.id === id)!;
  return { model: profile.model, parameters: { ...profile.parameters, ...preset.parameters } };
}
