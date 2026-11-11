import type { HairFibreMode } from './hair-fibres';
import type { HairShadingModel } from './hair-shading';

/**
 * render-quality-v1 : trois niveaux d'affichage web qui regroupent des préférences de rendu existantes, plus la
 * densité de pixels. Aucun niveau ne touche au look, à ses champs, au projet ni aux modèles versionnés : choisir un
 * niveau écrit les préférences qu'il nomme, comme le bouton d'apparence d'un portrait. Un réglage fin ensuite affiche
 * Personnalisé. Modifier un niveau exige un nouveau modèle.
 */
export const RENDER_QUALITY_MODEL = 'render-quality-v1';

export interface RenderQualitySettings {
  /** Densité de pixels maximale ; l'écran réel la limite aussi (1 sur un écran standard). */
  pixelRatio: number;
  hairShading: HairShadingModel;
  hairFibres: number;
  hairFibreMode: HairFibreMode;
  ambientOcclusion: boolean;
}
export const RENDER_QUALITIES = [
  { id: 'high', label: 'Haut', hint: 'Rendu complet : Retina jusqu’à 1,5×, cheveux v16 avec toutes leurs fibres, ombres de contact.',
    settings: { pixelRatio: 1.5, hairShading: 'hair-shading-v16', hairFibres: 1, hairFibreMode: 'full', ambientOcclusion: true } },
  { id: 'medium', label: 'Moyen', hint: 'Densité 1,25×, fibres en volume seulement à la lisière ; mêmes matières, ombres de contact gardées.',
    settings: { pixelRatio: 1.25, hairShading: 'hair-shading-v16', hairFibres: 1, hairFibreMode: 'edges', ambientOcclusion: true } },
  { id: 'low', label: 'Bas', hint: 'Densité 1×, cheveux en cartes sans fibres en volume, sans ombres de contact. Pour les ordinateurs modestes et les tablettes.',
    settings: { pixelRatio: 1, hairShading: 'hair-shading-v16', hairFibres: 0, hairFibreMode: 'full', ambientOcclusion: false } },
] as const satisfies readonly { id: string; label: string; hint: string; settings: RenderQualitySettings }[];
export type RenderQuality = typeof RENDER_QUALITIES[number]['id'];
export const PIXEL_RATIOS = [
  { value: '1.5', label: 'Fine · 1,5×' }, { value: '1.25', label: 'Intermédiaire · 1,25×' }, { value: '1', label: 'Standard · 1×' },
] as const;
export const DEFAULT_PIXEL_RATIO = 1.5;

export const isRenderQuality = (value: unknown): value is RenderQuality => RENDER_QUALITIES.some(level => level.id === value);
export const renderQuality = (id: RenderQuality) => RENDER_QUALITIES.find(level => level.id === id)!;
export function pixelRatioCap(value: unknown) {
  const ratio = Number(value);
  return PIXEL_RATIOS.some(entry => Number(entry.value) === ratio) ? ratio : DEFAULT_PIXEL_RATIO;
}

/** Niveau que reproduisent exactement les réglages courants, sinon `custom`. */
export function renderQualityOf(current: Partial<RenderQualitySettings>): RenderQuality | 'custom' {
  const value = { pixelRatio: pixelRatioCap(current.pixelRatio), hairShading: current.hairShading ?? 'hair-shading-v16', hairFibres: current.hairFibres ?? 1,
    hairFibreMode: current.hairFibreMode ?? 'full', ambientOcclusion: current.ambientOcclusion ?? true };
  const level = RENDER_QUALITIES.find(({ settings }) => (Object.keys(settings) as (keyof RenderQualitySettings)[])
    .every(key => key === 'hairFibres' ? Math.abs(settings[key] - value[key]) < 1e-6 : settings[key] === value[key]));
  return level?.id ?? 'custom';
}

const PIXEL_RATIO_KEY = 'makeup-lab.pixel-ratio.v1';
/** Préférence locale, hors look et projet ; sans choix enregistré, 1,5× comme avant. */
export function preferredPixelRatio() {
  try { return pixelRatioCap(localStorage.getItem(PIXEL_RATIO_KEY) ?? DEFAULT_PIXEL_RATIO); } catch { return DEFAULT_PIXEL_RATIO; }
}
export function rememberPixelRatio(ratio: number) {
  try { localStorage.setItem(PIXEL_RATIO_KEY, String(pixelRatioCap(ratio))); } catch { /* Choix conservé pour cette session. */ }
}
