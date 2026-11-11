import { routineStepOf } from '../../../packages/domain/src';

/** Micro-vie et poses du visage, hors look et hors projet. Modifier ces constantes exige un nouveau modèle. */
export const FACE_MOTION = {
  model: 'face-motion-v1',
  blink: { minimumGap: 2.2, meanGap: 3.4, close: .085, hold: .025, open: .17, double: .12, openStage: .55 },
  closure: { close: .34, open: .42 },
  saccade: { minimumGap: 1.4, meanGap: 2.2, reach: .3, lift: .17, tau: .016 },
  /** Regard levé pour dégager la paupière inférieure ; un poids 1 vaut 0,4 du contrôle Epic. */
  lookUp: .9,
  breath: { period: 4.6, weight: .42 },
  expression: { minimumGap: 7, meanGap: 6, rise: 1.1, hold: 1.3, fall: 1.6, weight: .34 },
  /** Le visage se fige dès que le pinceau approche la zone concernée. */
  brushRadius: { eyes: 1.75, mouth: 1.25 },
  lips: { delay: 1.5, duration: 2.3 },
  /** Le pli peint plus sombre par Epic n'est visible que fermé : gain d'albédo sur la seule paupière mobile. */
  lidLift: { gain: 1.42, from: .12, to: .55 },
  pose: { selection: 3, away: 1.4 },
} as const;

/**
 * Grand sourire à la demande (canal broadSmile de face-motion-v2), hors look et hors projet. Le réalisateur v1 reste
 * inchangé ; modifier ces constantes exige un nouveau modèle.
 */
export const FACE_SMILE = {
  model: 'face-smile-v1',
  /** Un sourire joué tient `hold` secondes ; la montée et la descente suivent une approche exponentielle. */
  hold: 2.6, tau: .15,
  /** Joues levées avec le sourire ; le petit sourire de micro-vie et la moue s'effacent devant lui. */
  squint: .25,
} as const;

/** Canaux cuits par face-motion-v1 : l'ordre est celui des fichiers déjà publiés. */
export const FACE_MOTION_CHANNELS_V1 = ['blinkLeftOpen', 'blinkLeftClosed', 'blinkRightOpen', 'blinkRightClosed', 'lookUp', 'lookDown', 'lookLeft', 'lookRight',
  'lipsPress', 'lipsPout', 'lipsRub', 'browRaise', 'softSmile', 'breath', 'softSquint', 'jawRelax'] as const;
/**
 * face-motion-v2 ajoute un grand sourire dents visibles après les seize canaux v1. La micro-vie ne le déclenche jamais :
 * seuls le bouton Sourire, la case Garder le sourire (FACE_SMILE) et les poses épinglées l'utilisent. Les poids couvrent toujours les dix-sept canaux ; un visage cuit en v1 ignore le dernier.
 */
export const FACE_MOTION_CHANNELS = [...FACE_MOTION_CHANNELS_V1, 'broadSmile'] as const;
export const FACE_MOTION_BAKES = {
  'face-motion-v2': { meta: 'face-motion-v2.json', channels: FACE_MOTION_CHANNELS as readonly string[] },
  'face-motion-v1': { meta: 'face-motion.json', channels: FACE_MOTION_CHANNELS_V1 as readonly string[] },
} as const;
export type FaceMotionBake = keyof typeof FACE_MOTION_BAKES;
export type FaceMotionChannel = typeof FACE_MOTION_CHANNELS[number];
const slot = Object.fromEntries(FACE_MOTION_CHANNELS.map((id, index) => [id, index])) as Record<FaceMotionChannel, number>;

export type FacePose = 'closed' | 'up';
/** Gestes réels : paupières travaillées yeux fermés, dessous de l'œil regard levé. */
export const FACE_STEP_POSES: Readonly<Record<string, FacePose>> = {
  'base-paupieres': 'closed', 'fard-coin-externe': 'closed', 'fard-paupiere-mobile': 'closed', 'fard-coin-interne': 'closed', 'fard-transition': 'closed',
  eyeliner: 'closed', anticernes: 'up', 'khol-beige': 'up',
};
/** Le geste de fin suit les produits de bouche couvrants ; le contour se termine par le rouge. */
export const LIP_FINISH_STEPS: readonly string[] = ['rouge-levres', 'encre-levres', 'baume-levres'];
export const facePoseFor = (productId: string): FacePose | null => FACE_STEP_POSES[routineStepOf(productId)?.id ?? ''] ?? null;
export const finishesLips = (productId: string) => LIP_FINISH_STEPS.includes(routineStepOf(productId)?.id ?? '');

export interface FaceMotionSettings { enabled?: boolean; intensity: number; eyeSteps: boolean; lipFinish: boolean }
export const DEFAULT_FACE_MOTION: FaceMotionSettings = { intensity: 1, eyeSteps: true, lipFinish: true };
export const FACE_MOTION_INTENSITY = { min: 0, max: 1.5, step: .05 } as const;
export function faceMotionSettings(input?: Partial<FaceMotionSettings> | null): FaceMotionSettings {
  const intensity = Number(input?.intensity);
  return { ...(typeof input?.enabled === 'boolean' ? { enabled: input.enabled } : {}),
    intensity: Number.isFinite(intensity) ? Math.min(FACE_MOTION_INTENSITY.max, Math.max(FACE_MOTION_INTENSITY.min, intensity)) : DEFAULT_FACE_MOTION.intensity,
    eyeSteps: typeof input?.eyeSteps === 'boolean' ? input.eyeSteps : true, lipFinish: typeof input?.lipFinish === 'boolean' ? input.lipFinish : true };
}
const KEY = 'makeup-lab.face-motion.v1';
export function preferredFaceMotion(): FaceMotionSettings {
  try { return faceMotionSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return faceMotionSettings(); }
}
export function rememberFaceMotion(settings: FaceMotionSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(faceMotionSettings(settings))); } catch { /* Choix conservé pour cette session. */ }
}
export const faceMotionEnabled = (settings: FaceMotionSettings | undefined, reducedMotion: boolean) => !!settings && (settings.enabled ?? !reducedMotion);

export interface FaceMotionInput {
  /** Micro-vie, clignements et regard. La pose fonctionnelle des yeux reste active sans elle. */
  live: boolean; intensity: number; pose: FacePose | null;
  /** Pinceau tout près : aucun nouveau mouvement sous la pointe. */
  holdEyes: boolean; holdMouth: boolean;
  /** Sourire maintenu par l'utilisateur ; absent, aucun sourire en dehors de playSmile(). */
  smile?: boolean;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const approach = (value: number, target: number, delta: number, tau: number) => value + (target - value) * (1 - Math.exp(-delta / tau));
const seeded = (seed: number) => () => {
  seed = seed + 0x6d2b79f5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
type Track = readonly (readonly [number, number])[];
const sample = (track: Track, time: number) => {
  for (let i = 1; i < track.length; i++) {
    const [t0, v0] = track[i - 1]!, [t1, v1] = track[i]!;
    if (time < t1) return v0 + (v1 - v0) * smooth((time - t0) / (t1 - t0));
  }
  return track.at(-1)![1];
};
/** Lèvres pressées, frottées, puis petite moue et retour. */
export const LIP_TRACKS = {
  press: [[0, 0], [.28, 1], [.62, .85], [.92, 1], [1.14, .15], [1.34, 0]],
  rub: [[.26, 0], [.48, .55], [.72, -.55], [.94, 0]],
  pout: [[1.04, 0], [1.36, .85], [1.76, .85], [2.3, 0]],
} as const satisfies Record<string, Track>;

/** 0 yeux ouverts, 1 paupières closes ; le pli devient visible surtout en fin de fermeture. */
export const lidClosure = (weights: Float32Array) => {
  const { openStage } = FACE_MOTION.blink, side = (open: number, closed: number) => weights[open]! * openStage + weights[closed]! * (1 - openStage);
  return smooth(Math.max(side(slot.blinkLeftOpen, slot.blinkLeftClosed), side(slot.blinkRightOpen, slot.blinkRightClosed)));
};

/** Décide les poids à chaque frame ; aucune dépendance au rendu, à Three ou à l'horloge du navigateur. */
export class FaceMotionDirector {
  readonly weights = new Float32Array(FACE_MOTION_CHANNELS.length);
  private random: () => number;
  private eyeTime = 0; private mouthTime = 0;
  private micro = 0;
  private closure = 0; private lift = 0;
  private blinkAge: number | null = null; private nextBlink: number; private queuedBlink = false;
  private gaze = { x: 0, y: 0, targetX: 0, targetY: 0, next: 0 };
  private expression: { channel: 'browRaise' | 'softSmile'; age: number } | null = null; private nextExpression: number;
  private lipAge: number | null = null; private lipFade = 1;
  private smile = 0; private smileAge: number | null = null;
  constructor(seed = 1) {
    this.random = seeded(seed);
    this.nextBlink = this.gap(FACE_MOTION.blink.minimumGap, FACE_MOTION.blink.meanGap);
    this.gaze.next = this.gap(FACE_MOTION.saccade.minimumGap, FACE_MOTION.saccade.meanGap);
    this.nextExpression = this.gap(FACE_MOTION.expression.minimumGap, FACE_MOTION.expression.meanGap);
  }
  private gap(minimum: number, mean: number) { return minimum - mean * Math.log(1 - this.random() * .95); }
  get lipsPlaying() { return this.lipAge !== null; }
  playLips() { this.lipAge = 0; this.lipFade = 1; this.smileAge = null; }
  get smiling() { return this.smile > .002 || this.smileAge !== null; }
  /** Grand sourire joué une fois ; interrompt la moue. */
  playSmile() { this.smileAge = 0; this.lipAge = null; }
  /** Rendu neutre exact pour les exports et aperçus, sans perdre le fil de l'animation. */
  rest() { this.weights.fill(0); this.closure = 0; this.lift = 0; this.blinkAge = null; this.lipAge = null; this.smile = 0; this.smileAge = null; this.gaze.x = this.gaze.y = 0; this.micro = 0; return this.weights; }
  step(delta: number, input: FaceMotionInput) {
    const w = this.weights;
    if (!(delta > 0) || !Number.isFinite(delta)) return w;
    this.micro = approach(this.micro, input.live ? input.intensity : 0, delta, .7);
    if (!input.holdEyes) this.eyeTime += delta;
    if (!input.holdMouth) this.mouthTime += delta;
    this.stepEyes(delta, input);
    this.stepExpressions(delta, input);
    const { micro } = this, breath = this.eyeTime + this.mouthTime;
    // Trois sinus incommensurables : aucune boucle perceptible.
    const drift = (time: number, a: number, b: number) => .5 * Math.sin(time * a) + .5 * Math.sin(time * b + 1.3);
    w[slot.breath] = micro * FACE_MOTION.breath.weight * (.5 - .5 * Math.cos(breath * Math.PI / FACE_MOTION.breath.period));
    w[slot.softSquint] = micro * (.08 + .05 * drift(this.eyeTime, .31, .47));
    const expression = this.expression, shape = expression ? this.expressionShape(expression.age) : 0;
    w[slot.browRaise] = micro * (.05 * drift(this.eyeTime, .23, .37) + (expression?.channel === 'browRaise' ? shape : 0));
    w[slot.softSmile] = micro * (.09 + .05 * drift(this.mouthTime, .19, .29) + (expression?.channel === 'softSmile' ? shape : 0));
    w[slot.jawRelax] = micro * (.14 + .08 * drift(this.mouthTime, .17, .41));
    this.stepLips(delta, input);
    this.stepSmile(delta, input);
    return w;
  }
  private expressionShape(age: number) {
    const { rise, hold, fall, weight } = FACE_MOTION.expression;
    return weight * smooth(age / rise) * (1 - smooth((age - rise - hold) / fall));
  }
  private stepExpressions(delta: number, input: FaceMotionInput) {
    const { rise, hold, fall, minimumGap, meanGap } = FACE_MOTION.expression;
    // Une expression en cours se termine ; aucune nouvelle ne démarre près du pinceau.
    if (this.expression) {
      this.expression.age += delta;
      if (this.expression.age > rise + hold + fall) { this.expression = null; this.nextExpression = this.gap(minimumGap, meanGap); }
    } else if (input.live && !input.holdEyes && !input.holdMouth && (this.nextExpression -= delta) <= 0) {
      this.expression = { channel: this.random() < .5 ? 'browRaise' : 'softSmile', age: 0 };
    }
  }
  private stepEyes(delta: number, input: FaceMotionInput) {
    const w = this.weights, { blink, closure, saccade } = FACE_MOTION, closed = input.pose === 'closed';
    this.closure = clamp(this.closure + (closed ? delta / closure.close : -delta / closure.open));
    this.lift = approach(this.lift, input.pose === 'up' ? FACE_MOTION.lookUp : 0, delta, .16);
    const free = input.live && !input.holdEyes && !closed && this.closure === 0;
    if (this.blinkAge === null) {
      if (free && (this.nextBlink -= delta) <= 0) this.blinkAge = 0;
    } else {
      this.blinkAge += delta;
      if (this.blinkAge > blink.close + blink.hold + blink.open) {
        this.blinkAge = null;
        const again = !this.queuedBlink && this.random() < blink.double;
        this.queuedBlink = again;
        this.nextBlink = again ? .09 : this.gap(blink.minimumGap, blink.meanGap);
      }
    }
    const age = this.blinkAge, lid = age === null ? 0 : smooth(age / blink.close) * (1 - smooth((age - blink.close - blink.hold) / blink.open));
    const shut = Math.max(lid, smooth(this.closure));
    w[slot.blinkLeftOpen] = w[slot.blinkRightOpen] = clamp(shut / blink.openStage);
    w[slot.blinkLeftClosed] = w[slot.blinkRightClosed] = clamp((shut - blink.openStage) / (1 - blink.openStage));
    if (free && (this.gaze.next -= delta) <= 0) {
      this.gaze.targetX = (this.random() * 2 - 1) * saccade.reach * input.intensity;
      this.gaze.targetY = (this.random() * 2 - 1) * saccade.lift * input.intensity;
      this.gaze.next = this.gap(saccade.minimumGap, saccade.meanGap);
    }
    if (!input.live || closed) this.gaze.targetX = this.gaze.targetY = 0;
    if (!input.holdEyes) { this.gaze.x = approach(this.gaze.x, this.gaze.targetX, delta, saccade.tau); this.gaze.y = approach(this.gaze.y, this.gaze.targetY, delta, saccade.tau); }
    w[slot.lookLeft] = Math.max(0, this.gaze.x); w[slot.lookRight] = Math.max(0, -this.gaze.x);
    w[slot.lookUp] = Math.max(0, this.gaze.y) + this.lift; w[slot.lookDown] = Math.max(0, -this.gaze.y);
  }
  private stepSmile(delta: number, input: FaceMotionInput) {
    const w = this.weights;
    // Sous le pinceau, la bouche ne bouge plus : ni montée, ni descente, ni avance du sourire joué.
    if (!input.holdMouth) {
      if (this.smileAge !== null && (this.smileAge += delta) >= FACE_SMILE.hold) this.smileAge = null;
      const target = input.smile || this.smileAge !== null ? 1 : 0;
      this.smile = approach(this.smile, target, delta, FACE_SMILE.tau);
      if (!target && this.smile < .002) this.smile = 0;
    }
    const smile = this.smile;
    w[slot.broadSmile] = smile;
    if (!smile) return;
    w[slot.softSmile] = w[slot.softSmile]! * (1 - smile);
    w[slot.softSquint] = w[slot.softSquint]! + FACE_SMILE.squint * smile;
    for (const channel of [slot.lipsPress, slot.lipsPout, slot.lipsRub]) w[channel] = w[channel]! * (1 - smile);
  }
  private stepLips(delta: number, input: FaceMotionInput) {
    const w = this.weights;
    if (this.lipAge === null) { w[slot.lipsPress] = w[slot.lipsPout] = w[slot.lipsRub] = 0; return; }
    this.lipAge += delta;
    // Un geste sur la bouche interrompt la moue vite, mais sans saut.
    if (input.holdMouth) this.lipFade = approach(this.lipFade, 0, delta, .06);
    const fade = this.lipFade;
    w[slot.lipsPress] = sample(LIP_TRACKS.press, this.lipAge) * fade;
    w[slot.lipsPout] = sample(LIP_TRACKS.pout, this.lipAge) * fade;
    w[slot.lipsRub] = sample(LIP_TRACKS.rub, this.lipAge) * fade;
    if (this.lipAge >= FACE_MOTION.lips.duration || fade < .002) { this.lipAge = null; w[slot.lipsPress] = w[slot.lipsPout] = w[slot.lipsRub] = 0; }
  }
}
