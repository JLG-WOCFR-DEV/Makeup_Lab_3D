/**
 * MetaHuman faces offered by the studio. MakeupNeutral is the qualified reference; the
 * others are Epic presets sharing its topology, UV0 and transferred UV1, so one look lands
 * on the same corners of every face. A display choice, outside the look and the project.
 */
export const METAHUMAN_FACES = [
  { id: 'makeup-neutral', label: 'Neutre' },
  { id: 'vivian', label: 'Vivian' },
  { id: 'aoi', label: 'Aoi' },
  { id: 'lani', label: 'Lani' },
  { id: 'zuri', label: 'Zuri' },
  { id: 'aera', label: 'Aera' },
  { id: 'asha', label: 'Asha' },
  { id: 'ada', label: 'Ada' },
  { id: 'tuya', label: 'Tuya' },
] as const;
export type MetaHumanFaceId = typeof METAHUMAN_FACES[number]['id'];
const PREFERENCE_KEY = 'makeup-lab.face.v1';

export function isMetaHumanFace(value: unknown): value is MetaHumanFaceId {
  return METAHUMAN_FACES.some(face => face.id === value);
}
export function metaHumanFaceLabel(id: MetaHumanFaceId) { return METAHUMAN_FACES.find(face => face.id === id)!.label; }
export function faceDirectory(id: MetaHumanFaceId) { return `/assets/avatars/${id}/`; }
export function preferredMetaHumanFace(): MetaHumanFaceId {
  try { const saved = localStorage.getItem(PREFERENCE_KEY); return isMetaHumanFace(saved) ? saved : 'makeup-neutral'; }
  catch { return 'makeup-neutral'; }
}
export function rememberMetaHumanFace(id: MetaHumanFaceId) {
  try { localStorage.setItem(PREFERENCE_KEY, id); } catch { /* Session preference still works. */ }
}
