import { readJSONPreference, writeJSONPreference } from './preference-store';

/**
 * shade-shortcuts-v1 (lot 6) : teintes favorites et récentes du nuancier, par identifiant de produit du catalogue.
 * Préférence d'interface, hors look et hors projet : elle ne réserve rien et n'ajoute aucun produit à l'étude.
 * Un petit magasin partagé garde l'inspecteur et l'étagère d'accord dans la même page.
 */
export const SHADES_KEY = 'makeup-lab.shades.v1';
export const MAX_RECENT_SHADES = 6;
export const MAX_FAVORITE_SHADES = 24;
export interface ShadeShortcuts {
  favorites: readonly string[];
  recent: readonly string[];
}

const ids = (value: unknown, limit: number) =>
  Array.isArray(value)
    ? [
        ...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 120)),
      ].slice(0, limit)
    : [];
export function normalizeShades(value: unknown): ShadeShortcuts {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { favorites: ids(source.favorites, MAX_FAVORITE_SHADES), recent: ids(source.recent, MAX_RECENT_SHADES) };
}
const EMPTY: ShadeShortcuts = { favorites: [], recent: [] };
let state: ShadeShortcuts | null = null;
const listeners = new Set<() => void>();
export function shadeShortcuts(): ShadeShortcuts {
  return (state ??= readJSONPreference(SHADES_KEY, normalizeShades, () => EMPTY));
}
export function subscribeShades(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function update(next: ShadeShortcuts) {
  state = next;
  writeJSONPreference(SHADES_KEY, next);
  listeners.forEach(listener => listener());
}

export function toggleFavoriteShade(id: string) {
  const { favorites, recent } = shadeShortcuts();
  update({
    recent,
    favorites: favorites.includes(id)
      ? favorites.filter(item => item !== id)
      : [id, ...favorites].slice(0, MAX_FAVORITE_SHADES),
  });
}
/** La teinte prise au pinceau passe en tête des récentes. */
export function recordRecentShade(id: string) {
  const { favorites, recent } = shadeShortcuts();
  if (recent[0] === id) return;
  update({ favorites, recent: [id, ...recent.filter(item => item !== id)].slice(0, MAX_RECENT_SHADES) });
}
/** Raccourcis montrés en tête : favoris d'abord, puis récentes qui ne sont pas déjà favorites, parmi `available`. */
export function shortcutShades(shades: ShadeShortcuts, available: ReadonlySet<string>, limit = 8) {
  const favorites = shades.favorites.filter(id => available.has(id));
  const recent = shades.recent.filter(id => available.has(id) && !favorites.includes(id));
  return [...favorites.map(id => ({ id, favorite: true })), ...recent.map(id => ({ id, favorite: false }))].slice(
    0,
    limit,
  );
}
/** Pour les tests : relit le stockage au prochain accès. */
export function resetShadeShortcutsCache() {
  state = null;
}
