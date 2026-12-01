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
export type FaceControl = (typeof FACE_CONTROLS)[number]['id'];
export type FaceParameters = Record<FaceControl, number>;
export const FACE_DETAIL_CONTROLS = [
  { id: 'eyeRoundness', label: 'Rondeur des yeux', group: 'Yeux' },
  { id: 'upperLidDrop', label: 'Paupières tombantes', group: 'Yeux' },
  { id: 'lidHood', label: 'Recouvrement des paupières', group: 'Yeux' },
  { id: 'eyeProjection', label: 'Relief des yeux', group: 'Yeux' },
  { id: 'lipFullness', label: 'Épaisseur des lèvres', group: 'Bouche' },
] as const;
export const FACE_HEAD_CONTROLS = [
  { id: 'headWidth', label: 'Largeur de la tête entière', group: 'Tête entière' },
  { id: 'headHeight', label: 'Hauteur de la tête entière', group: 'Tête entière' },
  { id: 'headDepth', label: 'Profondeur du crâne', group: 'Tête entière' },
  { id: 'templeWidth', label: 'Largeur des tempes', group: 'Visage' },
  { id: 'cheekboneHeight', label: 'Hauteur des pommettes', group: 'Visage' },
  { id: 'chinWidth', label: 'Largeur du menton', group: 'Visage' },
  { id: 'chinLength', label: 'Hauteur du menton', group: 'Visage' },
  { id: 'chinProjection', label: 'Projection du menton', group: 'Visage' },
  { id: 'noseProjection', label: 'Projection du nez', group: 'Nez' },
  { id: 'noseTip', label: 'Inclinaison de la pointe', group: 'Nez' },
] as const;
export const FACE_V2_CONTROLS = [...FACE_CONTROLS, ...FACE_DETAIL_CONTROLS] as const;
export const ALL_FACE_CONTROLS = [...FACE_V2_CONTROLS, ...FACE_HEAD_CONTROLS] as const;
export type FaceDetailControl = (typeof FACE_DETAIL_CONTROLS)[number]['id'];
export type FaceHeadControl = (typeof FACE_HEAD_CONTROLS)[number]['id'];
export type AnyFaceControl = FaceControl | FaceDetailControl | FaceHeadControl;
export interface FaceProfileV1 {
  model: 'local-face-shape-v1';
  parameters: FaceParameters;
}
export interface FaceProfileV2 {
  model: 'local-face-shape-v2';
  parameters: FaceParameters & Record<FaceDetailControl, number>;
}
export interface FaceProfileV3 {
  model: 'local-face-shape-v3';
  parameters: FaceProfileV2['parameters'] & Record<FaceHeadControl, number>;
}
export type FaceProfile = FaceProfileV1 | FaceProfileV2 | FaceProfileV3;
export function neutralFaceProfile(): FaceProfileV1 {
  return {
    model: 'local-face-shape-v1',
    parameters: Object.fromEntries(FACE_CONTROLS.map(control => [control.id, 0])) as FaceParameters,
  };
}
/** Reading v1 never upgrades or reinterprets it; new fields are exactly zero. */
export function faceParameter(profile: FaceProfile, id: AnyFaceControl): number {
  return (profile.parameters as Partial<Record<AnyFaceControl, number>>)[id] ?? 0;
}
export function detailedFaceProfile(source: FaceProfile): FaceProfileV2 {
  const profile = parseFaceProfile(source);
  if (profile.model === 'local-face-shape-v3')
    throw new Error('Un profil de tête v3 ne peut pas être réduit implicitement en v2.');
  return {
    model: 'local-face-shape-v2',
    parameters: Object.fromEntries(
      FACE_V2_CONTROLS.map(({ id }) => [id, faceParameter(profile, id)]),
    ) as FaceProfileV2['parameters'],
  };
}
/** Upgrade explicit only: all historical coefficients and missing fields are preserved. */
export function completeFaceProfile(source: FaceProfile): FaceProfileV3 {
  const profile = parseFaceProfile(source);
  return {
    model: 'local-face-shape-v3',
    parameters: Object.fromEntries(
      ALL_FACE_CONTROLS.map(({ id }) => [id, faceParameter(profile, id)]),
    ) as FaceProfileV3['parameters'],
  };
}
export function withFaceParameter(source: FaceProfile, id: AnyFaceControl, value: number): FaceProfile {
  const profile =
    id in source.parameters
      ? structuredClone(source)
      : FACE_HEAD_CONTROLS.some(control => control.id === id)
        ? completeFaceProfile(source)
        : detailedFaceProfile(source);
  (profile.parameters as Record<AnyFaceControl, number>)[id] = value;
  return parseFaceProfile(profile);
}
export function parseFaceProfile(source: unknown): FaceProfile {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Profil de visage invalide.');
  const value = source as Record<string, unknown>;
  if (
    Object.keys(value).sort().join('|') !== 'model|parameters' ||
    !['local-face-shape-v1', 'local-face-shape-v2', 'local-face-shape-v3'].includes(value.model as string) ||
    !value.parameters ||
    typeof value.parameters !== 'object' ||
    Array.isArray(value.parameters)
  )
    throw new Error('Modèle de visage inconnu.');
  const parameters = value.parameters as Record<string, unknown>;
  const controls =
    value.model === 'local-face-shape-v1'
      ? FACE_CONTROLS
      : value.model === 'local-face-shape-v2'
        ? FACE_V2_CONTROLS
        : ALL_FACE_CONTROLS;
  if (
    Object.keys(parameters).sort().join('|') !==
      controls
        .map(control => control.id)
        .sort()
        .join('|') ||
    controls.some(
      ({ id }) =>
        typeof parameters[id] !== 'number' ||
        !Number.isFinite(parameters[id]) ||
        Math.abs(parameters[id] as number) > 1,
    )
  )
    throw new Error('Réglages du visage hors limites.');
  return structuredClone(value) as unknown as FaceProfile;
}
