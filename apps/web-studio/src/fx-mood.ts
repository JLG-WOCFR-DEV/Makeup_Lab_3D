import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { drawBokehBackdrop } from './shooting-backdrop';

type Vec3 = readonly [number, number, number];
interface MoodStop {
  readonly label: string;
  /** Multiplicateur de la lumière (illuminant), en linéaire ; ramené à une luminance de 1. */
  readonly light: Vec3;
  /** Teinte des éclats de paillettes (et donc de leur halo), en linéaire ; ramenée à une luminance de 1. */
  readonly glint: Vec3;
  /** Teinte des deux bandes de contre-jour, en linéaire ; ramenée à une luminance de 1. */
  readonly rim: Vec3;
  /** Décor : dégradé vertical (haut, milieu, bas) et orbes de bokeh, en sRGB. */
  readonly stops: readonly [string, string, string];
  readonly bokeh: readonly [string, string, string];
}

/**
 * fx-mood-v2 (18 décembre 2026, d'après la vidéo de maquillage pailleté de cl0ne2k) : ambiance de soirée, d'argent (0) à
 * rose, or, bleu nuit puis rubis (1). Elle teinte la lumière et les éclats des paillettes, pose un décor sombre à bokeh
 * et, nouveauté de la v2, remplace l'éclairage du préréglage par un éclairage de portrait de soirée (`MOOD_RIG`) :
 * lumière principale de trois quarts, deux bandes de contre-jour teintées par l'ambiance, salle presque noire.
 * fx-mood-v1 ne faisait que teinter l'éclairage du préréglage (souvent frontal) : le visage restait plat sur un décor
 * sombre. Réglage de rendu de session : hors look, projet et préférences.
 *
 * fx-mood-v3 (même jour, reflet « glass ») : mêmes arrêts et même éclairage, plus deux tubes LED verticaux de part et
 * d'autre de la caméra (`MOOD_RIG.tubes`). Sur la vidéo, les traînées mouillées des pommettes sont le reflet de sources
 * hautes et fines placées devant le visage ; en v2, la direction miroir des pommettes ne voyait qu'une salle noire, et
 * le film mouillé (`duochrome-gloss`) restait invisible.
 *
 * fx-mood-v4 (même jour, cheveux) : plus un contre-jour réel (`MOOD_RIG.back`, lumière directionnelle sans ombre,
 * teinte `rim`), derrière et au-dessus de la tête. Les bandes de contre-jour de v2 n'existent que dans l'environnement :
 * les cheveux lisent l'environnement dans la direction de la vue (vers la caméra) et ne les voyaient jamais. Sur la
 * vidéo, la chevelure prend la couleur de l'ambiance en reflets marqués d'un côté. La lumière n'est ajoutée à la scène
 * que pendant une ambiance : présente et éteinte, elle coûtait 0,95 ms par image (12,4 → 13,4 ms en 3 200 × 2 000) à
 * tous les matériaux ; l'ajout ou le retrait recompile une image (≈ 0,12 à 0,16 s).
 * Modifier ces constantes exige un nouveau modèle versionné.
 */
export const FX_MOOD = {
  model: 'fx-mood-v4',
  stops: [
    {
      label: 'Argent',
      light: [0.94, 1, 1.12],
      glint: [0.93, 1, 1.12],
      rim: [0.85, 0.97, 1.3],
      stops: ['#0b0c0e', '#131316', '#040505'],
      bokeh: ['#dfe6f2', '#aab6cc', '#ffffff'],
    },
    {
      label: 'Rose',
      light: [1.12, 0.95, 1.04],
      glint: [1.3, 0.86, 1.02],
      rim: [1.4, 0.7, 1.2],
      stops: ['#0e0b0d', '#161013', '#060505'],
      bokeh: ['#ffc4d8', '#ff9fc0', '#ffe4ee'],
    },
    {
      label: 'Or',
      light: [1.16, 0.99, 0.76],
      glint: [1.3, 0.96, 0.55],
      rim: [1.45, 1, 0.42],
      stops: ['#0d0a08', '#16110d', '#060504'],
      bokeh: ['#ffd69c', '#ffb768', '#fff1d2'],
    },
    {
      label: 'Bleu nuit',
      light: [0.86, 0.98, 1.3],
      glint: [0.72, 0.95, 1.5],
      rim: [0.35, 0.75, 1.9],
      stops: ['#08090d', '#0d0f16', '#040405'],
      bokeh: ['#8fb4ff', '#5d86ff', '#d6e4ff'],
    },
    {
      label: 'Rubis',
      light: [1.25, 0.88, 0.92],
      glint: [1.45, 0.72, 0.8],
      rim: [1.65, 0.36, 0.46],
      stops: ['#0c0708', '#140b0d', '#050304'],
      bokeh: ['#ff8a9c', '#ff5c74', '#ffd0d8'],
    },
  ] satisfies readonly MoodStop[],
  /**
   * Flou du décor (`backgroundBlurriness`) : nul. Le flou passe par une carte filtrée que Three garde en cache ; les orbes
   * sont déjà doux.
   */
  blur: 0,
  seed: 505,
  size: [1024, 512],
} as const;

/**
 * Éclairage de portrait de soirée de fx-mood-v2 et v3, dans le repère des préréglages (`EnvironmentPanel`, +z vers le
 * visage) : boîte à lumière de trois quarts portée par la lumière clé (ombres), deux bandes verticales derrière la tête
 * (teinte `rim` de l'ambiance), un débouchage très faible et une salle presque noire.
 */
export const MOOD_RIG = {
  exposureEV: 0.3,
  environmentIntensity: 1,
  room: { walls: 0.012, floor: 0.008 },
  key: { direction: [0.62, 0.32, 0.72], intensity: 2.2 },
  softbox: { direction: [0.62, 0.32, 0.72], width: 4, height: 5, intensity: 7 },
  rims: [
    { direction: [-0.78, 0.28, -0.56], width: 2.5, height: 10, intensity: 11 },
    { direction: [0.82, 0.2, -0.54], width: 2, height: 9, intensity: 6 },
  ],
  fill: { direction: [-0.3, -0.15, 0.94], width: 10, height: 6, intensity: 0.35 },
  /**
   * Petites sources de soirée devant le visage (guirlande, écrans) : seules à pouvoir se refléter dans les paillettes
   * vers la caméra hors de la lumière clé (les contre-jours sont derrière). Teinte `glint` de l'ambiance.
   */
  sparks: [
    { direction: [-0.55, 0.12, 0.83], width: 1.1, height: 1.1, intensity: 26 },
    { direction: [0.12, 0.62, 0.78], width: 0.9, height: 0.9, intensity: 22 },
    { direction: [0.42, -0.32, 0.85], width: 0.9, height: 0.9, intensity: 18 },
    { direction: [-0.2, -0.45, 0.87], width: 0.8, height: 0.8, intensity: 16 },
  ],
  /**
   * fx-mood-v3 : tubes LED verticaux à 45° de part et d'autre de la caméra, blancs (l'illuminant de l'ambiance les
   * teinte). Fins (≈ 2,5°) et hauts (≈ 40°) : la pommette, dont la normale regarde à 45° de côté, les renvoie vers la
   * caméra en traînées nettes dans le film mouillé. Ils éclairent peu le visage.
   */
  tubes: [
    { direction: [-0.7, 0.08, 0.71], width: 0.6, height: 10, intensity: 12 },
    { direction: [0.7, 0.08, 0.71], width: 0.6, height: 10, intensity: 12 },
  ],
  /**
   * fx-mood-v4 : contre-jour réel, sans ombre, derrière la tête, au-dessus et du côté droit du sujet (gauche de l'image),
   * teinte `rim`. Intensité 1 retenue parmi 4 ; 1,6 et 4 saturaient une chevelure platine de la couleur de l'ambiance.
   * Il ourle aussi la joue et la mâchoire de ce côté.
   */
  back: { direction: [-0.78, 0.45, -0.44], intensity: 1 },
} as const;

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
/** Éclairage complet d'une ambiance : environnement (panneaux), lumière clé et exposition. `id` sert de clé de cache. */
export interface MoodRig {
  id: string;
  exposureEV: number;
  environmentIntensity: number;
  room: { walls: number; floor: number };
  key: { direction: [number, number, number]; intensity: number; tint?: [number, number, number] };
  /** Contre-jour réel (fx-mood-v4), sans ombre. */
  back: { direction: [number, number, number]; intensity: number; tint: [number, number, number] };
  panels: {
    direction: [number, number, number];
    width: number;
    height: number;
    intensity: number;
    tint?: [number, number, number];
    shape?: 'disc';
  }[];
}

/** Éclairage de l'ambiance `t`, contre-jour teinté par l'ambiance au centième près (clé de cache des environnements). */
export function moodRig(t: number): MoodRig {
  const step = Math.round(Math.min(1, Math.max(0, t)) * 100) / 100,
    { rim, glint } = fxMoodAt(step);
  const copy = <T>(value: T) => structuredClone(value) as Mutable<T>;
  return {
    id: `${FX_MOOD.model}:${step}`,
    exposureEV: MOOD_RIG.exposureEV,
    environmentIntensity: MOOD_RIG.environmentIntensity,
    room: copy(MOOD_RIG.room),
    key: copy(MOOD_RIG.key),
    back: { ...copy(MOOD_RIG.back), tint: [...rim] as [number, number, number] },
    panels: [
      copy(MOOD_RIG.softbox),
      ...MOOD_RIG.rims.map(panel => ({ ...copy(panel), tint: [...rim] as [number, number, number] })),
      copy(MOOD_RIG.fill),
      ...MOOD_RIG.sparks.map(panel => ({
        ...copy(panel),
        shape: 'disc' as const,
        tint: [...glint] as [number, number, number],
      })),
      ...MOOD_RIG.tubes.map(panel => copy(panel)),
    ],
  };
}

export interface FxMoodTarget {
  setFxMood(mood: { light: Vec3; backdrop: THREE.Texture; blur: number; rig?: MoodRig } | null): void;
}

const luminance = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const normalized = (c: Vec3): Vec3 => {
  const y = luminance(c);
  return [c[0] / y, c[1] / y, c[2] / y];
};
const mixVec = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const mixHex = (a: string, b: string, k: number) => {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2]
    .map(i =>
      Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};

/** Ambiance au point `t` ∈ [0, 1] : interpolation linéaire entre les deux arrêts voisins, teintes renormalisées. */
export function fxMoodAt(t: number) {
  const x = Math.min(1, Math.max(0, t)) * (FX_MOOD.stops.length - 1),
    i = Math.min(FX_MOOD.stops.length - 2, Math.floor(x)),
    k = x - i,
    a = FX_MOOD.stops[i]!,
    b = FX_MOOD.stops[i + 1]!;
  return {
    label: (k < 0.5 ? a : b).label,
    light: normalized(mixVec(a.light, b.light, k)),
    glint: normalized(mixVec(a.glint, b.glint, k)),
    rim: normalized(mixVec(a.rim, b.rim, k)),
    stops: a.stops.map((c, j) => mixHex(c, b.stops[j]!, k)),
    bokeh: a.bokeh.map((c, j) => mixHex(c, b.bokeh[j]!, k)),
  };
}

/** Teinte des éclats lue par la surimpression FX ; blanche (sans effet, au bit près) hors ambiance. */
export const FX_MOOD_GLINT = uniform(new THREE.Vector3(1, 1, 1));

let current: number | null = null;
let canvas: HTMLCanvasElement | null = null;
const listeners = new Set<() => void>();

/** Position de l'ambiance de la session, ou `null` sans ambiance. */
export const fxMood = () => current;

/** Abonnement aux changements d'ambiance (`useSyncExternalStore`) : Atelier FX et Éclairage restent d'accord. */
export function subscribeFxMood(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Pose l'ambiance `t` (ou la retire avec `null`). Chaque changement donne une nouvelle texture de décor sur la même
 * toile : un décor équirectangulaire est converti une fois en cube et gardé en cache par texture, sans suivre ses
 * mises à jour. Le studio devient propriétaire de la texture et libère la précédente.
 */
export function applyFxMood(target: FxMoodTarget, t: number | null) {
  current = t === null || typeof document === 'undefined' ? null : Math.min(1, Math.max(0, t));
  listeners.forEach(listener => listener());
  if (current === null) {
    FX_MOOD_GLINT.value.set(1, 1, 1);
    target.setFxMood(null);
    return;
  }
  const mood = fxMoodAt(current),
    [w, h] = FX_MOOD.size;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) drawBokehBackdrop(ctx, w, h, mood.stops, mood.bokeh, FX_MOOD.seed);
  const backdrop = new THREE.CanvasTexture(canvas);
  backdrop.mapping = THREE.EquirectangularReflectionMapping;
  backdrop.colorSpace = THREE.SRGBColorSpace;
  FX_MOOD_GLINT.value.set(...mood.glint);
  target.setFxMood({ light: mood.light, backdrop, blur: FX_MOOD.blur, rig: moodRig(current) });
}
