import {
  EYE_CONTACT,
  FACE_MOTION,
  FACE_CHANNELS,
  approach,
  clamp,
  sampleTrack,
  smooth,
  type FaceChannel,
  type FaceMotionInput,
  type FaceStage,
  type HeadAngles,
  type Track,
} from './face-motion';

/**
 * OP-30 · Scènes jouées et pose tenue (`face-scenes-v1`), hors look et hors projet, sur les 16 mouvements déjà cuits,
 * et sur le sourire à dents visibles (`open-smile-v1`) quand le visage l'a.
 * Chargé avec le mode Shooting. Modifier une scène ou ces constantes exige un nouveau modèle.
 */
export const FACE_SCENES = {
  model: 'face-scenes-v1',
  /** Les yeux sautent d'abord ; la tête part ensuite, plus lentement (s). */
  eyes: 0.075,
  headDelay: 0.11,
  head: 0.7,
  /** Un changement de regard d'au moins cet angle (degrés) s'accompagne d'un clignement. */
  blinkFrom: 12,
  /** Entrée et sortie de la scène (s) : elle part de la pose du moment et y revient sans saut. */
  enter: 0.4,
  leave: 0.5,
  /** Suivi des curseurs (s). */
  hold: 0.09,
} as const;

/** Instant, direction visée en degrés (gauche du personnage et haut positifs), part du trajet que fait la tête. */
type Look = readonly [at: number, yaw: number, pitch: number, head: number];
type Feature = 'softSmile' | 'browRaise' | 'softSquint' | 'jawRelax' | 'lipsPout' | 'lipsPress' | 'openSmile';
export type FaceSceneId = 'look-around' | 'listen' | 'mirror' | 'bright-smile';
export interface FaceSceneSpec {
  readonly id: FaceSceneId;
  readonly label: string;
  readonly duration: number;
  readonly looks: readonly Look[];
  /** Mouvement de tête propre à la scène (degrés) : les yeux le compensent et gardent leur cible. */
  readonly yaw?: Track;
  readonly pitch?: Track;
  readonly blinks?: readonly number[];
  readonly features: Partial<Record<Feature, Track>>;
}
export const FACE_SCENE_LIST: readonly FaceSceneSpec[] = [
  {
    id: 'look-around',
    label: 'Sourire et regarder autour',
    duration: 7.6,
    looks: [
      [0.5, 24, 4, 0.6],
      [2.1, -20, -4, 0.6],
      [3.8, 0, 0, 0],
    ],
    blinks: [5.7],
    features: {
      softSmile: [
        [0.2, 0],
        [0.9, 0.24],
        [3.7, 0.24],
        [4.6, 0.88],
        [6, 0.88],
        [7.3, 0],
      ],
      softSquint: [
        [3.9, 0],
        [4.7, 0.42],
        [6, 0.42],
        [7.2, 0],
      ],
      browRaise: [
        [0.4, 0],
        [0.75, 0.3],
        [1.6, 0.08],
        [3.8, 0.08],
        [4.3, 0.2],
        [6.8, 0],
      ],
    },
  },
  {
    id: 'listen',
    label: 'Écouter',
    duration: 8,
    looks: [
      [2, -11, 7, 0.35],
      [3.1, 0, 0, 0],
    ],
    pitch: [
      [0.4, 0],
      [0.9, -1.6],
      [3.6, -1.6],
      [3.9, -4],
      [4.2, -1],
      [4.5, -3.4],
      [4.85, -0.6],
      [6.9, -0.6],
      [7.5, 0],
    ],
    yaw: [
      [0.4, 0],
      [1.2, 3],
      [6.4, 3],
      [7.4, 0],
    ],
    blinks: [1.1, 5.6],
    features: {
      browRaise: [
        [0.6, 0],
        [1, 0.42],
        [1.7, 0.2],
        [3.2, 0.12],
        [5, 0.34],
        [5.6, 0.08],
        [7.2, 0],
      ],
      softSmile: [
        [0.3, 0],
        [1.2, 0.16],
        [4.6, 0.16],
        [5.3, 0.5],
        [6.4, 0.5],
        [7.6, 0],
      ],
      softSquint: [
        [1.2, 0],
        [1.8, 0.2],
        [6.4, 0.24],
        [7.4, 0],
      ],
    },
  },
  {
    id: 'mirror',
    label: 'Se découvrir au miroir',
    duration: 8.6,
    looks: [
      [5.5, 0, -6, 0.2],
      [6.8, 0, 0, 0],
    ],
    yaw: [
      [0.5, 0],
      [1.3, 14],
      [2.4, 14],
      [3.7, -14],
      [4.7, -14],
      [5.5, 0],
    ],
    blinks: [1.8, 3, 6.8],
    features: {
      lipsPress: [
        [5.5, 0],
        [5.75, 0.6],
        [6, 0],
      ],
      lipsPout: [
        [5.85, 0],
        [6.2, 0.6],
        [6.5, 0.6],
        [6.85, 0],
      ],
      browRaise: [
        [0.4, 0],
        [0.9, 0.22],
        [5, 0.12],
        [6.8, 0.1],
        [7.1, 0.3],
        [8.2, 0],
      ],
      softSmile: [
        [6.8, 0],
        [7.4, 0.72],
        [7.8, 0.72],
        [8.5, 0],
      ],
      softSquint: [
        [6.9, 0],
        [7.4, 0.3],
        [7.8, 0.3],
        [8.4, 0],
      ],
    },
  },
  {
    id: 'bright-smile',
    label: 'Grand sourire',
    duration: 5.4,
    looks: [],
    // Le menton se lève à peine, puis la tête penche vers l'avant avec le sourire.
    pitch: [
      [0.3, 0],
      [1.1, 1.6],
      [2.6, -1.4],
      [3.8, -1.4],
      [5, 0],
    ],
    yaw: [
      [0.5, 0],
      [1.6, -4],
      [3.2, 3],
      [5, 0],
    ],
    blinks: [0.35, 3.7],
    features: {
      // Les lèvres s'étirent d'abord, puis découvrent les dents ; elles se referment dans l'ordre inverse.
      softSmile: [
        [0.2, 0],
        [0.7, 0.55],
        [3.9, 0.55],
        [5.1, 0],
      ],
      openSmile: [
        [0.45, 0],
        [1.25, 1],
        [3.1, 0.92],
        [4.3, 0],
      ],
      softSquint: [
        [0.6, 0],
        [1.3, 0.4],
        [3.2, 0.36],
        [4.7, 0],
      ],
      browRaise: [
        [0.2, 0],
        [0.7, 0.28],
        [1.6, 0.1],
        [3.4, 0.1],
        [4.6, 0],
      ],
    },
  },
];
/** Scènes qui n'ont de sens qu'avec le sourire à dents visibles. */
export const needsOpenSmile = (scene: FaceSceneSpec) => 'openSmile' in scene.features;
export const faceScene = (id: FaceSceneId) => FACE_SCENE_LIST.find(scene => scene.id === id)!;

const slot = (channel: FaceChannel) => FACE_CHANNELS.indexOf(channel);
const LOOK = (['lookLeft', 'lookRight', 'lookUp', 'lookDown'] as const).map(slot),
  LID_OPEN = [slot('blinkLeftOpen'), slot('blinkRightOpen')],
  LID_CLOSED = [slot('blinkLeftClosed'), slot('blinkRightClosed')];
const RAD = Math.PI / 180;

/** Remplace le regard et rien d'autre ; `share` nul le laisse au bit près. */
function lookTo(weights: Float32Array, x: number, y: number, share: number) {
  if (share <= 0) return;
  [x, -x, y, -y].forEach((value, i) => {
    const at = LOOK[i]!;
    weights[at] = weights[at]! * (1 - share) + clamp(value) * share;
  });
}
const raise = (weights: Float32Array, channel: FaceChannel, value: number) => {
  const at = slot(channel);
  if (value > weights[at]!) weights[at] = clamp(value);
};

export interface SceneFrame {
  /** Tête, degrés : gauche du personnage et haut positifs. */
  readonly headYaw: number;
  readonly headPitch: number;
  /** Cible du regard dans la pièce, puis regard dans le repère de la tête, degrés. */
  readonly gazeYaw: number;
  readonly gazePitch: number;
  /** Poids du regard, −1 à 1. */
  readonly x: number;
  readonly y: number;
  /** Fermeture des paupières, 0 à 1. */
  readonly lid: number;
}
/** Une scène à l'instant `t`, sans état : la même à chaque lecture. */
export function sceneFrame(scene: FaceSceneSpec, t: number): SceneFrame {
  let gazeYaw = 0,
    gazePitch = 0,
    headYaw = 0,
    headPitch = 0,
    yaw = 0,
    pitch = 0,
    towards = [0, 0];
  const blinks = [...(scene.blinks ?? [])];
  for (const [at, nextYaw, nextPitch, share] of scene.looks) {
    const eyes = smooth((t - at) / FACE_SCENES.eyes),
      head = smooth((t - at - FACE_SCENES.headDelay) / FACE_SCENES.head),
      next = [nextYaw * share, nextPitch * share];
    gazeYaw += (nextYaw - yaw) * eyes;
    gazePitch += (nextPitch - pitch) * eyes;
    headYaw += (next[0]! - towards[0]!) * head;
    headPitch += (next[1]! - towards[1]!) * head;
    if (Math.hypot(nextYaw - yaw, nextPitch - pitch) >= FACE_SCENES.blinkFrom) blinks.push(at);
    [yaw, pitch, towards] = [nextYaw, nextPitch, next];
  }
  headYaw += scene.yaw ? sampleTrack(scene.yaw, t) : 0;
  headPitch += scene.pitch ? sampleTrack(scene.pitch, t) : 0;
  const { close, hold, open } = FACE_MOTION.blink;
  let lid = 0;
  for (const at of blinks) lid = Math.max(lid, smooth((t - at) / close) * (1 - smooth((t - at - close - hold) / open)));
  const x = (gazeYaw - headYaw) / EYE_CONTACT.yaw,
    up = gazePitch - headPitch,
    y = up / (up > 0 ? EYE_CONTACT.up : EYE_CONTACT.down),
    within = (value: number) => Math.max(-1, Math.min(1, value));
  return { headYaw, headPitch, gazeYaw, gazePitch, x: within(x), y: within(y), lid };
}

/** Part laissée au regard : nulle pour une pose de travail ou des yeux forcés clos. */
class EyeShare {
  private value: number | null = null;
  step(delta: number, input: FaceMotionInput, wanted = 1) {
    const target = input.pose ? 0 : wanted,
      next = this.value === null ? target : approach(this.value, target, delta, EYE_CONTACT.tau);
    return (this.value = Math.abs(next - target) < 1e-3 ? target : next);
  }
}

/** Joue une scène une fois. `onEnd` prévient l'interface, scène finie ou interrompue. */
export class FaceScene implements FaceStage {
  readonly holds = false;
  readonly quiet = true;
  head: HeadAngles;
  private age = 0;
  private eyes = new EyeShare();
  private over = false;
  constructor(
    readonly spec: FaceSceneSpec,
    private from: HeadAngles,
    private onEnd?: () => void,
  ) {
    this.head = from;
  }
  apply(delta: number, weights: Float32Array, input: FaceMotionInput, share: number) {
    const { spec } = this,
      t = (this.age += delta);
    if (t >= spec.duration) {
      this.head = { yaw: 0, pitch: 0 };
      return false;
    }
    const frame = sceneFrame(spec, t),
      enter = smooth(t / FACE_SCENES.enter),
      shown = share * enter * (1 - smooth((t - spec.duration + FACE_SCENES.leave) / FACE_SCENES.leave)),
      seen = shown * this.eyes.step(delta, input),
      { openStage } = FACE_MOTION.blink,
      lid = input.keepOpen ? 0 : frame.lid;
    // Vers le bas, la tête tourne autour de l'axe x positif : le haut d'une scène est un angle négatif.
    this.head = {
      yaw: this.from.yaw * (1 - enter) + frame.headYaw * RAD,
      pitch: this.from.pitch * (1 - enter) - frame.headPitch * RAD,
    };
    lookTo(weights, frame.x, frame.y, seen);
    if (seen > 0) {
      // Les clignements de la scène remplacent ceux du hasard.
      for (const at of LID_OPEN) weights[at] = weights[at]! * (1 - seen) + clamp(lid / openStage) * seen;
      for (const at of LID_CLOSED)
        weights[at] = weights[at]! * (1 - seen) + clamp((lid - openStage) / (1 - openStage)) * seen;
    }
    for (const [channel, track] of Object.entries(spec.features) as [Feature, Track][])
      raise(weights, channel, sampleTrack(track, t) * shown);
    return true;
  }
  end() {
    if (this.over) return;
    this.over = true;
    this.onEnd?.();
  }
}

/** Curseurs de la pose tenue : 0 à 1, et −1 à 1 pour le regard (droite de l'écran et haut positifs). */
export interface HeldPose {
  smile: number;
  /** Sourire à dents visibles ; il prend la place du sourire lèvres closes à mesure qu'il monte. */
  teeth: number;
  brows: number;
  squint: number;
  gazeX: number;
  gazeY: number;
}
export const REST_POSE: Readonly<HeldPose> = Object.freeze({
  smile: 0,
  teeth: 0,
  brows: 0,
  squint: 0,
  gazeX: 0,
  gazeY: 0,
});
const POSE_KEYS = Object.keys(REST_POSE) as (keyof HeldPose)[];
export const isRestPose = (pose: Readonly<HeldPose>) => POSE_KEYS.every(key => pose[key] === 0);

/** Pose tenue tant qu'elle n'est pas relâchée. Tous les curseurs à zéro, le visage reste celui d'avant, au bit près. */
export class FaceHold implements FaceStage {
  readonly holds = true;
  readonly head = null;
  private shown: HeldPose = { ...REST_POSE };
  private wanted: HeldPose = { ...REST_POSE };
  private eyes = new EyeShare();
  set(pose: Readonly<HeldPose>) {
    for (const key of POSE_KEYS) {
      const value = Number.isFinite(pose[key]) ? pose[key] : 0;
      this.wanted[key] = Math.max(key.startsWith('gaze') ? -1 : 0, Math.min(1, value));
    }
  }
  /** La bouche ne parle pas sous une pose. */
  get quiet() {
    return !isRestPose(this.shown) || !isRestPose(this.wanted);
  }
  apply(delta: number, weights: Float32Array, input: FaceMotionInput, share: number) {
    const { shown, wanted } = this;
    for (const key of POSE_KEYS) {
      const next = approach(shown[key], wanted[key], delta, FACE_SCENES.hold);
      shown[key] = Math.abs(next - wanted[key]) < 1e-3 ? wanted[key] : next;
    }
    raise(weights, 'softSmile', shown.smile * share);
    raise(weights, 'openSmile', shown.teeth * share);
    raise(weights, 'browRaise', shown.brows * share);
    raise(weights, 'softSquint', shown.squint * share);
    // Curseurs du regard au centre : les yeux gardent leur vie, ou suivent la caméra.
    const aimed = wanted.gazeX || wanted.gazeY ? 1 : 0;
    lookTo(weights, shown.gazeX, shown.gazeY, share * this.eyes.step(delta, input, aimed));
    return true;
  }
}
