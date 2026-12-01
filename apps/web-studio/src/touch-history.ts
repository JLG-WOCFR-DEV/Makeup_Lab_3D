/** Reconnaissance des taps sur le canevas. Les positions sont en pixels CSS. */
type Contact = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'timeStamp'>;
export const TOUCH_PAINT_DELAY_MS = 80;
export type TouchHistoryAction = 'undo' | 'redo';

export class TouchHistory {
  private points = new Map<number, { x: number; y: number }>();
  private started = 0;
  private peak = 0;
  private valid = false;
  get size() {
    return this.points.size;
  }

  down(event: Contact, interactive: boolean) {
    if (!this.size) {
      this.started = event.timeStamp;
      this.peak = 0;
      this.valid = interactive;
    } else if (this.size < this.peak || event.timeStamp - this.started >= TOUCH_PAINT_DELAY_MS) {
      this.valid = false;
    }
    this.points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.peak = Math.max(this.peak, this.size);
    if (this.peak > 3) this.valid = false;
  }

  move(event: Contact) {
    const start = this.points.get(event.pointerId);
    if (this.valid && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) this.valid = false;
  }

  invalidate() {
    this.valid = false;
  }

  end(event: Contact, released: boolean): TouchHistoryAction | null {
    if (!this.points.has(event.pointerId)) return null;
    this.move(event);
    this.points.delete(event.pointerId);
    if (!released || event.timeStamp - this.started > 250) this.valid = false;
    if (this.size || !this.valid) return null;
    return this.peak === 2 ? 'undo' : this.peak === 3 ? 'redo' : null;
  }
}
