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
  /** Décor : dégradé vertical (haut, milieu, bas) et orbes de bokeh, en sRGB. */
  readonly stops: readonly [string, string, string];
  readonly bokeh: readonly [string, string, string];
}

/**
 * fx-mood-v1 : ambiance de l'Atelier FX, d'argent (0) à rose (0,5) puis ambre (1). Elle teinte la lumière, les éclats
 * des paillettes et pose un décor sombre à bokeh. Réglage de rendu de session : hors look, projet et préférences.
 * Modifier ces constantes exige un nouveau modèle versionné.
 */
export const FX_MOOD = {
  model: 'fx-mood-v1',
  stops: [
    {
      label: 'Argent',
      light: [0.94, 1, 1.12],
      glint: [0.93, 1, 1.12],
      stops: ['#1b1e26', '#2b303a', '#0c0e12'],
      bokeh: ['#e3e9f4', '#b8c2d6', '#ffffff'],
    },
    {
      label: 'Rose',
      light: [1.12, 0.95, 1.04],
      glint: [1.3, 0.86, 1.02],
      stops: ['#26151f', '#3c2031', '#120a10'],
      bokeh: ['#ffc4d8', '#ff9fc0', '#ffe4ee'],
    },
    {
      label: 'Ambre',
      light: [1.16, 0.99, 0.76],
      glint: [1.3, 0.96, 0.55],
      stops: ['#24180c', '#3d2914', '#120c06'],
      bokeh: ['#ffd69c', '#ffb768', '#fff1d2'],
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

export interface FxMoodTarget {
  setFxMood(mood: { light: Vec3; backdrop: THREE.Texture; blur: number } | null): void;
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
    stops: a.stops.map((c, j) => mixHex(c, b.stops[j]!, k)),
    bokeh: a.bokeh.map((c, j) => mixHex(c, b.bokeh[j]!, k)),
  };
}

/** Teinte des éclats lue par la surimpression FX ; blanche (sans effet, au bit près) hors ambiance. */
export const FX_MOOD_GLINT = uniform(new THREE.Vector3(1, 1, 1));

let current: number | null = null;
let canvas: HTMLCanvasElement | null = null;

/** Position de l'ambiance de la session, ou `null` sans ambiance. */
export const fxMood = () => current;

/**
 * Pose l'ambiance `t` (ou la retire avec `null`). Chaque changement donne une nouvelle texture de décor sur la même
 * toile : un décor équirectangulaire est converti une fois en cube et gardé en cache par texture, sans suivre ses
 * mises à jour. Le studio devient propriétaire de la texture et libère la précédente.
 */
export function applyFxMood(target: FxMoodTarget, t: number | null) {
  current = t === null || typeof document === 'undefined' ? null : Math.min(1, Math.max(0, t));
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
  target.setFxMood({ light: mood.light, backdrop, blur: FX_MOOD.blur });
}
