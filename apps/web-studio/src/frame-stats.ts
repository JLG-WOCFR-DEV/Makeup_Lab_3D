/** Frame durations from requestAnimationFrame: median FPS and p95, reported at most every 750 ms. */
export class FrameStats {
  /** The last 240 visible frame durations, in milliseconds. */
  readonly times: number[] = [];
  private previous = 0;
  private lastReport = 0;
  /** Time since the previous frame, 0 on the first one. */
  elapsed(time: number) {
    return this.previous ? time - this.previous : 0;
  }
  suspend() {
    this.previous = 0;
  }
  /** Records a frame; returns a report when one is due. Hidden-page frames are not measured. */
  record(
    time: number,
    hidden: boolean,
  ): { fps: number; p95FrameMs: number; p99FrameMs: number; maxFrameMs: number } | null {
    if (this.previous && !hidden) {
      const dt = time - this.previous;
      if (dt > 0) {
        this.times.push(dt);
        if (this.times.length > 240) this.times.shift();
      }
    }
    this.previous = hidden ? 0 : time;
    if (time - this.lastReport <= 750 || this.times.length <= 10) return null;
    const sorted = [...this.times].sort((a, b) => a - b);
    this.lastReport = time;
    return {
      fps: 1000 / sorted[Math.floor(sorted.length * 0.5)]!,
      p95FrameMs: sorted[Math.floor(sorted.length * 0.95)]!,
      p99FrameMs: sorted[Math.floor(sorted.length * 0.99)]!,
      maxFrameMs: sorted[sorted.length - 1]!,
    };
  }
}
