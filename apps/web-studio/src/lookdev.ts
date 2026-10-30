/**
 * lookdev-v1 : validation of the skin under hard, moving light, after the lookdev method of
 * The Silvina Project (single softbox, moving light, three-point, backlight, turntable).
 * Display only: no look, field, gesture or project data, and nothing remembered between sessions.
 * The light orbit turns the whole lighting (environment and shadowed key) around the vertical axis;
 * the turntable sweeps the camera in front of the face, lights fixed, like an object on a turntable.
 */
export const LOOKDEV = {
  model: 'lookdev-v1',
  /** One full turn of the light around the head. */
  lightPeriodS: 16,
  /** One back-and-forth sweep of the camera. */
  turntablePeriodS: 20,
  /** Sweep amplitude, inside the studio's azimuth limit (±0.49π). */
  turntableAmplitude: .42 * Math.PI,
  /** Longest step taken after a slow or skipped frame. */
  maxStepS: .1,
} as const;

export interface LookdevState { orbit: boolean; turntable: boolean }

/**
 * Phases of the light orbit and of the turntable. The studio feeds it frame times; it never
 * runs while the page is hidden, and the turntable waits while the user paints or rotates.
 */
export class LookdevMotion {
  /** Extra rotation of the lighting, radians; back to 0 when the orbit stops. */
  lightPhase = 0;
  private turntablePhase = 0;
  private last: number | null = null;

  step(time: number, state: LookdevState, held: boolean, hidden: boolean) {
    const dt = this.last === null || hidden ? 0 : Math.min(LOOKDEV.maxStepS, Math.max(0, (time - this.last) / 1000));
    this.last = hidden ? null : time;
    if (state.orbit) this.lightPhase = (this.lightPhase + dt * 2 * Math.PI / LOOKDEV.lightPeriodS) % (2 * Math.PI);
    else this.lightPhase = 0;
    if (!state.turntable || held) return null;
    this.turntablePhase = (this.turntablePhase + dt * 2 * Math.PI / LOOKDEV.turntablePeriodS) % (2 * Math.PI);
    return LOOKDEV.turntableAmplitude * Math.sin(this.turntablePhase);
  }

  /** Resumes the sweep from the camera's current azimuth, without a jump. */
  resumeFrom(azimuth: number) {
    const ratio = Math.min(1, Math.max(-1, azimuth / LOOKDEV.turntableAmplitude));
    const phase = Math.asin(ratio);
    // Keep the current direction of travel: the descending half of the sine starts at π − phase.
    this.turntablePhase = Math.cos(this.turntablePhase) >= 0 ? phase : Math.PI - phase;
  }
}

/** Lighting rotation for the frame, radians: the set orientation plus the orbit. */
export function lightRotation(orientationDeg: number | undefined, phase: number) {
  return (orientationDeg ?? 0) * Math.PI / 180 + phase;
}
