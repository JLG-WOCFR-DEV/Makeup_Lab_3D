import { readJSONPreference, writeJSONPreference } from './preference-store';
import { routineStepOf } from '../../../packages/domain/src';

/** Micro-vie et poses du visage, hors look et hors projet. Modifier ces constantes exige un nouveau modèle. */
export const FACE_MOTION = {
  model: 'face-motion-v1',
  blink: { minimumGap: 2.2, meanGap: 3.4, close: 0.085, hold: 0.025, open: 0.17, double: 0.12, openStage: 0.55 },
  closure: { close: 0.34, open: 0.42 },
  saccade: { minimumGap: 1.4, meanGap: 2.2, reach: 0.3, lift: 0.17, tau: 0.016 },
  /** Regard levé pour dégager la paupière inférieure ; un poids 1 vaut 0,4 du contrôle Epic. */
  lookUp: 0.9,
  breath: { period: 4.6, weight: 0.42 },
  expression: { minimumGap: 7, meanGap: 6, rise: 1.1, hold: 1.3, fall: 1.6, weight: 0.34 },
  /** Le visage se fige dès que le pinceau approche la zone concernée. */
  brushRadius: { eyes: 1.75, mouth: 1.25 },
  lips: { delay: 1.5, duration: 2.3 },
  /** Le pli peint plus sombre par Epic n'est visible que fermé : gain d'albédo sur la seule paupière mobile. */
  lidLift: { gain: 1.42, from: 0.12, to: 0.55 },
  pose: { selection: 3, away: 1.4 },
} as const;

export const FACE_MOTION_CHANNELS = [
  'blinkLeftOpen',
  'blinkLeftClosed',
  'blinkRightOpen',
  'blinkRightClosed',
  'lookUp',
  'lookDown',
  'lookLeft',
  'lookRight',
  'lipsPress',
  'lipsPout',
  'lipsRub',
  'browRaise',
  'softSmile',
  'breath',
  'softSquint',
  'jawRelax',
] as const;
export type FaceMotionChannel = (typeof FACE_MOTION_CHANNELS)[number];
/** `openSmile` (open-smile-v2) : sourire à dents visibles, cuit à part et facultatif, à la suite des seize canaux. */
export const FACE_CHANNELS = [...FACE_MOTION_CHANNELS, 'openSmile'] as const;
export type FaceChannel = (typeof FACE_CHANNELS)[number];
const slot = Object.fromEntries(FACE_CHANNELS.map((id, index) => [id, index])) as Record<FaceChannel, number>;
/** Il pose toute la bouche : les autres mouvements des lèvres s'effacent dans la même mesure. */
const UNDER_OPEN_SMILE = (['lipsPress', 'lipsPout', 'lipsRub', 'softSmile', 'jawRelax'] as const).map(id => slot[id]);

export type FacePose = 'closed' | 'up';
/** Gestes réels : paupières travaillées yeux fermés, dessous de l'œil regard levé. */
export const FACE_STEP_POSES: Readonly<Record<string, FacePose>> = {
  'base-paupieres': 'closed',
  'fard-coin-externe': 'closed',
  'fard-paupiere-mobile': 'closed',
  'fard-coin-interne': 'closed',
  'fard-transition': 'closed',
  eyeliner: 'closed',
  anticernes: 'up',
  'khol-beige': 'up',
};
/** Le geste de fin suit les produits de bouche couvrants ; le contour se termine par le rouge. */
export const LIP_FINISH_STEPS: readonly string[] = ['rouge-levres', 'encre-levres', 'baume-levres'];
export const facePoseFor = (productId: string): FacePose | null =>
  FACE_STEP_POSES[routineStepOf(productId)?.id ?? ''] ?? null;
export const finishesLips = (productId: string) => LIP_FINISH_STEPS.includes(routineStepOf(productId)?.id ?? '');

/** Yeux forcés partout dans l'app, au-dessus des poses d'étape : `auto` laisse les étapes décider. */
export type ForcedEyes = 'auto' | 'open' | 'closed';
export const FORCED_EYES: readonly ForcedEyes[] = ['auto', 'open', 'closed'];
export interface FaceMotionSettings {
  enabled?: boolean;
  intensity: number;
  eyeSteps: boolean;
  lipFinish: boolean;
  eyes: ForcedEyes;
  /** « Discussion au salon » muette au repos (`face-talk-v1`), additive et désactivée par défaut hors studio. */
  salonTalk?: boolean;
  /** Les yeux suivent la caméra (`eye-contact-v1`), puis la tête (`head-follow-v1`). Absent : jamais choisi. */
  eyeContact?: boolean;
}
export const DEFAULT_FACE_MOTION: FaceMotionSettings = { intensity: 1, eyeSteps: true, lipFinish: true, eyes: 'auto' };
export const FACE_MOTION_INTENSITY = { min: 0, max: 1.5, step: 0.05 } as const;
export function faceMotionSettings(input?: Partial<FaceMotionSettings> | null): FaceMotionSettings {
  const intensity = Number(input?.intensity);
  return {
    ...(typeof input?.enabled === 'boolean' ? { enabled: input.enabled } : {}),
    intensity: Number.isFinite(intensity)
      ? Math.min(FACE_MOTION_INTENSITY.max, Math.max(FACE_MOTION_INTENSITY.min, intensity))
      : DEFAULT_FACE_MOTION.intensity,
    eyeSteps: typeof input?.eyeSteps === 'boolean' ? input.eyeSteps : true,
    lipFinish: typeof input?.lipFinish === 'boolean' ? input.lipFinish : true,
    eyes: FORCED_EYES.includes(input?.eyes as ForcedEyes) ? (input!.eyes as ForcedEyes) : 'auto',
    ...(typeof input?.salonTalk === 'boolean' ? { salonTalk: input.salonTalk } : {}),
    ...(typeof input?.eyeContact === 'boolean' ? { eyeContact: input.eyeContact } : {}),
  };
}
const KEY = 'makeup-lab.face-motion.v1';
export const SALON_TALK_KEY = 'makeup-lab.salon-talk.v1';
/** « Discussion au salon » muette au repos (lot 34), additive sur les canaux cuits de face-motion-v1. */
export const FACE_TALK = {
  model: 'face-talk-v1',
  fadeInTau: 0.22,
  fadeOutTau: 0.03,
  speakMin: 2.2,
  speakMean: 1.8,
  listenMin: 1.6,
  listenMean: 1.3,
  maxNodRad: 0.026,
} as const;
/**
 * eye-contact-v1 : le regard suit la caméra, dans la course cuite des yeux. Un poids 1 tourne l'œil de 16° de côté
 * (15 à 17 selon l'œil), 12° vers le haut et 16° vers le bas, relevé sur les neuf visages. Au-delà de `hold`, une vraie
 * personne tournerait la tête : le regard revient doucement devant plutôt que de rester coincé dans le coin.
 */
export const EYE_CONTACT = {
  model: 'eye-contact-v1',
  yaw: 16,
  up: 12,
  down: 16,
  hold: 40,
  release: 70,
  /** Suivi de la caméra (s), et part gardée des petits mouvements spontanés. */
  tau: 0.07,
  wander: 0.3,
} as const;
export interface GazeTarget {
  readonly x: number;
  readonly y: number;
}
/** Poids du regard vers une direction donnée en degrés, dans le repère de la tête : gauche du personnage et haut positifs. */
export function gazeToward(yaw: number, pitch: number): GazeTarget {
  const x = yaw / EYE_CONTACT.yaw,
    y = pitch / (pitch > 0 ? EYE_CONTACT.up : EYE_CONTACT.down),
    reach = Math.hypot(x, y),
    { hold, release } = EYE_CONTACT;
  if (!Number.isFinite(reach) || reach === 0) return { x: 0, y: 0 };
  const kept = (1 - smooth((Math.hypot(yaw, pitch) - hold) / (release - hold))) / Math.max(1, reach);
  return { x: x * kept, y: y * kept };
}
/** Allumé tant que personne n'a choisi ; un choix enregistré, même « non », est gardé. */
const withEyeContact = (input?: Partial<FaceMotionSettings> | null): FaceMotionSettings => ({
  eyeContact: true,
  ...faceMotionSettings(input),
});
export function preferredFaceMotion(): FaceMotionSettings {
  return readJSONPreference(KEY, value => withEyeContact(value as Partial<FaceMotionSettings> | null), withEyeContact);
}
export function rememberFaceMotion(settings: FaceMotionSettings) {
  writeJSONPreference(KEY, faceMotionSettings(settings));
}
export function preferredSalonTalk(): boolean {
  return readJSONPreference(
    SALON_TALK_KEY,
    value => (typeof value === 'boolean' ? value : true),
    () => true,
  );
}
export function rememberSalonTalk(enabled: boolean) {
  writeJSONPreference(SALON_TALK_KEY, !!enabled);
}
export const faceMotionEnabled = (settings: FaceMotionSettings | undefined, reducedMotion: boolean) =>
  !!settings && (settings.enabled ?? !reducedMotion);
export const salonTalkEnabled = (settings: FaceMotionSettings | undefined, reducedMotion: boolean) =>
  !reducedMotion && faceMotionEnabled(settings, reducedMotion) && settings?.salonTalk === true;

export interface FaceMotionInput {
  /** Micro-vie, clignements et regard. La pose fonctionnelle des yeux reste active sans elle. */
  live: boolean;
  intensity: number;
  pose: FacePose | null;
  /** Pinceau tout près : aucun nouveau mouvement sous la pointe. */
  holdEyes: boolean;
  holdMouth: boolean;
  /** Yeux forcés ouverts : aucun clignement. */
  keepOpen?: boolean;
  /** Discussion silencieuse au repos (`face-talk-v1`), suspendue immédiatement dès que `holdMouth` ou un trait commence. */
  salonTalk?: boolean;
  /** Direction de la caméra (`gazeToward`), pour « Regard caméra » et `eyeContact`. */
  camera?: GazeTarget | null;
  /** Le regard suit la caméra entre les gestes ; les yeux restent où ils sont sous le pinceau. */
  eyeContact?: boolean;
  /** Scène ou pose tenue permise (`FaceStage`) : jamais un pinceau en main. */
  stage?: boolean;
}
/** Tête en radians, dans le sens du groupe `HeadPoise` : gauche du personnage et bas positifs. */
export interface HeadAngles {
  readonly yaw: number;
  readonly pitch: number;
}
/**
 * Ce qui se joue par-dessus la micro-vie : scène ou pose tenue de `face-scenes.ts`, chargé à la demande. `share` va de
 * 0 à 1 selon que la main est libre. `apply` rend faux une fois terminé ; `end` suit toujours, même interrompu.
 */
export interface FaceStage {
  apply(delta: number, weights: Float32Array, input: FaceMotionInput, share: number): boolean;
  /** Reste en place quand un pinceau l'a fait céder, et revient ensuite. Une scène, elle, s'arrête. */
  readonly holds: boolean;
  /** Suspend la « Discussion au salon ». */
  readonly quiet: boolean;
  readonly head: HeadAngles | null;
  end?(): void;
}
/** Vitesse à laquelle la main libre rend la pose, et le pinceau la fait céder (s). */
const STAGE_TAU = 0.05;
/** Pose des yeux retenue : les yeux forcés passent avant la pose d'étape. Forcés ouverts, le regard levé reste permis. */
export const forcedEyePose = (eyes: ForcedEyes, step: FacePose | null): FacePose | null =>
  eyes === 'closed' ? 'closed' : eyes === 'open' ? (step === 'up' ? 'up' : null) : step;

export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const smooth = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
export const approach = (value: number, target: number, delta: number, tau: number) =>
  value + (target - value) * (1 - Math.exp(-delta / tau));
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export type Track = readonly (readonly [number, number])[];
/** Avant la première clé d'une piste : sa première valeur. */
export const sampleTrack = (track: Track, time: number) => {
  for (let i = 1; i < track.length; i++) {
    const [t0, v0] = track[i - 1]!,
      [t1, v1] = track[i]!;
    if (time < t1) return v0 + (v1 - v0) * smooth((time - t0) / (t1 - t0));
  }
  return track.at(-1)![1];
};
/** Lèvres pressées, frottées, puis petite moue et retour. */
export const LIP_TRACKS = {
  press: [
    [0, 0],
    [0.28, 1],
    [0.62, 0.85],
    [0.92, 1],
    [1.14, 0.15],
    [1.34, 0],
  ],
  rub: [
    [0.26, 0],
    [0.48, 0.55],
    [0.72, -0.55],
    [0.94, 0],
  ],
  pout: [
    [1.04, 0],
    [1.36, 0.85],
    [1.76, 0.85],
    [2.3, 0],
  ],
} as const satisfies Record<string, Track>;

/** Expressions déclenchables du mode Shooting (lot 32), additives sur les 16 canaux cuits de face-motion-v1. */
export type ShootingExpressionId = 'smile' | 'wink' | 'gaze' | 'pout' | 'catwalk';
export interface ShootingExpressionSpec {
  readonly id: ShootingExpressionId;
  readonly label: string;
  readonly duration: number;
}
export const SHOOTING_EXPRESSIONS: readonly ShootingExpressionSpec[] = [
  { id: 'smile', label: 'Sourire franc', duration: 2.8 },
  { id: 'wink', label: 'Clin d’œil', duration: 1.8 },
  { id: 'gaze', label: 'Regard caméra', duration: 2.6 },
  { id: 'pout', label: 'Moue éditoriale', duration: 2.6 },
  { id: 'catwalk', label: 'Tour de tête Catwalk', duration: 4 },
];
export interface ShootingPose {
  readonly id: ShootingExpressionId;
  readonly age: number;
  readonly duration: number;
  readonly progress: number;
  readonly headYaw: number;
  readonly headPitch: number;
  readonly cameraYaw: number;
  readonly cameraDistanceScale: number;
}
const env = (t: number, a: number, b: number, c: number) => smooth(t / a) * (1 - smooth((t - b) / c));
const CW_YAW: Track = [
  [0, 0],
  [0.95, 0.36],
  [1.4, 0.34],
  [2.55, -0.36],
  [3, -0.34],
  [3.65, 0],
  [4, 0],
];
const CW_CAM: Track = [
  [0, 0],
  [1.1, -0.16],
  [2.7, 0.16],
  [3.85, 0],
  [4, 0],
];
export function catwalkPose(age: number) {
  const t = Math.max(0, Math.min(4, age)),
    e = env(t, 0.8, 3, 1);
  return {
    headYaw: sampleTrack(CW_YAW, t),
    headPitch: e ? -0.05 * e : 0,
    cameraYaw: sampleTrack(CW_CAM, t),
    cameraDistanceScale: 1 - 0.07 * e,
  };
}

/** 0 yeux ouverts, 1 paupières closes ; le pli devient visible surtout en fin de fermeture. */
export const lidClosure = (weights: Float32Array) => Math.max(...lidClosures(weights));
/** Fermeture de chaque œil, gauche du personnage d'abord. */
export const lidClosures = (weights: Float32Array): readonly [number, number] => {
  const { openStage } = FACE_MOTION.blink,
    side = (open: number, closed: number) => smooth(weights[open]! * openStage + weights[closed]! * (1 - openStage));
  return [side(slot.blinkLeftOpen, slot.blinkLeftClosed), side(slot.blinkRightOpen, slot.blinkRightClosed)];
};

/** Décide les poids à chaque frame ; aucune dépendance au rendu, à Three ou à l'horloge du navigateur. */
export class FaceMotionDirector {
  readonly weights = new Float32Array(FACE_CHANNELS.length);
  private random: () => number;
  private eyeTime = 0;
  private mouthTime = 0;
  private micro = 0;
  private closure = 0;
  private lift = 0;
  private blinkAge: number | null = null;
  private nextBlink: number;
  private queuedBlink = false;
  private gaze = { x: 0, y: 0, targetX: 0, targetY: 0, next: 0 };
  private contact = { x: 0, y: 0, share: 0 };
  private expression: { channel: 'browRaise' | 'softSmile'; age: number } | null = null;
  private nextExpression: number;
  private lipAge: number | null = null;
  private lipFade = 1;
  private shooting: { id: ShootingExpressionId; age: number; duration: number } | null = null;
  private stage: FaceStage | null = null;
  private stageShare = 0;
  /** Une scène interrompue par un pinceau ne reprend pas. */
  private stageLeaving = false;
  private talkRandom: () => number;
  private talkFade = 0;
  private talkPhase: 'speak' | 'listen' = 'speak';
  private talkAge = 0;
  private talkDuration = 3.1;
  private talkRate = 3.1;
  private talkAccent = 0.5;
  private talkBias = 0;
  private talkNod = 0;
  /** Coup d'œil de la discussion : voulu, montré, et vrai tant qu'il rejoint le premier après un passage du pinceau. */
  private talkGlance = { wanted: 0, shown: 0, easing: false };
  constructor(seed = 1) {
    this.random = seeded(seed);
    this.talkRandom = seeded((seed ^ 0x51a7b3c9) | 0);
    this.nextBlink = this.gap(FACE_MOTION.blink.minimumGap, FACE_MOTION.blink.meanGap);
    this.gaze.next = this.gap(FACE_MOTION.saccade.minimumGap, FACE_MOTION.saccade.meanGap);
    this.nextExpression = this.gap(FACE_MOTION.expression.minimumGap, FACE_MOTION.expression.meanGap);
    this.nextTalkPhase('speak');
  }
  private nextTalkPhase(phase: 'speak' | 'listen') {
    this.talkPhase = phase;
    this.talkAge = 0;
    const min = phase === 'speak' ? FACE_TALK.speakMin : FACE_TALK.listenMin;
    const mean = phase === 'speak' ? FACE_TALK.speakMean : FACE_TALK.listenMean;
    this.talkDuration = min - mean * Math.log(1 - this.talkRandom() * 0.9);
    this.talkRate = 2.6 + this.talkRandom() * 1.5;
    this.talkAccent = 0.35 + this.talkRandom() * 0.5;
    this.talkBias = this.talkRandom() * 2 - 1;
  }
  get salonNod() {
    return this.talkNod;
  }
  get salonTalkLevel() {
    return this.talkFade;
  }
  private gap(minimum: number, mean: number) {
    return minimum - mean * Math.log(1 - this.random() * 0.95);
  }
  get horizontalGaze() {
    return this.gaze.x;
  }
  /** Regard de fin de trait en cours, jusqu'à la saccade suivante. */
  glancing = false;
  /** Aucune paupière ni regard en transit : un trait commencé maintenant se reprendra à la même pose. */
  settled(pose: FacePose | null) {
    return (
      !this.staged &&
      this.blinkAge === null &&
      this.closure === (pose === 'closed' ? 1 : 0) &&
      Math.abs(this.lift - (pose === 'up' ? FACE_MOTION.lookUp : 0)) < 0.01 &&
      (pose !== 'closed' || Math.abs(this.gaze.x) + Math.abs(this.gaze.y) < 0.001) &&
      (pose === null || Math.abs(this.contact.x) + Math.abs(this.contact.y) < 0.001)
    );
  }
  /** Pose atteinte sans délai : recours d'un appui plus court que la transition. */
  settle(delta: number, input: FaceMotionInput) {
    this.blinkAge = null;
    this.yieldStage(0);
    this.closure = input.pose === 'closed' ? 1 : 0;
    this.lift = input.pose === 'up' ? FACE_MOTION.lookUp : 0;
    if (input.pose) this.contact.x = this.contact.y = this.contact.share = 0;
    if (input.pose === 'closed') this.gaze.x = this.gaze.y = this.gaze.targetX = this.gaze.targetY = 0;
    return this.step(delta, input);
  }
  /** Réajustement après retrait du pinceau, une fois la paupière rouverte. */
  glanceAfterStroke(intensity: number) {
    this.glancing = true;
    this.gaze.targetX = (this.random() < 0.5 ? -1 : 1) * FACE_MOTION.saccade.reach * 0.85 * intensity;
    this.gaze.next = this.gap(FACE_MOTION.saccade.minimumGap, FACE_MOTION.saccade.meanGap);
  }
  get lipsPlaying() {
    return this.lipAge !== null;
  }
  playLips() {
    this.lipAge = 0;
    this.lipFade = 1;
  }
  /** Expression déclenchable du mode Shooting (déterministe, additive, retour exact au repos). */
  playExpression(id: ShootingExpressionId) {
    const spec = SHOOTING_EXPRESSIONS.find(entry => entry.id === id);
    if (!spec) return;
    if (!this.stage?.holds) this.perform(null);
    this.shooting = { id, age: 0, duration: spec.duration };
    if (id === 'gaze' || id === 'wink') this.blinkAge = null;
  }
  clearExpression() {
    this.shooting = null;
  }
  /** Joue une scène ou tient une pose par-dessus la micro-vie ; `null` l'arrête aussitôt. */
  perform(stage: FaceStage | null) {
    if (stage === this.stage) return;
    this.stage?.end?.();
    this.stage = stage;
    this.stageShare = 0;
    this.stageLeaving = false;
    if (stage && !stage.holds) this.shooting = null;
  }
  /** Le visage affiché n'est pas encore rendu au pinceau. */
  get staged() {
    return this.stageShare > 0;
  }
  /** Tête menée par une scène ; `null` dès qu'elle cède, la tête revient alors par son ressort. */
  get stageHead(): HeadAngles | null {
    return this.stageShare === 1 ? this.stage!.head : null;
  }
  private yieldStage(share: number) {
    const shown = this.stageShare;
    this.stageShare = share;
    if (share < shown && this.stage && !this.stage.holds) {
      this.stageLeaving = true;
      this.stage.end?.();
    }
    if (share === 0 && shown > 0 && !this.stage?.holds) this.perform(null);
  }
  private stepStage(delta: number, input: FaceMotionInput) {
    const { stage } = this;
    if (!stage) return;
    const target = input.stage && !this.stageLeaving ? 1 : 0,
      next = approach(this.stageShare, target, delta, STAGE_TAU),
      // Une scène fait sa propre entrée : elle prend la main d'un coup.
      share = Math.abs(next - target) < 1e-3 || (target && !stage.holds) ? target : next;
    if (share !== this.stageShare) this.yieldStage(share);
    if (this.stageShare > 0 && !stage.apply(delta, this.weights, input, this.stageShare)) this.perform(null);
  }
  get activeExpression(): ShootingPose | null {
    const s = this.shooting;
    if (!s) return null;
    const cw = s.id === 'catwalk' ? catwalkPose(s.age) : null;
    return {
      id: s.id,
      age: s.age,
      duration: s.duration,
      progress: clamp(s.age / s.duration),
      headYaw: cw?.headYaw ?? 0,
      headPitch: cw?.headPitch ?? 0,
      cameraYaw: cw?.cameraYaw ?? 0,
      cameraDistanceScale: cw?.cameraDistanceScale ?? 1,
    };
  }
  /** Rendu neutre exact pour les exports et aperçus, sans perdre le fil de l'animation. */
  rest() {
    this.weights.fill(0);
    this.closure = 0;
    this.lift = 0;
    this.blinkAge = null;
    this.lipAge = null;
    this.shooting = null;
    if (!this.stage?.holds) this.perform(null);
    this.talkGlance = { wanted: 0, shown: 0, easing: false };
    this.gaze.x = this.gaze.y = 0;
    this.contact.x = this.contact.y = this.contact.share = 0;
    this.micro = 0;
    this.talkFade = 0;
    this.talkNod = 0;
    return this.weights;
  }
  /** `haste` accélère seulement la mise en place des yeux, jamais la micro-vie. */
  step(delta: number, input: FaceMotionInput, haste = 1) {
    const w = this.weights;
    if (!(delta > 0) || !Number.isFinite(delta)) return w;
    this.micro = approach(this.micro, input.live ? input.intensity : 0, delta, 0.7);
    if (!input.holdEyes) this.eyeTime += delta;
    if (!input.holdMouth) this.mouthTime += delta;
    this.stepEyes(delta, input, haste);
    this.stepExpressions(delta, input);
    const { micro } = this,
      breath = this.eyeTime + this.mouthTime;
    // Trois sinus incommensurables : aucune boucle perceptible.
    const drift = (time: number, a: number, b: number) => 0.5 * Math.sin(time * a) + 0.5 * Math.sin(time * b + 1.3);
    w[slot.breath] =
      micro * FACE_MOTION.breath.weight * (0.5 - 0.5 * Math.cos((breath * Math.PI) / FACE_MOTION.breath.period));
    w[slot.softSquint] = micro * (0.08 + 0.05 * drift(this.eyeTime, 0.31, 0.47));
    const expression = this.expression,
      shape = expression ? this.expressionShape(expression.age) : 0;
    w[slot.browRaise] =
      micro * (0.05 * drift(this.eyeTime, 0.23, 0.37) + (expression?.channel === 'browRaise' ? shape : 0));
    w[slot.softSmile] =
      micro * (0.09 + 0.05 * drift(this.mouthTime, 0.19, 0.29) + (expression?.channel === 'softSmile' ? shape : 0));
    w[slot.jawRelax] = micro * (0.14 + 0.08 * drift(this.mouthTime, 0.17, 0.41));
    this.stepLips(delta, input);
    w[slot.openSmile] = 0;
    this.talkGlance.wanted = 0;
    this.stepSalonTalk(delta, input);
    this.stepTalkGlance(delta, input);
    this.stepStage(delta, input);
    if (this.shooting) this.stepShooting(delta, input);
    const open = w[slot.openSmile]!;
    if (open > 0) for (const at of UNDER_OPEN_SMILE) w[at] = w[at]! * (1 - open);
    return w;
  }
  /** « Discussion au salon » muette (`face-talk-v1`) : cycles syllabiques doux, pauses d'écoute et coupure rapide sur holdMouth. */
  private stepSalonTalk(delta: number, input: FaceMotionInput) {
    const active =
      !!input.salonTalk &&
      input.live &&
      !input.holdMouth &&
      !this.shooting &&
      !this.stage?.quiet &&
      this.lipAge === null;
    this.talkFade = approach(this.talkFade, active ? 1 : 0, delta, active ? FACE_TALK.fadeInTau : FACE_TALK.fadeOutTau);
    if (!active && this.talkFade < 0.002) {
      this.talkFade = 0;
      this.talkNod = 0;
      return;
    }
    if (this.talkFade <= 0) {
      this.talkNod = 0;
      return;
    }
    this.talkAge += delta;
    if (this.talkAge >= this.talkDuration) {
      this.nextTalkPhase(this.talkPhase === 'speak' ? 'listen' : 'speak');
    }
    const w = this.weights,
      gain = this.talkFade * Math.min(1.25, Math.max(0, input.intensity)),
      t = this.talkAge,
      phrase = smooth(t / 0.35) * (1 - smooth((t - (this.talkDuration - 0.4)) / 0.4));
    const add = (ch: FaceMotionChannel, amount: number) => {
      if (amount > 0) w[slot[ch]] = clamp(w[slot[ch]]! + amount);
    };
    if (this.talkPhase === 'speak') {
      const syl = t * this.talkRate * Math.PI * 2;
      const carrier = 0.5 + 0.5 * Math.sin(syl);
      const sub = 0.5 + 0.5 * Math.sin(syl * 0.53 + 1.1);
      const open = Math.pow(carrier, 1.3) * (0.45 + 0.55 * sub) * phrase;
      const round = Math.pow(0.5 + 0.5 * Math.sin(syl * 0.72 + 2.2), 1.6) * phrase;
      const press = Math.pow(1 - carrier, 2.6) * (0.35 + 0.65 * (1 - sub)) * phrase;
      const accent = Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + this.talkAccent * 4), 2) * phrase;
      add('jawRelax', 0.34 * open * gain);
      add('lipsPout', 0.24 * round * gain);
      add('lipsPress', 0.2 * press * gain);
      add('softSmile', (0.12 + 0.08 * accent) * phrase * gain);
      add('browRaise', 0.14 * accent * gain);
      add('softSquint', 0.08 * phrase * gain);
      this.talkGlance.wanted = Math.sin(t * 1.15 + this.talkBias * 3) * 0.09 * phrase * gain;
      this.talkNod = Math.sin(t * 2.4 + 0.4) * FACE_TALK.maxNodRad * (0.45 + 0.55 * accent) * phrase * gain;
    } else {
      // Pause d'écoute attentive : sourire complice et léger hochement approbateur, bouche calme.
      const listenEnv = smooth(t / 0.45) * (1 - smooth((t - (this.talkDuration - 0.5)) / 0.5));
      const nodPulse = Math.sin(Math.min(t, 1.4) * Math.PI * 1.4) * (1 - smooth((t - 1.1) / 0.45));
      add('softSmile', 0.2 * listenEnv * gain);
      add('softSquint', 0.11 * listenEnv * gain);
      add('browRaise', 0.08 * Math.max(0, nodPulse) * gain);
      this.talkNod = nodPulse * FACE_TALK.maxNodRad * 0.85 * gain;
    }
  }
  /** Sous le pinceau, le coup d'œil se fige : le couper net faisait sauter les yeux de 1,4°. Une pose de travail l'efface. */
  private stepTalkGlance(delta: number, input: FaceMotionInput) {
    const w = this.weights,
      glance = this.talkGlance;
    if (input.pose === 'closed' || (input.pose && input.holdEyes)) {
      glance.shown = 0;
      glance.easing = false;
    } else if (input.holdEyes) glance.easing = true;
    else {
      if (glance.easing) glance.shown = approach(glance.shown, glance.wanted, delta, EYE_CONTACT.tau);
      if (!glance.easing || Math.abs(glance.shown - glance.wanted) < 1e-3) {
        glance.shown = glance.wanted;
        glance.easing = false;
      }
    }
    // Face à la caméra, il se réduit comme les autres mouvements spontanés ; option coupée, la part vaut un.
    const seen = glance.shown * this.ownShare;
    if (seen > 0) w[slot.lookLeft] = clamp(w[slot.lookLeft]! + seen);
    else if (seen < 0) w[slot.lookRight] = clamp(w[slot.lookRight]! - seen);
  }
  private stepShooting(delta: number, input: FaceMotionInput) {
    const s = this.shooting!;
    if ((s.age += delta) >= s.duration) {
      this.shooting = null;
      return;
    }
    const w = this.weights,
      t = s.age,
      up = (ch: FaceMotionChannel, v: number) => {
        w[slot[ch]] = clamp(Math.max(w[slot[ch]]!, v));
      };
    if (s.id === 'smile') {
      const e = env(t, 0.35, 2.15, 0.65);
      up('softSmile', 0.92 * e);
      up('softSquint', 0.45 * e);
      up('browRaise', 0.18 * e);
      up('jawRelax', 0.12 * e);
    } else if (s.id === 'wink') {
      const shut = env(t, 0.18, 0.95, 0.35),
        e = env(t, 0.25, 1.25, 0.55),
        o = FACE_MOTION.blink.openStage;
      if (input.pose !== 'closed') w[slot.blinkLeftOpen] = w[slot.blinkLeftClosed] = 0;
      up('blinkRightOpen', shut / o);
      up('blinkRightClosed', (shut - o) / (1 - o));
      up('softSmile', 0.38 * e);
      up('browRaise', 0.22 * e);
      up('softSquint', 0.18 * e);
    } else if (s.id === 'gaze') {
      const e = env(t, 0.3, 2, 0.6),
        k = 1 - e;
      for (const ch of ['lookLeft', 'lookRight', 'lookDown'] as const) w[slot[ch]] = w[slot[ch]]! * k;
      if (input.pose !== 'up') w[slot.lookUp] = w[slot.lookUp]! * k;
      if (input.pose !== 'closed')
        for (const ch of ['blinkLeftOpen', 'blinkRightOpen', 'blinkLeftClosed', 'blinkRightClosed'] as const)
          w[slot[ch]] = w[slot[ch]]! * k;
      // « Regard caméra » vise vraiment la caméra, où qu'elle soit ; sans direction connue, il regarde droit devant.
      if (input.camera && !input.pose) {
        const { x, y } = input.camera;
        w[slot.lookLeft] = w[slot.lookLeft]! + Math.max(0, x) * e;
        w[slot.lookRight] = w[slot.lookRight]! + Math.max(0, -x) * e;
        w[slot.lookUp] = w[slot.lookUp]! + Math.max(0, y) * e;
        w[slot.lookDown] = w[slot.lookDown]! + Math.max(0, -y) * e;
      }
      up('softSquint', 0.24 * e);
      up('browRaise', 0.15 * e);
      up('softSmile', 0.12 * e);
    } else if (s.id === 'pout') {
      const e = env(t, 0.32, 1.95, 0.65);
      up('lipsPout', 0.95 * e);
      up('lipsPress', 0.22 * env(t, 0.25, 0.65, 0.35));
      up('softSquint', 0.2 * e);
      up('jawRelax', 0.1 * e);
    } else {
      const c = -catwalkPose(t).headYaw * 0.72,
        e = env(t, 0.6, 3.2, 0.8);
      if (!input.eyeContact) up(c > 0 ? 'lookLeft' : 'lookRight', Math.abs(c));
      up('softSmile', 0.42 * e);
      up('softSquint', 0.22 * e);
      up('browRaise', 0.16 * e);
    }
  }
  private expressionShape(age: number) {
    const { rise, hold, fall, weight } = FACE_MOTION.expression;
    return weight * smooth(age / rise) * (1 - smooth((age - rise - hold) / fall));
  }
  private stepExpressions(delta: number, input: FaceMotionInput) {
    const { rise, hold, fall, minimumGap, meanGap } = FACE_MOTION.expression;
    // Près du pinceau, une expression en cours s'arrête où elle est et aucune nouvelle ne démarre.
    if (this.expression) {
      if (!input.holdEyes && !input.holdMouth) this.expression.age += delta;
      if (this.expression.age > rise + hold + fall) {
        this.expression = null;
        this.nextExpression = this.gap(minimumGap, meanGap);
      }
    } else if (input.live && !input.holdEyes && !input.holdMouth && (this.nextExpression -= delta) <= 0) {
      this.expression = { channel: this.random() < 0.5 ? 'browRaise' : 'softSmile', age: 0 };
    }
  }
  private stepEyes(delta: number, input: FaceMotionInput, haste: number) {
    const w = this.weights,
      { blink, closure, saccade } = FACE_MOTION,
      closed = input.pose === 'closed';
    this.closure = clamp(this.closure + haste * (closed ? delta / closure.close : -delta / closure.open));
    this.lift = approach(
      this.lift,
      input.pose === 'up' ? FACE_MOTION.lookUp : 0,
      delta,
      0.16 / (haste > 1 ? haste * 2 : 1),
    );
    const free = input.live && !input.holdEyes && !input.keepOpen && !closed && this.closure === 0;
    if (this.blinkAge === null) {
      if (free && (this.nextBlink -= delta) <= 0) this.blinkAge = 0;
    } else {
      this.blinkAge += delta * haste;
      if (this.blinkAge > blink.close + blink.hold + blink.open) {
        this.blinkAge = null;
        const again = !this.queuedBlink && this.random() < blink.double;
        this.queuedBlink = again;
        this.nextBlink = again ? 0.09 : this.gap(blink.minimumGap, blink.meanGap);
      }
    }
    const age = this.blinkAge,
      lid = age === null ? 0 : smooth(age / blink.close) * (1 - smooth((age - blink.close - blink.hold) / blink.open));
    const shut = Math.max(lid, smooth(this.closure));
    w[slot.blinkLeftOpen] = w[slot.blinkRightOpen] = clamp(shut / blink.openStage);
    w[slot.blinkLeftClosed] = w[slot.blinkRightClosed] = clamp((shut - blink.openStage) / (1 - blink.openStage));
    if (free && (this.gaze.next -= delta) <= 0) {
      this.glancing = false;
      this.gaze.targetX = (this.random() * 2 - 1) * saccade.reach * input.intensity;
      this.gaze.targetY = (this.random() * 2 - 1) * saccade.lift * input.intensity;
      this.gaze.next = this.gap(saccade.minimumGap, saccade.meanGap);
    }
    if (!input.live || closed) {
      this.gaze.targetX = this.gaze.targetY = 0;
      this.glancing = false;
    }
    // Paupières closes, le regard retourne au centre même sous la pointe : il bombait la paupière d'une quantité différente à chaque retour.
    if (!input.holdEyes || closed) {
      this.gaze.x = approach(this.gaze.x, this.gaze.targetX, delta, saccade.tau);
      this.gaze.y = approach(this.gaze.y, this.gaze.targetY, delta, saccade.tau);
    }
    const { x, y } = this.stepContact(delta, input);
    w[slot.lookLeft] = Math.max(0, x);
    w[slot.lookRight] = Math.max(0, -x);
    w[slot.lookUp] = Math.max(0, y) + this.lift;
    w[slot.lookDown] = Math.max(0, -y);
  }
  /** Part gardée des mouvements spontanés du regard : un sans contact visuel. */
  private get ownShare() {
    return 1 - this.contact.share * (1 - EYE_CONTACT.wander);
  }
  /** eye-contact-v1 : s'ajoute au regard spontané. Coupé, il rend ce regard tel quel, au bit près. */
  private stepContact(delta: number, input: FaceMotionInput) {
    const { contact, gaze } = this,
      follow = !!input.eyeContact && !!input.camera && input.live && !input.pose;
    // Une pose de travail ramène le regard même sous la pointe, comme le regard spontané paupières closes.
    if (!input.holdEyes || input.pose) {
      const tau = input.pose ? FACE_MOTION.saccade.tau : EYE_CONTACT.tau,
        to = (value: number, target: number) => {
          const next = approach(value, target, delta, tau);
          return Math.abs(next - target) < 1e-4 ? target : next;
        };
      contact.x = to(contact.x, follow ? input.camera!.x : 0);
      contact.y = to(contact.y, follow ? input.camera!.y : 0);
      contact.share = to(contact.share, follow ? 1 : 0);
    }
    if (contact.share === 0 && contact.x === 0 && contact.y === 0) return gaze;
    const own = this.ownShare,
      within = (value: number) => Math.max(-1, Math.min(1, value));
    return { x: within(gaze.x * own + contact.x), y: within(gaze.y * own + contact.y) };
  }
  private stepLips(delta: number, input: FaceMotionInput) {
    const w = this.weights;
    if (this.lipAge === null) {
      w[slot.lipsPress] = w[slot.lipsPout] = w[slot.lipsRub] = 0;
      return;
    }
    this.lipAge += delta;
    // Un geste sur la bouche interrompt la moue vite, mais sans saut.
    if (input.holdMouth) this.lipFade = approach(this.lipFade, 0, delta, 0.06);
    const fade = this.lipFade;
    w[slot.lipsPress] = sampleTrack(LIP_TRACKS.press, this.lipAge) * fade;
    w[slot.lipsPout] = sampleTrack(LIP_TRACKS.pout, this.lipAge) * fade;
    w[slot.lipsRub] = sampleTrack(LIP_TRACKS.rub, this.lipAge) * fade;
    if (this.lipAge >= FACE_MOTION.lips.duration || fade < 0.002) {
      this.lipAge = null;
      w[slot.lipsPress] = w[slot.lipsPout] = w[slot.lipsRub] = 0;
    }
  }
}
