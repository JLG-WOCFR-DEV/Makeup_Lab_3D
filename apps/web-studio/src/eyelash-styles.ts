import { eyelashColor, eyelashColorIntensity, type EyelashColor } from './eyelash-color';

/** Proportions artistiques, relatives aux cils ajustés à chaque visage. Hors MakeupLook. */
export const EYELASH_STYLES = [
  { id: 'natural', label: 'Naturels · Classiques', length: 1, thickness: 1, density: 1, outer: 0, curl: 0, wisps: 0 },
  { id: 'short', label: 'Naturels · Courts', length: 0.78, thickness: 0.9, density: 0.88, outer: 0, curl: 0, wisps: 0 },
  {
    id: 'full',
    label: 'Naturels · Fournis',
    length: 1.08,
    thickness: 1.08,
    density: 1.35,
    outer: 0,
    curl: 0.0003,
    wisps: 0,
  },
  {
    id: 'wispy',
    label: 'Faux cils · Légers',
    length: 1.3,
    thickness: 1.05,
    density: 1.65,
    outer: 0,
    curl: 0.0007,
    wisps: 0.2,
  },
  {
    id: 'cat-eye',
    label: 'Faux cils · Œil de biche',
    length: 0.95,
    thickness: 1.12,
    density: 1.8,
    outer: 0.6,
    curl: 0.0005,
    wisps: 0.06,
  },
  {
    id: 'volume',
    label: 'Faux cils · Volume',
    length: 1.38,
    thickness: 1.18,
    density: 2.1,
    outer: 0,
    curl: 0.001,
    wisps: 0.08,
  },
] as const;
export type EyelashStyleId = (typeof EYELASH_STYLES)[number]['id'];
export interface EyelashRowSettings {
  length: number;
  thickness: number;
  density: number;
  curl: number;
}
export interface EyelashRowAppearance extends EyelashRowSettings {
  style: EyelashStyleId;
  color: EyelashColor;
  colorIntensity: number;
}
export type EyelashRow = 'upper' | 'lower';
/** Les champs communs restent lisibles pour les préférences et appelants v1–v3. */
export interface EyelashSettings extends Partial<EyelashRowSettings> {
  style?: EyelashStyleId;
  upper?: Partial<EyelashRowAppearance>;
  lower?: Partial<EyelashRowAppearance>;
}
export interface ResolvedEyelashSettings {
  upper: EyelashRowAppearance;
  lower: EyelashRowAppearance;
}
export const EYELASH_STYLE_MODEL = 'eyelash-styles-v4';
export const EYELASH_LIMITS = { length: [0.6, 1.5], thickness: [0.6, 1.6], density: [0.5, 1.8], curl: [0, 2] } as const;
export const DEFAULT_EYELASH_ROW: EyelashRowSettings = { length: 1, thickness: 1, density: 1, curl: 1 };
// Valeurs communes historiques : leur normalisation produit deux rangées distinctes.
export const DEFAULT_EYELASHES = { style: 'natural' as const, ...DEFAULT_EYELASH_ROW };
export const isEyelashStyle = (value: unknown): value is EyelashStyleId =>
  EYELASH_STYLES.some(style => style.id === value);
export function eyelashSettings(input?: Partial<EyelashSettings> | null): ResolvedEyelashSettings {
  const number = (row: EyelashRow, key: keyof EyelashRowSettings) => {
    const specific = input?.[row]?.[key];
    const value = specific === undefined ? input?.[key] : specific,
      [min, max] = EYELASH_LIMITS[key];
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.max(min, Math.min(max, value)) * 100) / 100
      : 1;
  };
  const row = (name: EyelashRow): EyelashRowAppearance => {
    // Jusqu'en v3, le style commun ne transformait que le haut. Le bas doit garder son apparence.
    const style = input?.[name]?.style ?? (name === 'upper' ? input?.style : undefined);
    return {
      style: isEyelashStyle(style) ? style : 'natural',
      color: eyelashColor(input?.[name]?.color),
      colorIntensity: eyelashColorIntensity(input?.[name]?.colorIntensity),
      length: number(name, 'length'),
      thickness: number(name, 'thickness'),
      density: number(name, 'density'),
      curl: number(name, 'curl'),
    };
  };
  return { upper: row('upper'), lower: row('lower') };
}
export const eyelashSettingsKey = (settings?: EyelashSettings) => JSON.stringify(eyelashSettings(settings));
/** Une couleur seule ne reconstruit ni les tubes, ni la morphologie, ni le coiffage. */
export function eyelashGeometryKey(settings?: EyelashSettings) {
  const { upper, lower } = eyelashSettings(settings);
  const shape = ({ color: _color, colorIntensity: _colorIntensity, ...rest }: EyelashRowAppearance) => rest;
  return JSON.stringify({ upper: shape(upper), lower: shape(lower) });
}
