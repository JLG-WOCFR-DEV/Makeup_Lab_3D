import { Group, MathUtils, Vector3 } from 'three/webgpu';

/**
 * work-pose-v1 : pose de travail et petits mouvements de tête, hors look et hors projet. Indépendant de face-motion-v1,
 * dont les constantes et les canaux cuits restent inchangés.
 */
export const WORK_POSE = {
  model: 'work-pose-v1',
  /** Tenue après le retrait de la pointe, sur l'horloge du visage. */
  release: 0.35,
  /** Un appui pendant une transition attend la pose : accélération, puis pose forcée au-delà de ce délai (ms). */
  haste: 4,
  gate: 250,
  /** Amplitude horizontale (degrés) : vie courante, puis regard vers le résultat après un trait. */
  idleYaw: 0.65,
  glanceYaw: 4,
  headDelay: 0.12,
  /** Ressort critique de la tête (rad/s) et vitesse de retour à la pose de travail (degrés/s). */
  stiffness: 11,
  recentre: 10,
} as const;

/**
 * head-follow-v1 : la tête relaie les yeux qui suivent la caméra (`eye-contact-v1`) quand ils approchent de leur butée.
 * En degrés, dans le repère du corps. Outil Rotation seulement : elle rend la pose au pinceau. De profil, elle revient
 * au centre avec le regard.
 */
export const HEAD_FOLLOW = {
  model: 'head-follow-v1',
  /** Les yeux font seuls le début du chemin, puis la tête prend cette part du reste. */
  yaw: { from: 12, share: 0.8, max: 10 },
  pitch: { from: 8, share: 0.5, max: 3 },
  hold: 45,
  release: 80,
  /** Les yeux partent d'abord, la tête ensuite (s). */
  tau: 0.22,
} as const;
/** Tête voulue, en radians : gauche du personnage et bas positifs. Caméra en degrés, gauche et haut positifs. */
export function headToward(yaw: number, pitch: number) {
  const { hold, release } = HEAD_FOLLOW,
    kept = 1 - MathUtils.smoothstep(Math.hypot(yaw, pitch), hold, release),
    part = (angle: number, { from, share, max }: { from: number; share: number; max: number }) =>
      MathUtils.degToRad(Math.sign(angle) * Math.min(max, share * Math.max(0, Math.abs(angle) - from)) * kept);
  if (!Number.isFinite(kept) || kept === 0) return { yaw: 0, pitch: 0 };
  return { yaw: part(yaw, HEAD_FOLLOW.yaw), pitch: -part(pitch, HEAD_FOLLOW.pitch) };
}
const STRAIGHT = { yaw: 0, pitch: 0 } as const;

/** Pivot dans le studio normalisé, sous le visage. La matrice de repos de l'avatar reste intacte. */
export class HeadPoise extends Group {
  private readonly neck = new Vector3(0, -6, 2);
  private velocity = 0;

  /** La tête suit le regard avec une inertie : départ et arrêt progressifs, sans dépassement. */
  followGaze(
    horizontal: number,
    delta: number,
    degrees: number = WORK_POSE.idleYaw,
    pitchTarget = 0,
    aim: { readonly yaw: number; readonly pitch: number } = STRAIGHT,
  ) {
    const target = MathUtils.clamp(horizontal / 0.3, -1, 1) * MathUtils.degToRad(degrees) + aim.yaw,
      w = WORK_POSE.stiffness;
    let yaw = this.rotation.y;
    for (let left = Math.min(delta, 0.1); left > 1e-9; left -= 1 / 240) {
      const dt = Math.min(left, 1 / 240);
      this.velocity += dt * (w * w * (target - yaw) - 2 * w * this.velocity);
      yaw += dt * this.velocity;
    }
    if (Math.abs(target - yaw) < 1e-6 && Math.abs(this.velocity) < 1e-5) {
      yaw = target;
      this.velocity = 0;
    }
    const clampedPitch = MathUtils.clamp(pitchTarget, -0.08, 0.08) + aim.pitch;
    let pitch = this.rotation.x + (clampedPitch - this.rotation.x) * (1 - Math.exp(-Math.min(delta, 0.1) / 0.14));
    if (Math.abs(clampedPitch - pitch) < 1e-6) pitch = clampedPitch;
    this.turn(yaw, pitch);
  }
  /** Retour à la pose de travail, en même temps que la paupière se ferme : chaque touche repart du même endroit. */
  recentre(delta: number, haste = 1) {
    this.velocity = 0;
    const step = MathUtils.degToRad(WORK_POSE.recentre) * haste * delta,
      yaw = this.rotation.y,
      pitch = this.rotation.x;
    this.turn(
      Math.abs(yaw) <= step ? 0 : yaw - Math.sign(yaw) * step,
      Math.abs(pitch) <= step ? 0 : pitch - Math.sign(pitch) * step,
    );
  }
  /** Direction donnée dans le repère de la tête, rendue dans celui du corps. Degrés, gauche et haut positifs. */
  fromHead(yaw: number, pitch: number) {
    const y = MathUtils.degToRad(yaw),
      p = MathUtils.degToRad(pitch),
      at = new Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).applyQuaternion(
        this.quaternion,
      );
    return {
      yaw: MathUtils.radToDeg(Math.atan2(at.x, at.z)),
      pitch: MathUtils.radToDeg(Math.atan2(at.y, Math.hypot(at.x, at.z))),
    };
  }
  get centred() {
    return this.rotation.y === 0 && this.rotation.x === 0;
  }
  hold() {
    this.velocity = 0;
  }
  /** Pose directe (Catwalk / Reel 9:16), hors ressort de regard. */
  pose(yaw: number, pitch = 0) {
    this.velocity = 0;
    this.turn(yaw, pitch);
  }
  rest() {
    this.velocity = 0;
    this.turn(0, 0);
  }
  private turn(yaw: number, pitch = 0) {
    if (yaw === this.rotation.y && pitch === this.rotation.x) return;
    this.rotation.set(pitch, yaw, -yaw * 0.55);
    this.position.copy(this.neck).applyQuaternion(this.quaternion).negate().add(this.neck);
    this.updateMatrixWorld(true);
  }
}
