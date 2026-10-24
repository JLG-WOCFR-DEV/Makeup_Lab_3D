/** Local, synthetic avatar settings; deliberately independent of MakeupLook. */
export const FACE_CONTROLS = [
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
export type FaceControl = typeof FACE_CONTROLS[number]['id'];
export type FaceParameters = Record<FaceControl, number>;
export interface FaceProfile { model: 'local-face-shape-v1'; parameters: FaceParameters }
export function neutralFaceProfile(): FaceProfile {
  return { model: 'local-face-shape-v1', parameters: Object.fromEntries(FACE_CONTROLS.map(control => [control.id, 0])) as FaceParameters };
}
export function parseFaceProfile(source: unknown): FaceProfile {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Profil de visage invalide.');
  const value = source as Record<string, unknown>;
  if (Object.keys(value).sort().join('|') !== 'model|parameters' || value.model !== 'local-face-shape-v1' ||
      !value.parameters || typeof value.parameters !== 'object' || Array.isArray(value.parameters)) throw new Error('Modèle de visage inconnu.');
  const parameters = value.parameters as Record<string, unknown>;
  if (Object.keys(parameters).sort().join('|') !== FACE_CONTROLS.map(control => control.id).sort().join('|') ||
      FACE_CONTROLS.some(({ id }) => typeof parameters[id] !== 'number' || !Number.isFinite(parameters[id]) || Math.abs(parameters[id] as number) > 1)) throw new Error('Réglages du visage hors limites.');
  return structuredClone(value) as unknown as FaceProfile;
}
