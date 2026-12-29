import {
  approach,
  FACE_MOTION,
  forcedEyePose,
  lidClosure,
  type FaceMotionDirector,
  type FaceMotionSettings,
  type FacePose,
  type GazeTarget,
  type HeadAngles,
} from './face-motion';
import { HEAD_FOLLOW, WORK_POSE, type HeadPoise } from './head-poise';

interface PaintingFrame {
  now: number;
  delta: number;
  settings: FaceMotionSettings;
  live: boolean;
  painting: boolean;
  wanted: FacePose | null;
  stroking: boolean;
  hovering: boolean;
  zone: 'eyes' | 'mouth' | null;
  eyeApproach: boolean;
  orbiting: boolean;
  keepsPose: boolean;
  /** Discussion au salon muette (`face-talk-v1`) autorisée sur cette trame. */
  salonTalk?: boolean;
  /** Direction de la caméra vue de la tête (`eye-contact-v1`). */
  camera?: GazeTarget | null;
  /** Tête qui relaierait les yeux vers la caméra (`head-follow-v1`). */
  towards?: HeadAngles | null;
  /** Main libre : une scène ou une pose tenue peut se montrer. */
  stage?: boolean;
}

/** Les échéances suivent l’horloge du visage, suspendue pendant le dépôt et les allocations. */
export class PaintingFaceMotion {
  strokeReleased = -Infinity;
  glancePending = false;
  private headFollowsAt = -Infinity;
  faceActivity = -Infinity;
  lipFinishAt: number | null = null;

  private aim = { yaw: 0, pitch: 0 };
  /** Tête tournée vers la caméra, ou pas encore revenue : un trait attend son retour. */
  turned = false;
  /** Tête voulue par head-follow-v1. Pinceau en main, elle vise aussitôt le centre ; le ressort adoucit le retour. */
  private stepAim(head: HeadPoise, frame: PaintingFrame) {
    const { aim } = this,
      wanted = frame.live && frame.stage && !frame.stroking && frame.settings.eyeContact ? frame.towards : null;
    for (const axis of ['yaw', 'pitch'] as const) {
      const target = wanted?.[axis] ?? 0,
        next = frame.stage ? approach(aim[axis], target, frame.delta, HEAD_FOLLOW.tau) : target;
      aim[axis] = Math.abs(next - target) < 1e-5 ? target : next;
    }
    if (aim.yaw || aim.pitch) this.turned = true;
    else if (Math.abs(head.rotation.y) < 0.018 && Math.abs(head.rotation.x) < 0.03) this.turned = false;
  }

  resetContact() {
    this.glancePending = false;
    this.strokeReleased = this.headFollowsAt = -Infinity;
  }

  step(director: FaceMotionDirector, head: HeadPoise, frame: PaintingFrame) {
    const { now, delta, settings, live, painting, wanted } = frame;
    if (now - this.strokeReleased < WORK_POSE.release) return;
    const onFace = frame.stroking || frame.hovering,
      zone = onFace && painting ? frame.zone : null;
    // Hors de la toile, le regard revient vite : on voit le résultat sans chercher un bouton.
    const approaching = painting && !frame.orbiting && (onFace || frame.eyeApproach);
    if (approaching) this.faceActivity = now;
    const recent = onFace || now - Math.max(this.faceActivity, this.strokeReleased) < FACE_MOTION.pose.away;
    const stepPose = wanted && (recent || frame.keepsPose) ? wanted : null;
    // Yeux forcés : la même pose sur toutes les étapes, pinceau ou non, jusqu'au retour en automatique.
    const pose = forcedEyePose(settings.eyes ?? 'auto', stepPose);
    if (
      this.glancePending &&
      painting &&
      !frame.orbiting &&
      !approaching &&
      !recent &&
      pose !== 'closed' &&
      lidClosure(director.weights) < 0.01
    ) {
      this.glancePending = false;
      if (live) {
        director.glanceAfterStroke(settings.intensity);
        this.headFollowsAt = now + WORK_POSE.headDelay;
      }
    }
    const weights = director.step(delta, {
      live,
      intensity: settings.intensity,
      pose,
      keepOpen: settings.eyes === 'open',
      holdEyes: zone === 'eyes' || (painting && (frame.eyeApproach || (!!pose && frame.keepsPose))),
      holdMouth: zone === 'mouth',
      salonTalk: !!frame.salonTalk && !frame.stroking && zone !== 'mouth',
      camera: frame.camera ?? null,
      eyeContact: !!settings.eyeContact,
      stage: !!frame.stage && !frame.stroking,
    });
    if (
      this.lipFinishAt !== null &&
      !frame.stroking &&
      now - this.lipFinishAt > FACE_MOTION.lips.delay &&
      zone !== 'mouth'
    ) {
      this.lipFinishAt = null;
      if (settings.lipFinish && live) director.playLips();
    }
    this.stepAim(head, frame);
    if (!live) head.rest();
    else if (painting && (pose || frame.keepsPose)) head.recentre(delta);
    else if (!this.turned && (approaching || frame.orbiting)) head.hold();
    else if (this.turned || now >= this.headFollowsAt)
      head.followGaze(
        director.horizontalGaze,
        delta,
        director.glancing ? WORK_POSE.glanceYaw : WORK_POSE.idleYaw,
        director.salonNod,
        this.aim,
      );
    return weights;
  }
}
