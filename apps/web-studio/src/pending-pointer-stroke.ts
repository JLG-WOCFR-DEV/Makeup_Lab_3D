import { TOUCH_PAINT_DELAY_MS } from './touch-history';

/** Conserve l'heure du geste pendant l'attente d'un second doigt ou d'une pose de travail. */
export class PendingPointerStroke {
  private samples: { event: PointerEvent; at: number }[] | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  get buffering() {
    return this.samples !== null;
  }
  get waitingForTouch() {
    return this.timer !== null;
  }

  begin(event: PointerEvent, at: number, afterTouchDelay?: () => void) {
    this.take();
    this.samples = [{ event, at }];
    if (afterTouchDelay)
      this.timer = setTimeout(() => {
        this.timer = null;
        afterTouchDelay();
      }, TOUCH_PAINT_DELAY_MS);
  }

  append(event: PointerEvent) {
    if (!this.samples) return false;
    this.samples.push({ event, at: performance.now() });
    return true;
  }

  take() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const samples = this.samples;
    this.samples = null;
    return samples;
  }
}
