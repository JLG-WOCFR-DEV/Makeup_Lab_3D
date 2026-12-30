/**
 * eye-pupil-v1 (OP-34) : les deux pupilles suivent la lumière reçue par le visage. Réglage de rendu, hors look et hors
 * projet, éteint par défaut et chargé à la demande.
 * - Les éclairages du studio sont en blanc relatif : un plein soleil n'y est pas plus fort qu'une boîte à lumière. Chaque
 *   ambiance reçoit donc l'éclairement courant de la scène réelle qu'elle évoque, en lux ; ce que l'utilisateur change
 *   (orientation, source seule, débouchage) le multiplie. L'exposition de la caméra n'entre jamais dans ce calcul.
 * - Diamètre : Stanley et Davies 1995, « The effect of field of view size on steady-state pupil diameter ».
 * - Les deux yeux partagent la même valeur : le réflexe est commun, même quand une seule joue est éclairée.
 */
import type * as THREE from 'three/webgpu';
import { float, select, uniform, vec2 } from 'three/tsl';
import type { EyeWarp } from './eye-shading';
import {
  LIGHT_TOUCH,
  fillDirection,
  normalize,
  panelArea,
  type LightTouch,
  type LightingDefinition,
  type LightingPreset,
} from './lighting';

export const EYE_PUPIL = {
  model: 'eye-pupil-v1',
  /** Échelle de l'atlas : le bord de l'iris (0,15 UV) est à 5,9 mm, comme pour les caustiques. */
  uvPerMm: 0.15 / 5.9,
  /** Au-delà, l'iris ne bouge plus d'un texel : son bord, son anneau sombre et le blanc restent en place. */
  outerUV: 0.135,
  /** Part de la lumière renvoyée par ce que l'œil regarde, et champ qui agit sur la pupille, en degrés carrés. */
  reflectance: 0.3,
  field: 3600,
  /** Diamètres extrêmes d'un adulte jeune, en millimètres. */
  least: 2,
  most: 7.5,
  /** Délai du réflexe, puis constantes de temps : se fermer est vif, s'ouvrir est lent (secondes). */
  latency: 0.22,
  close: 0.28,
  open: 1.1,
  /** Écart, en millimètres, sous lequel la pupille est arrivée ; le rendu à la demande peut alors s'arrêter. */
  settled: 0.004,
} as const;

/** Éclairement courant au visage, en lux, de la scène réelle évoquée par chaque ambiance. */
export const SCENE_LUX: Readonly<Record<LightingPreset, number>> = {
  ringlight: 1200,
  neutral: 600,
  softbox: 1000,
  highkey: 2000,
  daylight: 1500,
  clamshell: 1200,
  vanity: 500,
  overcast: 8000,
  office: 450,
  // Le flash est plus court que le réflexe : la pupille est encore celle de la pièce sombre.
  phoneflash: 40,
  raking: 300,
  sidelight: 250,
  butterfly: 900,
  sun: 60000,
  rembrandt: 300,
  golden: 6000,
  evening: 40,
  twoneon: 30,
  stage: 80,
  backlight: 120,
  clubuv: 5,
};
/** Ambiances de l'Atelier FX : une soirée. */
export const MOOD_LUX = 25;

/** Rayon de la pupille dessinée dans chaque texture Epic, en UV : mi-hauteur entre le noir et le début des fibres. */
const DRAWN: Readonly<Record<string, number>> = {
  'makeup-neutral': 0.0461,
  ada: 0.0499,
  aera: 0.0546,
  aoi: 0.0498,
  asha: 0.0522,
  lani: 0.0456,
  tuya: 0.046,
  vivian: 0.0523,
  zuri: 0.0484,
};
export const drawnPupil = (face: string) => DRAWN[face] ?? 0.049;

type Vec3 = readonly [number, number, number];
export interface EyeLightState {
  /** Lumière affichée : préréglage, sources choisies ou ambiance. */
  lit: Pick<LightingDefinition, 'key' | 'environmentIntensity' | 'room' | 'panels'>;
  preset: LightingDefinition;
  /** Vrai quand une ambiance de l'Atelier FX remplace le préréglage. */
  mood: boolean;
  /** Direction de la lumière principale déplacée, sinon `null`. */
  toward: Vec3 | null;
  touch: LightTouch;
}

/** Une source de face compte pleinement ; au-dessus ou derrière, il n'en reste que ce que la pièce renvoie. */
const facing = (direction: Vec3) => 0.1 + 0.9 * Math.max(0, normalize([...direction])[2]);
/** Panneaux à 14 m dans la pièce du studio ; aucun ne couvre plus qu'une demi-sphère. */
const solidAngle = (area: number, distance = 14) => Math.min(area / distance ** 2, Math.PI);

/** Lumière relative reçue par les yeux, tournés vers la caméra de face. */
export function eyeLight(
  { key, environmentIntensity, room, panels }: EyeLightState['lit'],
  toward: Vec3 | null = null,
  { fill }: Pick<LightTouch, 'fill'> = { fill: 0 },
) {
  const main = toward ?? key.direction;
  let sum = Math.PI * (0.8 * room.walls + 0.2 * room.floor),
    strongest = 0;
  for (const panel of panels) {
    const power = panel.intensity * panelArea(panel);
    strongest = Math.max(strongest, power);
    sum += panel.intensity * solidAngle(panelArea(panel)) * facing(panel.direction);
  }
  if (fill > 0)
    sum +=
      ((fill * LIGHT_TOUCH.gain * strongest) / LIGHT_TOUCH.distance ** 2) * facing(fillDirection([...main] as never));
  return key.intensity * facing(main) + environmentIntensity * sum;
}
/** Éclairement au visage, en lux. */
export function eyeLux({ lit, preset, mood, toward, touch }: EyeLightState) {
  const own = eyeLight(mood ? lit : preset),
    now = eyeLight(lit, toward, touch);
  return (mood ? MOOD_LUX : SCENE_LUX[preset.id]) * (own > 0 ? now / own : 1);
}
/** Diamètre d'équilibre de la pupille, en millimètres. */
export function pupilDiameter(lux: number) {
  const luminance = (Math.max(0, lux) * EYE_PUPIL.reflectance) / Math.PI,
    drive = ((luminance * EYE_PUPIL.field) / 846) ** 0.41,
    diameter = 7.75 - (5.75 * drive) / (drive + 2);
  return Math.min(EYE_PUPIL.most, Math.max(EYE_PUPIL.least, diameter));
}

/** Rayon affiché, partagé par les deux yeux. */
const shown = uniform(0.049);
export const setShownPupil = (radiusUV: number) => {
  shown.value = radiusUV;
};
export const shownPupil = () => shown.value;

/** Rayon lu dans la texture pour un rayon `r` de l'œil : la pupille s'étire, les fibres se serrent ou se détendent. */
export function pupilSource(r: number, radius: number, drawn: number) {
  const { outerUV } = EYE_PUPIL;
  if (r >= outerUV) return r;
  if (r < radius) return (r * drawn) / radius;
  return drawn + ((r - radius) * (outerUV - drawn)) / (outerUV - radius);
}
/** Le même calcul dans le shader. Les caustiques gardent la position réelle du point sur l'iris. */
export function pupilWarp(drawn: number): EyeWarp {
  return at => {
    const { outerUV } = EYE_PUPIL,
      q = at.sub(0.5),
      r = q.length().max(1e-6),
      radius = shown as unknown as THREE.Node<'float'>,
      inside = float(drawn).div(radius),
      fibres = r
        .sub(radius)
        .mul(outerUV - drawn)
        .div(float(outerUV).sub(radius))
        .add(drawn)
        .div(r),
      scale = select(r.lessThan(radius), inside, fibres);
    return select(r.lessThan(outerUV), vec2(q.mul(scale).add(0.5)), at) as THREE.Node<'vec2'>;
  };
}

/** État commun aux deux yeux. */
export class PupilReflex {
  diameter: number;
  target: number;
  private wait = 0;
  constructor(lux: number) {
    this.diameter = this.target = pupilDiameter(lux);
  }
  get moving() {
    return this.diameter !== this.target;
  }
  /** Nouvelle lumière ; vrai si la pupille doit bouger. */
  aim(lux: number) {
    const target = pupilDiameter(lux);
    if (target !== this.target) {
      if (!this.moving) this.wait = EYE_PUPIL.latency;
      this.target = target;
    }
    return this.moving;
  }
  /** Avance d'une image ; s'arrête exactement sur la valeur d'équilibre. */
  step(seconds: number) {
    if (!this.moving || !(seconds > 0)) return this.moving;
    let left = seconds;
    if (this.wait > 0) {
      const spent = Math.min(this.wait, left);
      this.wait -= spent;
      left -= spent;
    }
    const gap = this.target - this.diameter,
      next = gap * Math.exp(-left / (gap < 0 ? EYE_PUPIL.close : EYE_PUPIL.open));
    this.diameter = Math.abs(next) < EYE_PUPIL.settled ? this.target : this.target - next;
    return this.moving;
  }
  /** Sans animation : aperçus d'éclairage, animations réduites, première image. */
  settle() {
    this.diameter = this.target;
    this.wait = 0;
  }
  get radiusUV() {
    return (this.diameter / 2) * EYE_PUPIL.uvPerMm;
  }
}
