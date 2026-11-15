/**
 * studio-light-v1 : rendering settings only, independent of the MakeupLook and its fields.
 * Every preset is lit in relative white; its colour temperature is applied afterwards as a
 * linear multiplier on the HDR image, which is exact for a single-spectrum illumination.
 */
export type LightingPreset = 'softbox' | 'raking' | 'neutral' | 'daylight' | 'office' | 'vanity' | 'ringlight' | 'evening'
  | 'butterfly' | 'clamshell' | 'rembrandt' | 'overcast' | 'sun' | 'golden' | 'stage' | 'backlight';
export type ToneMappingId = 'neutral' | 'agx' | 'aces';
type Vec3 = [number, number, number];

export interface EnvironmentPanel {
  /** Direction from the face toward the source, in studio space (+z faces the subject). */
  direction: Vec3; width: number; height: number; intensity: number; tint?: Vec3; shape?: 'panel' | 'ring' | 'bulbs' | 'dish' | 'disc';
}
export interface LightingDefinition {
  id: LightingPreset; label: string; hint: string; kelvin: number; exposureEV: number;
  /** Uniform emission of walls, ceiling and floor: the diffuse bounce of the room. */
  room: { walls: number; floor: number; tint?: Vec3 };
  panels: EnvironmentPanel[];
  /** Shadow-casting key, aligned with the main panel; fill stays in the environment. */
  key: { direction: Vec3; intensity: number; tint?: Vec3 };
  environmentIntensity: number;
}

// Ordre de définition historique ; l'affichage suit LIGHTING_ORDER.
const DEFINITIONS: readonly LightingDefinition[] = [
  { id: 'softbox', label: 'Studio doux', hint: 'Grande boîte à lumière, réflecteur opposé', kelvin: 5500, exposureEV: 0,
    room: { walls: .22, floor: .12 }, environmentIntensity: 1,
    panels: [{ direction: [-.55, .45, .7], width: 9, height: 11, intensity: 7 }, { direction: [.7, .05, .7], width: 7, height: 9, intensity: 1.8 },
      { direction: [.2, .8, -.55], width: 4, height: 4, intensity: 3 }],
    key: { direction: [-.55, .45, .7], intensity: 1.9 } },
  { id: 'raking', label: 'Lumière rasante', hint: 'Révèle le relief et les démarcations', kelvin: 4800, exposureEV: .2,
    room: { walls: .08, floor: .05 }, environmentIntensity: 1,
    panels: [{ direction: [-1, .25, .3], width: 2.5, height: 12, intensity: 9 }],
    key: { direction: [-1, .25, .3], intensity: 3 } },
  { id: 'neutral', label: 'Lumière neutre', hint: 'Faible contraste pour juger les teintes', kelvin: 6500, exposureEV: -.15,
    room: { walls: .85, floor: .55 }, environmentIntensity: 1,
    panels: [{ direction: [0, 1, .15], width: 14, height: 14, intensity: 1.6 }, { direction: [0, .1, 1], width: 12, height: 10, intensity: 1.2 }],
    key: { direction: [-.25, .5, .85], intensity: .45 } },
  { id: 'daylight', label: 'Fenêtre, lumière du jour', hint: 'Ciel diffus, rebond chaud de la pièce', kelvin: 6200, exposureEV: .3,
    room: { walls: .2, floor: .14, tint: [1.06, 1, .9] }, environmentIntensity: 1,
    panels: [{ direction: [.78, .22, .58], width: 12, height: 14, intensity: 6, tint: [.92, .98, 1.1] }],
    key: { direction: [.78, .22, .58], intensity: 1.5 } },
  { id: 'office', label: 'Bureau, néons', hint: 'Plafonnier : ombres sous les arcades', kelvin: 4000, exposureEV: .1,
    room: { walls: .3, floor: .2, tint: [1, 1.02, .97] }, environmentIntensity: 1,
    panels: [{ direction: [0, 1, .25], width: 6, height: 14, intensity: 5, tint: [.98, 1.04, .96] }, { direction: [0, .9, -.45], width: 6, height: 14, intensity: 3, tint: [.98, 1.04, .96] }],
    key: { direction: [.05, .95, .3], intensity: 1.6 } },
  { id: 'vanity', label: 'Miroir de loge', hint: 'Ampoules chaudes autour du miroir', kelvin: 2900, exposureEV: .6,
    room: { walls: .07, floor: .05 }, environmentIntensity: 1,
    panels: [{ direction: [0, .05, 1], width: 11, height: 13, intensity: 10, shape: 'bulbs' }],
    key: { direction: [0, .12, 1], intensity: 1.2 } },
  { id: 'ringlight', label: 'Ring light', hint: 'Lumière frontale plate, reflet circulaire', kelvin: 5600, exposureEV: .6,
    room: { walls: .1, floor: .06 }, environmentIntensity: 1,
    panels: [{ direction: [0, .02, 1], width: 6, height: 6, intensity: 14, shape: 'ring' }],
    key: { direction: [0, .03, 1], intensity: 1.5 } },
  { id: 'evening', label: 'Soirée tamisée', hint: 'Lampe chaude basse, contre-jour froid', kelvin: 2400, exposureEV: .55,
    room: { walls: .03, floor: .02 }, environmentIntensity: 1,
    panels: [{ direction: [.85, .1, .5], width: 4, height: 5, intensity: 8 }, { direction: [-.6, .35, -.7], width: 3, height: 9, intensity: 4, tint: [.5, .68, 1.6] }],
    key: { direction: [.85, .1, .5], intensity: 1.7 } },
  // Portrait set-ups: a beauty dish reads as a ring with a dark centre in the eyes.
  { id: 'butterfly', label: 'Beauty dish, papillon', hint: 'Source haute et frontale : ombre sous le nez, pommettes sculptées', kelvin: 5600, exposureEV: 0,
    room: { walls: .04, floor: .025 }, environmentIntensity: 1,
    panels: [{ direction: [0, .76, .65], width: 5, height: 5, intensity: 18, shape: 'dish' }],
    key: { direction: [0, .76, .65], intensity: 2.8 } },
  { id: 'clamshell', label: 'Clamshell beauté', hint: 'Beauty dish et réflecteur sous le menton : peau lissée, cernes adoucis', kelvin: 5600, exposureEV: 0,
    room: { walls: .08, floor: .05 }, environmentIntensity: 1,
    panels: [{ direction: [0, .58, .81], width: 5.5, height: 5.5, intensity: 16, shape: 'dish' }, { direction: [0, -.5, .87], width: 11, height: 3.5, intensity: 3.2 }],
    key: { direction: [0, .58, .81], intensity: 1.8 } },
  { id: 'rembrandt', label: 'Rembrandt', hint: 'Clé à 45° sans débouchage : triangle de lumière sous l’œil opposé', kelvin: 5200, exposureEV: .1,
    room: { walls: .02, floor: .015 }, environmentIntensity: 1,
    panels: [{ direction: [-.74, .45, .5], width: 4, height: 5.5, intensity: 14 }],
    key: { direction: [-.74, .45, .5], intensity: 3.4 } },
  // Outdoors: the room becomes sky and ground; the sun is a small disc carried by the key.
  { id: 'overcast', label: 'Ciel couvert', hint: 'Extérieur sans soleil : très diffus, légèrement froid', kelvin: 6800, exposureEV: .15,
    room: { walls: .55, floor: .2, tint: [.96, .99, 1.05] }, environmentIntensity: 1,
    panels: [{ direction: [0, 1, .1], width: 30, height: 30, intensity: 2.2 }, { direction: [0, .35, 1], width: 26, height: 9, intensity: 1.1 }],
    key: { direction: [.15, .9, .4], intensity: .35 } },
  { id: 'sun', label: 'Plein soleil', hint: 'Soleil haut et dur : ombres nettes, brillances et démarcations', kelvin: 5800, exposureEV: -.2,
    room: { walls: .12, floor: .16, tint: [.98, 1, .95] }, environmentIntensity: 1,
    panels: [{ direction: [0, 1, 0], width: 30, height: 30, intensity: 1.4, tint: [.62, .8, 1.35] }, { direction: [.32, .85, .42], width: 1.2, height: 1.2, intensity: 90, shape: 'disc' }],
    key: { direction: [.32, .85, .42], intensity: 3.6 } },
  { id: 'golden', label: 'Heure dorée', hint: 'Soleil bas et chaud de côté, ciel bleu en débouchage', kelvin: 3300, exposureEV: .2,
    room: { walls: .1, floor: .1, tint: [1.08, .98, .86] }, environmentIntensity: 1,
    panels: [{ direction: [-.4, .7, -.3], width: 26, height: 20, intensity: 1.3, tint: [.55, .75, 1.55] }, { direction: [.88, .14, .45], width: 1.8, height: 1.8, intensity: 40, shape: 'disc' }],
    key: { direction: [.88, .14, .45], intensity: 2.6 } },
  // Coloured gels: the key carries the magenta gel so its shadows match the source.
  { id: 'stage', label: 'Scène, gélatines', hint: 'Magenta de face, cyan en contre-jour : maquillage de soirée', kelvin: 6500, exposureEV: .15,
    room: { walls: .025, floor: .015 }, environmentIntensity: 1,
    panels: [{ direction: [-.72, .18, .67], width: 3, height: 10, intensity: 8, tint: [1.22, .68, 1.1] }, { direction: [.74, .22, -.63], width: 2.5, height: 11, intensity: 7, tint: [.3, .95, 1.6] }],
    key: { direction: [-.72, .18, .67], intensity: 1.6, tint: [1.22, .68, 1.1] } },
  // Lookdev des cheveux (9 novembre) : deux bandes derrière la tête, la clé sur la plus forte, un débouchage faible.
  // Les contours, les frisottis et la transmission des mèches deviennent lisibles ; ce n'est pas une ambiance de maquillage.
  { id: 'backlight', label: 'Contre-jour, cheveux', hint: 'Deux bandes derrière la tête et un faible débouchage : contours et transmission des cheveux', kelvin: 5600, exposureEV: .3,
    room: { walls: .03, floor: .02 }, environmentIntensity: 1,
    panels: [{ direction: [-.62, .42, -.66], width: 3, height: 10, intensity: 14 }, { direction: [.66, .3, -.69], width: 3, height: 10, intensity: 9 },
      { direction: [0, .12, 1], width: 12, height: 8, intensity: 1.2 }],
    key: { direction: [-.62, .42, -.66], intensity: 3.2 } },
];
/**
 * Du plus pratique pour se maquiller au plus stylisé : lumière frontale et teintes fidèles,
 * puis conditions réelles pour vérifier le résultat, puis ambiances de portrait et de soirée.
 */
export const LIGHTING_ORDER: readonly LightingPreset[] = [
  'ringlight', 'neutral', 'softbox', 'daylight', 'clamshell', 'vanity',
  'overcast', 'office', 'raking', 'butterfly', 'sun',
  'rembrandt', 'golden', 'evening', 'stage', 'backlight',
];
export const LIGHTING_PRESETS: readonly LightingDefinition[] = LIGHTING_ORDER.map(id => DEFINITIONS.find(preset => preset.id === id)!);
export const DEFAULT_LIGHTING: LightingPreset = 'ringlight';

export const TONE_MAPPINGS: readonly { id: ToneMappingId; label: string }[] = [
  { id: 'neutral', label: 'Fidèle · PBR Neutral' }, { id: 'agx', label: 'Photo · AgX' }, { id: 'aces', label: 'Cinéma · ACES' },
];
export const KELVIN_RANGE = { min: 2000, max: 10000 } as const;
/** Fraction of the illuminant tint compensated, as an eye or camera partially adapts. */
export const WHITE_ADAPTATION = .75;

export function lightingPreset(id: LightingPreset): LightingDefinition { return LIGHTING_PRESETS.find(preset => preset.id === id) ?? lightingPreset(DEFAULT_LIGHTING); }
export function isLightingPreset(value: unknown): value is LightingPreset { return LIGHTING_PRESETS.some(preset => preset.id === value); }
export function isToneMapping(value: unknown): value is ToneMappingId { return TONE_MAPPINGS.some(mode => mode.id === value); }

const luminance = ([r, g, b]: Vec3) => .2126 * r + .7152 * g + .0722 * b;
function planckianLinearSRGB(kelvin: number): Vec3 {
  // Kim et al. 2002 cubic fit of the Planckian locus (1667–25000 K), Y = 1, then XYZ → linear sRGB (D65).
  const t = Math.min(25000, Math.max(1667, kelvin));
  const x = t <= 4000 ? -.2661239e9 / t ** 3 - .2343589e6 / t ** 2 + .8776956e3 / t + .17991
    : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + .2226347e3 / t + .24039;
  const y = t <= 2222 ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - .20219683
    : t <= 4000 ? -.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - .16748867
      : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - .37001483;
  const X = x / y, Z = (1 - x - y) / y;
  return [3.2404542 * X - 1.5371385 - .4985314 * Z, -.969266 * X + 1.8760108 + .041556 * Z, .0556434 * X - .2040259 + 1.0572252 * Z];
}
const REFERENCE_WHITE = planckianLinearSRGB(6504);

/** Linear sRGB colour of a black body, with 6504 K as neutral white and unit luminance. */
export function kelvinToLinearRGB(kelvin: number): Vec3 {
  const raw = planckianLinearSRGB(kelvin);
  const rgb = raw.map((v, i) => Math.max(0, v / REFERENCE_WHITE[i]!)) as Vec3;
  const y = luminance(rgb);
  return rgb.map(v => v / y) as Vec3;
}

/** Multiplier applied to the HDR image: the illuminant tint after partial adaptation, unit luminance. */
export function illuminantMultiplier(kelvin: number, adaptation = WHITE_ADAPTATION): Vec3 {
  const rgb = kelvinToLinearRGB(kelvin).map(v => Math.max(v, 1e-4) ** (1 - adaptation)) as Vec3;
  const y = luminance(rgb);
  return rgb.map(v => v / y) as Vec3;
}

export function normalize(direction: Vec3): Vec3 {
  const length = Math.hypot(...direction);
  return direction.map(v => v / length) as Vec3;
}

export interface LightingSettings { preset: LightingPreset; kelvin: number; exposureEV: number; toneMapping: ToneMappingId; ambientOcclusion: boolean }
type LightingOptions = { lighting: LightingPreset; kelvin?: number; exposureEV?: number; toneMapping?: ToneMappingId; ambientOcclusion?: boolean };
/** Optional studio options fall back to the preset, so older harnesses keep working. */
export function lightingSettings(options: LightingOptions): LightingSettings {
  return { preset: options.lighting, kelvin: options.kelvin ?? lightingPreset(options.lighting).kelvin, exposureEV: options.exposureEV ?? 0,
    toneMapping: options.toneMapping ?? 'neutral', ambientOcclusion: options.ambientOcclusion ?? true };
}
export function defaultLighting(preset: LightingPreset = DEFAULT_LIGHTING): LightingSettings {
  return { preset, kelvin: lightingPreset(preset).kelvin, exposureEV: 0, toneMapping: 'neutral', ambientOcclusion: true };
}

const STORAGE_KEY = 'makeup-lab.lighting.v1';
/** Per-viewer convenience only; never part of a project. */
export function preferredLighting(): LightingSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<LightingSettings> | null;
    if (!saved || !isLightingPreset(saved.preset)) return defaultLighting();
    const base = defaultLighting(saved.preset);
    return {
      preset: saved.preset,
      kelvin: typeof saved.kelvin === 'number' && saved.kelvin >= KELVIN_RANGE.min && saved.kelvin <= KELVIN_RANGE.max ? saved.kelvin : base.kelvin,
      exposureEV: typeof saved.exposureEV === 'number' && Math.abs(saved.exposureEV) <= 2 ? saved.exposureEV : 0,
      toneMapping: isToneMapping(saved.toneMapping) ? saved.toneMapping : base.toneMapping,
      ambientOcclusion: typeof saved.ambientOcclusion === 'boolean' ? saved.ambientOcclusion : true,
    };
  } catch { return defaultLighting(); }
}
export function rememberLighting(settings: LightingSettings) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* storage unavailable: setting stays for this session */ }
}
