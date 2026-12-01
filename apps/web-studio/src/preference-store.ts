/**
 * Lecture et écriture tolérantes des préférences locales (hors look et projet). Les clés restent déclarées dans leur
 * module et inscrites dans `storage-keys.ts`. Un stockage indisponible (navigation privée, données bloquées) ou une
 * valeur corrompue ne lève jamais : la lecture rend `null` ou le repli, l'écriture garde le choix pour la session.
 */
export function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function writePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Stockage indisponible : choix conservé pour cette session. */
  }
}
/** Identifiant connu, sinon `fallback`. */
export function readChoice<T extends string>(key: string, valid: (value: unknown) => value is T, fallback: T): T {
  const saved = readPreference(key);
  return valid(saved) ? saved : fallback;
}
/**
 * `normalize(JSON.parse(valeur ?? 'null'))`. Toute exception (stockage, JSON, normalisation) rend `fallback()`,
 * exactement comme les anciens blocs `try … catch` de chaque module.
 */
export function readJSONPreference<T>(
  key: string,
  normalize: (value: unknown) => T,
  fallback: () => T,
  legacyKey?: string,
): T {
  try {
    const saved = localStorage.getItem(key) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
    return normalize(JSON.parse(saved ?? 'null'));
  } catch {
    return fallback();
  }
}
export function writeJSONPreference(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Stockage indisponible : choix conservé pour cette session. */
  }
}
