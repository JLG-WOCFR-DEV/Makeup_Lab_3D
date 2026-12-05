import { TOUCH_PAINT_DELAY_MS } from './touch-history';

/**
 * Conserve l'heure du geste pendant l'attente d'un second doigt ou d'une pose de travail.
 *
 * Lot 40e (`touch-hold-v1`) : avec `holdSlop`, un appui tactile resté immobile au-delà de l'arbitrage de 80 ms reste
 * retenu jusqu'à ce qu'il se déplace de plus de `holdSlop` pixels CSS (le dépôt reprend alors avec les heures
 * d'arrivée d'origine) ou qu'il se termine. L'appui long (pipette) peut ainsi l'abandonner sans rien avoir déposé.
 */
export class PendingPointerStroke {
  private samples: { event: PointerEvent; at: number }[] | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private origin: { x: number; y: number; slop: number } | null = null;
  private moved = false;
  private held: (() => void) | null = null;

  get buffering() {
    return this.samples !== null;
  }
  get waitingForTouch() {
    return this.timer !== null || this.held !== null;
  }
  /** Appui retenu qui ne s'est pas encore déplacé au-delà de sa tolérance (tape ou appui long possibles). */
  get still() {
    return this.samples !== null && this.origin !== null && !this.moved;
  }

  begin(event: PointerEvent, at: number, afterTouchDelay?: () => void, holdSlop?: number) {
    this.take();
    this.samples = [{ event, at }];
    this.origin = holdSlop === undefined ? null : { x: event.clientX, y: event.clientY, slop: holdSlop };
    if (afterTouchDelay)
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.origin && !this.moved) this.held = afterTouchDelay;
        else afterTouchDelay();
      }, TOUCH_PAINT_DELAY_MS);
  }

  append(event: PointerEvent) {
    if (!this.samples) return false;
    this.samples.push({ event, at: performance.now() });
    const origin = this.origin;
    if (origin && !this.moved && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > origin.slop) {
      this.moved = true;
      const release = this.held;
      this.held = null;
      release?.();
    }
    return true;
  }

  take() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.held = null;
    this.origin = null;
    this.moved = false;
    const samples = this.samples;
    this.samples = null;
    return samples;
  }
}
