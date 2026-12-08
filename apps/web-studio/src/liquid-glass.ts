import { readChoice, readPreference, writePreference } from './preference-store';

/** Préférence d'apparence des surfaces immersives Miroir de loge (lot 34), hors look et hors projet. */
export const LIQUID_GLASS_KEY = 'makeup-lab.liquid-glass.v1';
export const LIQUID_GLASS_MODES = ['glass', 'solid'] as const;
export type LiquidGlassMode = (typeof LIQUID_GLASS_MODES)[number];
export const isLiquidGlassMode = (value: unknown): value is LiquidGlassMode =>
  LIQUID_GLASS_MODES.includes(value as LiquidGlassMode);
export const preferredLiquidGlass = (): LiquidGlassMode => readChoice(LIQUID_GLASS_KEY, isLiquidGlassMode, 'glass');
export const rememberLiquidGlass = (mode: LiquidGlassMode) => writePreference(LIQUID_GLASS_KEY, mode);
/** Vrai si l'utilisateur a déjà choisi explicitement Verre liquide ou Opaque dans le studio. */
export const hasLiquidGlassChoice = () => readPreference(LIQUID_GLASS_KEY) !== null;
/**
 * Opaque seulement si l'utilisateur le choisit (glass-default-v2, 8 décembre 2026, à sa demande : « Interface
 * opaque » vaut Non par défaut, même quand le système demande moins de transparence). Le verre fumé reste lisible
 * dans les deux modes ; `reducedTransparency` et `explicitChoice` sont gardés pour les appelants existants.
 */
export const shouldUseSolidUi = (mode: LiquidGlassMode, _reducedTransparency = false, _explicitChoice = false) =>
  mode === 'solid';

/** Seuils de détection d'un clic droit bref (sans glisser : préserve le panoramique OrbitControls). */
export const RIGHT_CLICK_MAX_MOVE_PX = 5;
export const RIGHT_CLICK_MAX_MS = 350;

export interface RightClickSample {
  x: number;
  y: number;
  time: number;
}

export function isBriefRightClick(start: RightClickSample | null, end: RightClickSample): boolean {
  if (!start) return false;
  const elapsed = end.time - start.time;
  if (!(elapsed >= 0) || elapsed >= RIGHT_CLICK_MAX_MS) return false;
  return Math.hypot(end.x - start.x, end.y - start.y) < RIGHT_CLICK_MAX_MOVE_PX;
}

/** Recale un popover flottant pour qu'il ne déborde jamais de la fenêtre visible. */
export function clampPopoverPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportW: number,
  viewportH: number,
  margin = 12,
): { left: number; top: number } {
  const maxLeft = Math.max(margin, viewportW - width - margin);
  const maxTop = Math.max(margin, viewportH - height - margin);
  return {
    left: Math.round(Math.min(maxLeft, Math.max(margin, x))),
    top: Math.round(Math.min(maxTop, Math.max(margin, y))),
  };
}

/** Orientation directe de la keyLight (azimut et élévation en degrés), sans effet sur MakeupLook. */
export interface DirectLightAngles {
  azimuth: number;
  elevation: number;
}
export const DIRECT_LIGHT_LIMITS = {
  azimuth: { min: -135, max: 135 },
  elevation: { min: -25, max: 75 },
} as const;

export function clampDirectLight(angles: DirectLightAngles): DirectLightAngles {
  const azimuth = Number.isFinite(angles.azimuth)
    ? Math.min(DIRECT_LIGHT_LIMITS.azimuth.max, Math.max(DIRECT_LIGHT_LIMITS.azimuth.min, angles.azimuth))
    : 0;
  const elevation = Number.isFinite(angles.elevation)
    ? Math.min(DIRECT_LIGHT_LIMITS.elevation.max, Math.max(DIRECT_LIGHT_LIMITS.elevation.min, angles.elevation))
    : 20;
  return { azimuth: Math.round(azimuth * 10) / 10, elevation: Math.round(elevation * 10) / 10 };
}

/** Direction unitaire (x droite, y haut, z face) depuis azimut et élévation en degrés. */
export function directLightDirection(azimuthDeg: number, elevationDeg: number): [number, number, number] {
  const clamped = clampDirectLight({ azimuth: azimuthDeg, elevation: elevationDeg });
  const az = (clamped.azimuth * Math.PI) / 180;
  const el = (clamped.elevation * Math.PI) / 180;
  const cosEl = Math.cos(el);
  return [cosEl * Math.sin(az), Math.sin(el), cosEl * Math.cos(az)];
}

/** Extrait l'azimut et l'élévation (degrés) d'un vecteur directionnel de préréglage. */
export function directionToDirectLight(direction: readonly [number, number, number]): DirectLightAngles {
  const [x, y, z] = direction;
  const length = Math.hypot(x, y, z) || 1;
  const nx = x / length,
    ny = Math.max(-1, Math.min(1, y / length)),
    nz = z / length;
  return clampDirectLight({
    azimuth: (Math.atan2(nx, nz) * 180) / Math.PI,
    elevation: (Math.asin(ny) * 180) / Math.PI,
  });
}
