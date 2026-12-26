import { readJSONPreference, writeJSONPreference } from './preference-store';
/**
 * studio-light-v1 : rendering settings only, independent of the MakeupLook and its fields.
 * Every preset is lit in relative white; its colour temperature is applied afterwards as a
 * linear multiplier on the HDR image, which is exact for a single-spectrum illumination.
 */
export type LightingPreset =
  | 'softbox'
  | 'raking'
  | 'neutral'
  | 'daylight'
  | 'office'
  | 'vanity'
  | 'ringlight'
  | 'evening'
  | 'butterfly'
  | 'clamshell'
  | 'rembrandt'
  | 'overcast'
  | 'sun'
  | 'golden'
  | 'stage'
  | 'backlight'
  | 'clubuv'
  | 'highkey'
  | 'sidelight'
  | 'phoneflash'
  | 'twoneon';
export type ToneMappingId = 'neutral' | 'agx' | 'aces';
type Vec3 = [number, number, number];

export interface EnvironmentPanel {
  /** Direction from the face toward the source, in studio space (+z faces the subject). */
  direction: Vec3;
  width: number;
  height: number;
  intensity: number;
  tint?: Vec3;
  shape?: 'panel' | 'ring' | 'bulbs' | 'dish' | 'disc';
}
export interface LightingDefinition {
  id: LightingPreset;
  label: string;
  hint: string;
  kelvin: number;
  exposureEV: number;
  /** Uniform emission of walls, ceiling and floor: the diffuse bounce of the room. */
  room: { walls: number; floor: number; tint?: Vec3 };
  panels: EnvironmentPanel[];
  /** Shadow-casting key, aligned with the main panel; fill stays in the environment. */
  key: { direction: Vec3; intensity: number; tint?: Vec3 };
  environmentIntensity: number;
  /**
   * makeup-fx-v1 (lot 30) : éclairement ultraviolet de l'ambiance, 0 par défaut. Seuls les pigments fluorescents
   * de l'Atelier FX le lisent ; il ne change ni l'environnement ni la lumière clé.
   */
  ultraviolet?: number;
}

// Ordre de définition historique ; l'affichage suit LIGHTING_ORDER.
const DEFINITIONS: readonly LightingDefinition[] = [
  {
    id: 'softbox',
    label: 'Studio doux',
    hint: 'Grande boîte à lumière, réflecteur opposé',
    kelvin: 5500,
    exposureEV: 0,
    room: { walls: 0.22, floor: 0.12 },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.55, 0.45, 0.7], width: 9, height: 11, intensity: 7 },
      { direction: [0.7, 0.05, 0.7], width: 7, height: 9, intensity: 1.8 },
      { direction: [0.2, 0.8, -0.55], width: 4, height: 4, intensity: 3 },
    ],
    key: { direction: [-0.55, 0.45, 0.7], intensity: 1.9 },
  },
  {
    id: 'raking',
    label: 'Lumière rasante',
    hint: 'Révèle le relief et les démarcations',
    kelvin: 4800,
    exposureEV: 0.2,
    room: { walls: 0.08, floor: 0.05 },
    environmentIntensity: 1,
    panels: [{ direction: [-1, 0.25, 0.3], width: 2.5, height: 12, intensity: 9 }],
    key: { direction: [-1, 0.25, 0.3], intensity: 3 },
  },
  {
    id: 'neutral',
    label: 'Lumière neutre',
    hint: 'Faible contraste pour juger les teintes',
    kelvin: 6500,
    exposureEV: -0.15,
    room: { walls: 0.85, floor: 0.55 },
    environmentIntensity: 1,
    panels: [
      { direction: [0, 1, 0.15], width: 14, height: 14, intensity: 1.6 },
      { direction: [0, 0.1, 1], width: 12, height: 10, intensity: 1.2 },
    ],
    key: { direction: [-0.25, 0.5, 0.85], intensity: 0.45 },
  },
  {
    id: 'daylight',
    label: 'Fenêtre, lumière du jour',
    hint: 'Ciel diffus, rebond chaud de la pièce',
    kelvin: 6200,
    exposureEV: 0.3,
    room: { walls: 0.2, floor: 0.14, tint: [1.06, 1, 0.9] },
    environmentIntensity: 1,
    panels: [{ direction: [0.78, 0.22, 0.58], width: 12, height: 14, intensity: 6, tint: [0.92, 0.98, 1.1] }],
    key: { direction: [0.78, 0.22, 0.58], intensity: 1.5 },
  },
  {
    id: 'office',
    label: 'Bureau, néons',
    hint: 'Plafonnier : ombres sous les arcades',
    kelvin: 4000,
    exposureEV: 0.1,
    room: { walls: 0.3, floor: 0.2, tint: [1, 1.02, 0.97] },
    environmentIntensity: 1,
    panels: [
      { direction: [0, 1, 0.25], width: 6, height: 14, intensity: 5, tint: [0.98, 1.04, 0.96] },
      { direction: [0, 0.9, -0.45], width: 6, height: 14, intensity: 3, tint: [0.98, 1.04, 0.96] },
    ],
    key: { direction: [0.05, 0.95, 0.3], intensity: 1.6 },
  },
  {
    id: 'vanity',
    label: 'Miroir de loge',
    hint: 'Ampoules chaudes autour du miroir',
    kelvin: 2900,
    exposureEV: 0.6,
    room: { walls: 0.07, floor: 0.05 },
    environmentIntensity: 1,
    panels: [{ direction: [0, 0.05, 1], width: 11, height: 13, intensity: 10, shape: 'bulbs' }],
    key: { direction: [0, 0.12, 1], intensity: 1.2 },
  },
  {
    id: 'ringlight',
    label: 'Ring light',
    hint: 'Lumière frontale plate, reflet circulaire',
    kelvin: 5600,
    exposureEV: 0.6,
    room: { walls: 0.1, floor: 0.06 },
    environmentIntensity: 1,
    panels: [{ direction: [0, 0.02, 1], width: 6, height: 6, intensity: 14, shape: 'ring' }],
    key: { direction: [0, 0.03, 1], intensity: 1.5 },
  },
  {
    id: 'evening',
    label: 'Soirée tamisée',
    hint: 'Lampe chaude basse, contre-jour froid',
    kelvin: 2400,
    exposureEV: 0.55,
    room: { walls: 0.03, floor: 0.02 },
    environmentIntensity: 1,
    panels: [
      { direction: [0.85, 0.1, 0.5], width: 4, height: 5, intensity: 8 },
      { direction: [-0.6, 0.35, -0.7], width: 3, height: 9, intensity: 4, tint: [0.5, 0.68, 1.6] },
    ],
    key: { direction: [0.85, 0.1, 0.5], intensity: 1.7 },
  },
  // Portrait set-ups: a beauty dish reads as a ring with a dark centre in the eyes.
  {
    id: 'butterfly',
    label: 'Beauty dish, papillon',
    hint: 'Source haute et frontale : ombre sous le nez, pommettes sculptées',
    kelvin: 5600,
    exposureEV: 0,
    room: { walls: 0.04, floor: 0.025 },
    environmentIntensity: 1,
    panels: [{ direction: [0, 0.76, 0.65], width: 5, height: 5, intensity: 18, shape: 'dish' }],
    key: { direction: [0, 0.76, 0.65], intensity: 2.8 },
  },
  {
    id: 'clamshell',
    label: 'Clamshell beauté',
    hint: 'Beauty dish et réflecteur sous le menton : peau lissée, cernes adoucis',
    kelvin: 5600,
    exposureEV: 0,
    room: { walls: 0.08, floor: 0.05 },
    environmentIntensity: 1,
    panels: [
      { direction: [0, 0.58, 0.81], width: 5.5, height: 5.5, intensity: 16, shape: 'dish' },
      { direction: [0, -0.5, 0.87], width: 11, height: 3.5, intensity: 3.2 },
    ],
    key: { direction: [0, 0.58, 0.81], intensity: 1.8 },
  },
  {
    id: 'rembrandt',
    label: 'Rembrandt',
    hint: 'Clé à 45° sans débouchage : triangle de lumière sous l’œil opposé',
    kelvin: 5200,
    exposureEV: 0.1,
    room: { walls: 0.02, floor: 0.015 },
    environmentIntensity: 1,
    panels: [{ direction: [-0.74, 0.45, 0.5], width: 4, height: 5.5, intensity: 14 }],
    key: { direction: [-0.74, 0.45, 0.5], intensity: 3.4 },
  },
  // Outdoors: the room becomes sky and ground; the sun is a small disc carried by the key.
  {
    id: 'overcast',
    label: 'Ciel couvert',
    hint: 'Extérieur sans soleil : très diffus, légèrement froid',
    kelvin: 6800,
    exposureEV: 0.15,
    room: { walls: 0.55, floor: 0.2, tint: [0.96, 0.99, 1.05] },
    environmentIntensity: 1,
    panels: [
      { direction: [0, 1, 0.1], width: 30, height: 30, intensity: 2.2 },
      { direction: [0, 0.35, 1], width: 26, height: 9, intensity: 1.1 },
    ],
    key: { direction: [0.15, 0.9, 0.4], intensity: 0.35 },
  },
  {
    id: 'sun',
    label: 'Plein soleil',
    hint: 'Soleil haut et dur : ombres nettes, brillances et démarcations',
    kelvin: 5800,
    exposureEV: -0.2,
    room: { walls: 0.12, floor: 0.16, tint: [0.98, 1, 0.95] },
    environmentIntensity: 1,
    panels: [
      { direction: [0, 1, 0], width: 30, height: 30, intensity: 1.4, tint: [0.62, 0.8, 1.35] },
      { direction: [0.32, 0.85, 0.42], width: 1.2, height: 1.2, intensity: 90, shape: 'disc' },
    ],
    key: { direction: [0.32, 0.85, 0.42], intensity: 3.6 },
  },
  {
    id: 'golden',
    label: 'Heure dorée',
    hint: 'Soleil bas et chaud de côté, ciel bleu en débouchage',
    kelvin: 3300,
    exposureEV: 0.2,
    room: { walls: 0.1, floor: 0.1, tint: [1.08, 0.98, 0.86] },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.4, 0.7, -0.3], width: 26, height: 20, intensity: 1.3, tint: [0.55, 0.75, 1.55] },
      { direction: [0.88, 0.14, 0.45], width: 1.8, height: 1.8, intensity: 40, shape: 'disc' },
    ],
    key: { direction: [0.88, 0.14, 0.45], intensity: 2.6 },
  },
  // Coloured gels: the key carries the magenta gel so its shadows match the source.
  {
    id: 'stage',
    label: 'Scène, gélatines',
    hint: 'Magenta de face, cyan en contre-jour : maquillage de soirée',
    kelvin: 6500,
    exposureEV: 0.15,
    room: { walls: 0.025, floor: 0.015 },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.72, 0.18, 0.67], width: 3, height: 10, intensity: 8, tint: [1.22, 0.68, 1.1] },
      { direction: [0.74, 0.22, -0.63], width: 2.5, height: 11, intensity: 7, tint: [0.3, 0.95, 1.6] },
    ],
    key: { direction: [-0.72, 0.18, 0.67], intensity: 1.6, tint: [1.22, 0.68, 1.1] },
  },
  // Lookdev des cheveux (9 novembre) : deux bandes derrière la tête, la clé sur la plus forte, un débouchage faible.
  // Les contours, les frisottis et la transmission des mèches deviennent lisibles ; ce n'est pas une ambiance de maquillage.
  {
    id: 'backlight',
    label: 'Contre-jour, cheveux',
    hint: 'Deux bandes derrière la tête et un faible débouchage : contours et transmission des cheveux',
    kelvin: 5600,
    exposureEV: 0.3,
    room: { walls: 0.03, floor: 0.02 },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.62, 0.42, -0.66], width: 3, height: 10, intensity: 14 },
      { direction: [0.66, 0.3, -0.69], width: 3, height: 10, intensity: 9 },
      { direction: [0, 0.12, 1], width: 12, height: 8, intensity: 1.2 },
    ],
    key: { direction: [-0.62, 0.42, -0.66], intensity: 3.2 },
  },
  // Atelier FX (3 décembre) : tubes de lumière noire dans une salle sombre. Le visible reste un violet faible ; les
  // pigments fluorescents émettent sous l'éclairement `ultraviolet`, les autres teintes s'éteignent presque.
  {
    id: 'clubuv',
    label: 'Club UV · lumière noire',
    hint: 'Tubes de lumière noire dans une salle sombre : les pigments fluo s’allument',
    kelvin: 6500,
    exposureEV: 0.4,
    room: { walls: 0.012, floor: 0.008, tint: [0.55, 0.3, 1.4] },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.6, 0.35, 0.72], width: 2, height: 12, intensity: 3.2, tint: [0.5, 0.22, 1.6] },
      { direction: [0.66, 0.3, 0.69], width: 2, height: 12, intensity: 2.4, tint: [0.5, 0.22, 1.6] },
    ],
    key: { direction: [-0.6, 0.35, 0.72], intensity: 0.7, tint: [0.5, 0.22, 1.6] },
    ultraviolet: 1,
  },
  // OP-29 (26 décembre) : quatre situations courantes qui manquaient. Les précédentes ne changent pas.
  {
    id: 'highkey',
    label: 'High key',
    hint: 'Studio tout blanc, presque sans ombre : photo de beauté lumineuse',
    kelvin: 5600,
    exposureEV: -0.1,
    room: { walls: 1.05, floor: 0.95 },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.6, 0.35, 0.72], width: 12, height: 14, intensity: 2.6 },
      { direction: [0.6, 0.35, 0.72], width: 12, height: 14, intensity: 2.2 },
    ],
    key: { direction: [-0.6, 0.35, 0.72], intensity: 0.55 },
  },
  {
    id: 'sidelight',
    label: 'Lumière de côté',
    hint: 'Une moitié du visage éclairée, l’autre dans l’ombre',
    kelvin: 5200,
    exposureEV: 0.15,
    room: { walls: 0.025, floor: 0.02 },
    environmentIntensity: 1,
    panels: [{ direction: [-0.99, 0.12, 0.08], width: 5, height: 8, intensity: 12 }],
    key: { direction: [-0.99, 0.12, 0.08], intensity: 3.2 },
  },
  {
    id: 'phoneflash',
    label: 'Flash de téléphone',
    hint: 'Petite source dure collée à l’objectif : brillances et effet masque',
    kelvin: 6000,
    exposureEV: -0.1,
    room: { walls: 0.03, floor: 0.02, tint: [1.08, 0.98, 0.86] },
    environmentIntensity: 1,
    panels: [{ direction: [0.05, 0.09, 1], width: 0.8, height: 0.8, intensity: 120, shape: 'disc' }],
    key: { direction: [0.05, 0.09, 1], intensity: 3.6 },
  },
  {
    id: 'twoneon',
    label: 'Deux néons',
    hint: 'Rouge d’un côté, bleu de l’autre : les teintes du maquillage basculent',
    kelvin: 6500,
    exposureEV: 0.25,
    room: { walls: 0.02, floor: 0.015 },
    environmentIntensity: 1,
    panels: [
      { direction: [-0.86, 0.12, 0.5], width: 2, height: 12, intensity: 9, tint: [2.1, 0.35, 0.45] },
      { direction: [0.86, 0.12, 0.5], width: 2, height: 12, intensity: 11, tint: [0.25, 0.55, 2.6] },
    ],
    key: { direction: [-0.86, 0.12, 0.5], intensity: 1.3, tint: [2.1, 0.35, 0.45] },
  },
];
/**
 * Du plus pratique pour se maquiller au plus stylisé : lumière frontale et teintes fidèles,
 * puis conditions réelles pour vérifier le résultat, puis ambiances de portrait et de soirée.
 */
export const LIGHTING_ORDER: readonly LightingPreset[] = [
  'ringlight',
  'neutral',
  'softbox',
  'highkey',
  'daylight',
  'clamshell',
  'vanity',
  'overcast',
  'office',
  'phoneflash',
  'raking',
  'sidelight',
  'butterfly',
  'sun',
  'rembrandt',
  'golden',
  'evening',
  'twoneon',
  'stage',
  'backlight',
  'clubuv',
];
export const LIGHTING_PRESETS: readonly LightingDefinition[] = LIGHTING_ORDER.map(id =>
  DEFINITIONS.find(preset => preset.id === id)!,
);
export const DEFAULT_LIGHTING: LightingPreset = 'ringlight';

export const TONE_MAPPINGS: readonly { id: ToneMappingId; label: string }[] = [
  { id: 'neutral', label: 'Fidèle · PBR Neutral' },
  { id: 'agx', label: 'Photo · AgX' },
  { id: 'aces', label: 'Cinéma · ACES' },
];
export const KELVIN_RANGE = { min: 2000, max: 10000 } as const;
/** Fraction of the illuminant tint compensated, as an eye or camera partially adapts. */
export const WHITE_ADAPTATION = 0.75;

export function lightingPreset(id: LightingPreset): LightingDefinition {
  return LIGHTING_PRESETS.find(preset => preset.id === id) ?? lightingPreset(DEFAULT_LIGHTING);
}
export function isLightingPreset(value: unknown): value is LightingPreset {
  return LIGHTING_PRESETS.some(preset => preset.id === value);
}
export function isToneMapping(value: unknown): value is ToneMappingId {
  return TONE_MAPPINGS.some(mode => mode.id === value);
}

const luminance = ([r, g, b]: Vec3) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function planckianLinearSRGB(kelvin: number): Vec3 {
  // Kim et al. 2002 cubic fit of the Planckian locus (1667–25000 K), Y = 1, then XYZ → linear sRGB (D65).
  const t = Math.min(25000, Math.max(1667, kelvin));
  const x =
    t <= 4000
      ? -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.17991
      : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.24039;
  const y =
    t <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : t <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y,
    Z = (1 - x - y) / y;
  return [
    3.2404542 * X - 1.5371385 - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 + 0.041556 * Z,
    0.0556434 * X - 0.2040259 + 1.0572252 * Z,
  ];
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

/**
 * light-rig-v1 : la source se déplace en entier. Quand on oriente la lumière principale, son panneau tourne avec elle, et
 * avec lui la lumière douce et les reflets dans les yeux et sur les lèvres. Le reste ne bouge pas : contre-jours,
 * réflecteurs, et tout panneau assez grand pour être un ciel.
 */
export const LIGHT_RIG = {
  model: 'light-rig-v1',
  /** Écart maximal (degrés) entre la lumière principale et son panneau, et largeur à partir de laquelle c'est un ciel. */
  reach: 30,
  sky: 20,
  /** Pendant un glissement, délai (ms) entre deux calculs des reflets : ils coûtent plus qu'une image entière. */
  every: 40,
} as const;
/** Rang du panneau qui porte la lumière principale, ou -1 (ciel couvert). */
export function keyPanel(panels: readonly Pick<EnvironmentPanel, 'direction' | 'width'>[], key: Vec3): number {
  const to = normalize(key);
  let best = -1,
    near = Math.cos((LIGHT_RIG.reach * Math.PI) / 180);
  panels.forEach((panel, i) => {
    if (panel.width >= LIGHT_RIG.sky) return;
    const at = normalize(panel.direction),
      along = at[0] * to[0] + at[1] * to[1] + at[2] * to[2];
    if (along > near) [best, near] = [i, along];
  });
  return best;
}
/**
 * Direction d'un panneau quand la lumière principale passe de `from` à `to`. Azimut et hauteur s'ajoutent : le panneau
 * garde sa place par rapport à elle, sans basculer sur le côté, et ne passe ni au-dessus ni au-dessous de la tête.
 */
export function movedDirection(panel: Vec3, from: Vec3, to: Vec3): Vec3 {
  const angles = (direction: Vec3) => {
      const [x, y, z] = normalize(direction);
      return { turn: Math.atan2(x, z), rise: Math.asin(Math.max(-1, Math.min(1, y))) };
    },
    own = angles(panel),
    a = angles(from),
    b = angles(to),
    turn = own.turn + b.turn - a.turn,
    rise = Math.max(-1.55, Math.min(1.55, own.rise + b.rise - a.rise));
  return [Math.cos(rise) * Math.sin(turn), Math.sin(rise), Math.cos(rise) * Math.cos(turn)];
}

/**
 * light-touch-v1 : deux réglages sur le préréglage, sans effet à leur valeur de départ. `softness` élargit ou réduit la
 * source principale à énergie égale ; `fill` pose un réflecteur blanc (positif) ou un panneau noir (négatif) en face d'elle.
 */
export interface LightTouch {
  /** De -1 (source trois fois plus petite) à 1 (trois fois plus grande). */
  softness: number;
  /** De -1 (panneau noir) à 1 (réflecteur). */
  fill: number;
}
export const LIGHT_TOUCH = {
  model: 'light-touch-v1',
  scale: 3,
  /** Réflecteur et panneau noir, devant les sources ; `gain` : part de la lumière principale renvoyée au plus. */
  distance: 12,
  reflector: 8,
  flag: 16,
  gain: 0.55,
} as const;
export const NO_TOUCH: LightTouch = { softness: 0, fill: 0 };
export function lightTouch(input: Partial<LightTouch> | null | undefined): LightTouch {
  const bound = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  return { softness: bound(input?.softness), fill: bound(input?.fill) };
}
export const touchScale = (touch: LightTouch) => LIGHT_TOUCH.scale ** touch.softness;
/** Surface émissive d'un panneau : c'est elle, avec l'intensité, que renvoie le réflecteur. */
export function panelArea({ width, height, shape }: Pick<EnvironmentPanel, 'width' | 'height' | 'shape'>): number {
  if (shape === 'disc') return (Math.PI * width * width) / 4;
  if (shape === 'dish') return Math.PI * ((width / 2) ** 2 - (width * 0.1) ** 2);
  if (shape === 'ring') return Math.PI * width * width * 0.14;
  if (shape === 'bulbs') return 10 * Math.PI * 0.45 ** 2;
  return width * height;
}
/** En face de la source : de l'autre côté du visage, et sous le menton quand elle est de face. */
export function fillDirection(key: Vec3): Vec3 {
  const [x] = normalize(key),
    aside = Math.min(1, Math.abs(x) / 0.6);
  return normalize([-x * 1.1, -0.1 - 0.5 * (1 - aside), 0.7]);
}
/** Demi-angle de la source principale vue du visage (tangente) : la largeur de la pénombre par unité de distance. */
export function sourceSpread(preset: Pick<LightingDefinition, 'panels' | 'key'>): number {
  const panel = preset.panels[keyPanel(preset.panels, preset.key.direction)];
  // Un ciel couvert n'a pas de source : sa lumière est la plus large de toutes.
  return panel ? Math.max(0.02, Math.min(0.5, (panel.width + panel.height) / 56)) : 0.5;
}

/** light-solo-v1 : une source seule, ou toutes sauf elle, pour le guide des éclairages. Rang dans `panels`. */
export type LightSources = { alone: number } | { without: number };
/** Source qui porte la lumière directe et ses ombres : la plus proche d'elle, ciel compris. */
export function keySource({ panels, key }: Pick<LightingDefinition, 'panels' | 'key'>): number {
  const to = normalize(key.direction);
  let best = 0,
    near = -Infinity;
  panels.forEach((panel, i) => {
    const at = normalize(panel.direction),
      along = at[0] * to[0] + at[1] * to[1] + at[2] * to[2];
    if (along > near) [best, near] = [i, along];
  });
  return best;
}
/** Seule : sans les rebonds de la pièce, pour ne voir qu'elle. Sans elle : tout le reste, rebonds compris. */
export function onlySources(preset: LightingDefinition, sources: LightSources): LightingDefinition {
  const alone = 'alone' in sources,
    index = alone ? sources.alone : sources.without,
    shown = (i: number) => (i === index) === alone;
  return {
    ...preset,
    room: alone ? { walls: 0, floor: 0 } : preset.room,
    panels: preset.panels.map((panel, i) => (shown(i) ? panel : { ...panel, intensity: 0 })),
    key: shown(keySource(preset)) ? preset.key : { ...preset.key, intensity: 0 },
  };
}

export interface LightingSettings {
  preset: LightingPreset;
  kelvin: number;
  exposureEV: number;
  toneMapping: ToneMappingId;
  ambientOcclusion: boolean;
}
type LightingOptions = {
  lighting: LightingPreset;
  kelvin?: number;
  exposureEV?: number;
  toneMapping?: ToneMappingId;
  ambientOcclusion?: boolean;
};
/** Optional studio options fall back to the preset, so older harnesses keep working. */
export function lightingSettings(options: LightingOptions): LightingSettings {
  return {
    preset: options.lighting,
    kelvin: options.kelvin ?? lightingPreset(options.lighting).kelvin,
    exposureEV: options.exposureEV ?? 0,
    toneMapping: options.toneMapping ?? 'neutral',
    ambientOcclusion: options.ambientOcclusion ?? true,
  };
}
export function defaultLighting(preset: LightingPreset = DEFAULT_LIGHTING): LightingSettings {
  return {
    preset,
    kelvin: lightingPreset(preset).kelvin,
    exposureEV: 0,
    toneMapping: 'neutral',
    ambientOcclusion: true,
  };
}

const STORAGE_KEY = 'makeup-lab.lighting.v1';
/** Per-viewer convenience only; never part of a project. */
export function preferredLighting(): LightingSettings {
  return readJSONPreference(
    STORAGE_KEY,
    value => {
      const saved = value as Partial<LightingSettings> | null;
      if (!saved || !isLightingPreset(saved.preset)) return defaultLighting();
      const base = defaultLighting(saved.preset);
      return {
        preset: saved.preset,
        kelvin:
          typeof saved.kelvin === 'number' && saved.kelvin >= KELVIN_RANGE.min && saved.kelvin <= KELVIN_RANGE.max
            ? saved.kelvin
            : base.kelvin,
        exposureEV: typeof saved.exposureEV === 'number' && Math.abs(saved.exposureEV) <= 2 ? saved.exposureEV : 0,
        toneMapping: isToneMapping(saved.toneMapping) ? saved.toneMapping : base.toneMapping,
        ambientOcclusion: typeof saved.ambientOcclusion === 'boolean' ? saved.ambientOcclusion : true,
      };
    },
    defaultLighting,
  );
}
export function rememberLighting(settings: LightingSettings) {
  writeJSONPreference(STORAGE_KEY, settings);
}
