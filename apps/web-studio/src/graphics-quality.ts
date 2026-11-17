/**
 * graphics-quality-v1 : plafonds de rendu par niveau. Réglage d'affichage, hors look et hors projet.
 * Un niveau ne modifie aucune préférence : il borne ce que le studio affiche, et « Élevé » rend tout ce qui est réglé.
 */
export const GRAPHICS_LEVELS = [
  { id: 'auto', label: 'Auto · 30 FPS', hint: 'ajuste la résolution, les fibres et les ombres de contact pour viser 30 images par seconde' },
  { id: 'low', label: 'Bas', hint: 'résolution réduite, sans fibres de cheveux, ombres de contact ni peau vivante' },
  { id: 'medium', label: 'Moyen', hint: 'résolution intermédiaire et fibres de cheveux allégées' },
  { id: 'high', label: 'Élevé', hint: 'tout ce qui est réglé est affiché' },
] as const;
export type GraphicsLevel = typeof GRAPHICS_LEVELS[number]['id'];
export interface GraphicsProfile { pixelRatio: number; fibres: number; ambientOcclusion: boolean; skinShading: boolean }
export const GRAPHICS: Readonly<Record<Exclude<GraphicsLevel, 'auto'>, GraphicsProfile>> = Object.freeze({
  low: { pixelRatio: 1, fibres: 0, ambientOcclusion: false, skinShading: false },
  medium: { pixelRatio: 1.25, fibres: .6, ambientOcclusion: true, skinShading: true },
  // Les valeurs historiques du studio : absent des options, le niveau vaut « Élevé ».
  high: { pixelRatio: 1.5, fibres: 1, ambientOcclusion: true, skinShading: true },
});
export const isGraphicsLevel = (value: unknown): value is GraphicsLevel => GRAPHICS_LEVELS.some(level => level.id === value);
export const graphicsProfile = (level?: GraphicsLevel): GraphicsProfile => GRAPHICS[level === 'auto' ? 'high' : level ?? 'high'];

export const MOBILE_LAYOUT = '(max-width: 800px), (pointer: coarse) and (max-width: 1100px) and (max-height: 600px)';

const KEY = 'makeup-lab.graphics.v1';
export function preferredGraphics(): GraphicsLevel {
  const fallback = typeof matchMedia !== 'undefined' && matchMedia(MOBILE_LAYOUT).matches ? 'auto' : 'high';
  try { const saved = localStorage.getItem(KEY); return isGraphicsLevel(saved) ? saved : fallback; } catch { return fallback; }
}
export function rememberGraphics(level: GraphicsLevel) {
  try { localStorage.setItem(KEY, level); } catch { /* Choix conservé pour cette session. */ }
}
