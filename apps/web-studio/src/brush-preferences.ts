/** Pinceau illimité : recharge automatique au début de chaque geste de dépôt. Préférence locale, hors look et projet. */
const UNLIMITED_KEY = 'makeup-lab.brush-unlimited.v1';

export function preferredBrushUnlimited(): boolean {
  try { return localStorage.getItem(UNLIMITED_KEY) !== 'false'; } catch { return true; }
}
export function rememberBrushUnlimited(enabled: boolean) {
  try { localStorage.setItem(UNLIMITED_KEY, String(enabled)); } catch { /* Choix conservé pour cette session. */ }
}
