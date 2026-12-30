import { readChoice, writePreference } from './preference-store';
/**
 * graphics-quality-v1 : plafonds de rendu par niveau. Réglage d'affichage, hors look et hors projet.
 * Un niveau ne modifie aucune préférence : il borne ce que le studio affiche, et « Élevé » rend tout ce qui est réglé.
 */
export const GRAPHICS_LEVELS = [
  {
    id: 'auto',
    label: 'Auto · 30 FPS',
    hint: 'ajuste la résolution, les fibres et les ombres de contact pour viser 30 images par seconde',
  },
  { id: 'low', label: 'Bas', hint: 'résolution réduite, sans fibres de cheveux, ombres de contact ni peau vivante' },
  { id: 'medium', label: 'Moyen', hint: 'résolution intermédiaire et fibres de cheveux allégées' },
  { id: 'high', label: 'Élevé', hint: 'tout ce qui est réglé est affiché' },
] as const;
export type GraphicsLevel = (typeof GRAPHICS_LEVELS)[number]['id'];
export interface GraphicsProfile {
  pixelRatio: number;
  fibres: number;
  ambientOcclusion: boolean;
  skinShading: boolean;
  shadowMapSize: number;
  antialias: boolean;
}
export const GRAPHICS: Readonly<Record<Exclude<GraphicsLevel, 'auto'>, GraphicsProfile>> = Object.freeze({
  low: {
    pixelRatio: 1,
    fibres: 0,
    ambientOcclusion: false,
    skinShading: false,
    shadowMapSize: 512,
    antialias: false,
  },
  medium: {
    pixelRatio: 1.25,
    fibres: 0.6,
    ambientOcclusion: true,
    skinShading: true,
    shadowMapSize: 1024,
    antialias: true,
  },
  // Les valeurs historiques du studio : absent des options, le niveau vaut « Élevé ».
  high: {
    pixelRatio: 1.5,
    fibres: 1,
    ambientOcclusion: true,
    skinShading: true,
    shadowMapSize: 2048,
    antialias: true,
  },
});
export const isGraphicsLevel = (value: unknown): value is GraphicsLevel =>
  GRAPHICS_LEVELS.some(level => level.id === value);
export const graphicsProfile = (level?: GraphicsLevel): GraphicsProfile =>
  GRAPHICS[level === 'auto' ? 'high' : (level ?? 'high')];

export const MOBILE_LAYOUT = '(max-width: 800px), (pointer: coarse) and (max-width: 1100px) and (max-height: 600px)';

const CONSTRAINED_GPU =
  /\b(intel\b.*\b(uhd|hd graphics|iris)|adreno|mali|powervr|swiftshader|llvmpipe|microsoft basic render)\b/i;

export interface AdapterHint {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

export function isConstrainedAdapter(info?: AdapterHint | null): boolean {
  if (!info) return false;
  const label = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ');
  return label.length > 0 && CONSTRAINED_GPU.test(label);
}

export function isConstrainedDevice(adapter?: AdapterHint | null): boolean {
  if (isConstrainedAdapter(adapter)) return true;
  if (typeof matchMedia !== 'undefined' && matchMedia(MOBILE_LAYOUT).matches) return true;
  if (typeof navigator !== 'undefined') {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof memory === 'number' && memory > 0 && memory <= 4) return true;
    if (
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency > 0 &&
      navigator.hardwareConcurrency <= 4
    )
      return true;
  }
  return false;
}

const KEY = 'makeup-lab.graphics.v1';
export function preferredGraphics(): GraphicsLevel {
  const fallback = isConstrainedDevice() ? 'auto' : 'high';
  return readChoice(KEY, isGraphicsLevel, fallback);
}
export function rememberGraphics(level: GraphicsLevel) {
  writePreference(KEY, level);
}
