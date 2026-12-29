import type { FaceMotionDirector, FaceMotionInput } from './face-motion';
import { WORK_POSE, type HeadPoise } from './head-poise';

/** Retient la projection du geste jusqu'à l'arrivée des paupières et de la tête dans la pose de travail. */
export class WorkPoseGate {
  private since: number | null = null;
  constructor(
    private eyes: boolean,
    private director: FaceMotionDirector,
    private head: HeadPoise,
    /** La tête suivait la caméra : elle revient au centre avant tout trait. */
    private turned = false,
  ) {}

  expired(time: number) {
    this.since ??= time;
    return time - this.since > WORK_POSE.gate;
  }

  private centre(input: FaceMotionInput, keepsPose: boolean) {
    return (this.eyes && !!input.pose) || keepsPose || this.turned;
  }

  ready(input: FaceMotionInput, keepsPose: boolean) {
    return (!this.eyes || this.director.settled(input.pose)) && (!this.centre(input, keepsPose) || this.head.centred);
  }

  advance(input: FaceMotionInput, keepsPose: boolean, delta: number) {
    const weights = this.eyes ? this.director.step(delta, input, WORK_POSE.haste) : null;
    if (this.centre(input, keepsPose)) this.head.recentre(delta, WORK_POSE.haste);
    return weights;
  }

  finish(input: FaceMotionInput, keepsPose: boolean) {
    const weights = this.eyes ? this.director.settle(1e-4, input) : null;
    if (this.centre(input, keepsPose)) this.head.rest();
    return weights;
  }
}
