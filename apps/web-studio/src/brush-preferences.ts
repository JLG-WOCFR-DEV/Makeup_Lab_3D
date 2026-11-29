import { readPreference, writePreference } from './preference-store';
/** Pinceau illimité : recharge automatique au début de chaque geste de dépôt. Préférence locale, hors look et projet. */
const UNLIMITED_KEY = 'makeup-lab.brush-unlimited.v1';

export function preferredBrushUnlimited(): boolean {
  return readPreference(UNLIMITED_KEY) !== 'false';
}
export function rememberBrushUnlimited(enabled: boolean) {
  writePreference(UNLIMITED_KEY, String(enabled));
}
