import type { MakeupProject } from '../../../packages/project-io/src/archive';
import { neutralFaceProfile, parseFaceProfile, completeFaceProfile } from '../../../packages/domain/src/face-profile';
import { hasMakeupFx } from '../../../packages/domain/src/makeup-fx';
import { LEGACY_STORAGE_KEY } from './project-storage';
import { STORAGE_KEYS, USER_CREATIONS } from './storage-keys';

/**
 * reset-defaults-v1 : remet le studio comme à la première ouverture. Les réglages sont effacés (chaque module retrouve
 * son origine en lisant une clé absente) ; ce que l'utilisateur a créé (`USER_CREATIONS`, looks, coiffures) reste.
 * L'étude ouverte et celle d'« Enregistrer », qui se rouvre seule au démarrage, sont d'abord rangées dans Mes looks :
 * tant que ce rangement n'a pas réussi, rien n'est effacé.
 */
export const RESET_KEYS: readonly string[] = Object.entries(STORAGE_KEYS)
  .filter(([key, { kind }]) => kind !== 'database' && key !== LEGACY_STORAGE_KEY && !USER_CREATIONS.has(key))
  .map(([key]) => key);

/** Les anciennes clés partent aussi : elles sont relues quand la clé courante manque. */
export function clearSettings(storage: Pick<Storage, 'removeItem'> = localStorage) {
  for (const key of RESET_KEYS) storage.removeItem(key);
}

type Study = Pick<MakeupProject, 'look' | 'faceProfile'>;
const faceKey = (profile: Study['faceProfile']) =>
  JSON.stringify(completeFaceProfile(parseFaceProfile(profile ?? neutralFaceProfile())));
/** Un geste, un strass ou un visage modifié : une étude vide n'encombre pas Mes looks. */
export function worthKeeping({ look, faceProfile }: Study) {
  return (
    look.strokes.length > 0 ||
    (hasMakeupFx(look) && look.faceGems.length > 0) ||
    faceKey(faceProfile) !== faceKey(undefined)
  );
}
export const sameStudy = (a: Study, b: Study) =>
  JSON.stringify(a.look) === JSON.stringify(b.look) && faceKey(a.faceProfile) === faceKey(b.faceProfile);

/** `saved` : l'étude d'« Enregistrer », rangée à côté de l'étude ouverte ; les deux titres se distinguent. */
export const shelvedTitle = (title: string, saved = false) =>
  `Avant réinitialisation${saved ? ' (enregistrée)' : ''} · ${title.trim() || 'Étude'}`;

export interface ResetPorts<Thumbnail> {
  capture: () => Promise<{ project: MakeupProject; thumbnail?: Thumbnail }>;
  /** Étude d'« Enregistrer » ; `null` sans étude, ou si elle est illisible : elle reste alors en place. */
  saved: () => Promise<{ project: MakeupProject; bytes: Uint8Array } | null>;
  shelve: (title: string, project: MakeupProject, bytes?: Uint8Array, thumbnail?: Thumbnail) => Promise<unknown>;
  removeSaved: () => Promise<unknown>;
  storage: Pick<Storage, 'getItem' | 'removeItem'>;
}
/** Range les études, puis efface les réglages. Toute erreur survient avant le premier effacement. */
export async function resetToDefaults<Thumbnail>(ports: ResetPorts<Thumbnail>) {
  const { project, thumbnail } = await ports.capture(),
    saved = await ports.saved();
  let shelved = 0;
  if (saved && worthKeeping(saved.project) && !sameStudy(saved.project, project)) {
    await ports.shelve(shelvedTitle(saved.project.look.title, true), saved.project, saved.bytes);
    shelved++;
  }
  if (worthKeeping(project)) {
    await ports.shelve(shelvedTitle(project.look.title), project, undefined, thumbnail);
    shelved++;
  }
  if (saved) await ports.removeSaved();
  // L'ancien look JSON ne s'ouvre pas depuis Mes looks : il ne part que si l'étude rangée est bien la sienne.
  if (worthKeeping(project) && legacyLookId(ports.storage) === project.look.id)
    ports.storage.removeItem(LEGACY_STORAGE_KEY);
  clearSettings(ports.storage);
  return shelved;
}
function legacyLookId(storage: Pick<Storage, 'getItem'>) {
  try {
    return (JSON.parse(storage.getItem(LEGACY_STORAGE_KEY) ?? 'null') as { id?: unknown } | null)?.id ?? null;
  } catch {
    return null;
  }
}
