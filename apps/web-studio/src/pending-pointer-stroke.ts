import { TOUCH_PAINT_DELAY_MS } from './touch-history';

/**
 * Conserve l'heure du geste pendant l'attente d'un second doigt ou d'une pose de travail.
 *
 * Lot 40e (`touch-hold-v1`) : avec `holdSlop`, un appui tactile resté immobile au-delà de l'arbitrage de 80 ms reste
 * retenu jusqu'à ce qu'il se déplace de plus de `holdSlop` pixels CSS (le dépôt reprend alors avec les heures
 * d'arrivée d'origine) ou qu'il se termine. L'appui long (pipette) peut ainsi l'abandonner sans rien avoir déposé.
 */
/**
 * Heure du geste lui-même, pas celle de son traitement : sur une page qui rame, une tape brève semblait longue et un
 * double tap laissait deux points.
 */
export const eventAt = (event: PointerEvent) => event.timeStamp || performance.now();

/** Au-delà, une image a pris du retard : deux intervalles à 60 images par seconde. */
const LATE_MOVE_MS = 34;
/** Écart entre deux points relus : un point par image, à peu près, comme si aucune n'avait tardé. */
const REPLAY_STEP_MS = 12;
/**
 * late-moves-v1 (OP-21) : quand la page se fige un instant, le navigateur fond les déplacements en un seul événement et
 * n'en montre que le dernier ; une courbe devenait une corde. Ils sont relus ici, avec leur heure. Sans retard, rien ne
 * change : un événement, un échantillon.
 */
export function movesOf(event: PointerEvent, now = performance.now()): { event: PointerEvent; at: number }[] {
  const all = event.getCoalescedEvents?.() ?? [],
    last = { event, at: now };
  if (all.length < 2 || event.timeStamp - all[0]!.timeStamp <= LATE_MOVE_MS) return [last];
  const moves: (typeof last)[] = [];
  let previous = -Infinity;
  for (const move of all) {
    if (move.timeStamp - previous < REPLAY_STEP_MS || event.timeStamp - move.timeStamp < REPLAY_STEP_MS) continue;
    previous = move.timeStamp;
    moves.push({ event: move, at: now - (event.timeStamp - move.timeStamp) });
  }
  return [...moves, last];
}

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
  /** Heure où le doigt s'est posé, lue sur l'événement (`eventAt`). */
  get beganAt() {
    const first = this.samples?.[0];
    return first ? first.event.timeStamp || first.at : 0;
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

  append(event: PointerEvent, at = performance.now()) {
    if (!this.samples) return false;
    this.samples.push({ event, at });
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

export interface DeferredStartupPressState {
  pointerId: number;
  startedAt: number;
  contextKey: string;
  samples: { event: PointerEvent; at: number }[];
  ended: boolean;
}

/** Un trait lent dépasse vite quatre secondes : tronqué, il perdait sa fin sans le dire. */
const MAX_DEFERRED_STARTUP_SAMPLES = 2048;
/** Appuis retenus pendant une même attente ; au-delà, `begin()` refuse. */
const MAX_DEFERRED_STARTUP_PRESSES = 8;

/**
 * B04 : retient les appuis primaires reçus pendant que le studio ne peut pas peindre (démarrage, préparation des
 * shaders, ouverture de l'étude, brouillon) pour les rejouer dans l'ordre, un geste exact chacun, ou les annuler
 * explicitement. Seul le dernier peut être encore en cours.
 */
export class DeferredStartupPress {
  private presses: DeferredStartupPressState[] = [];

  private get live() {
    const last = this.presses.at(-1);
    return last && !last.ended ? last : null;
  }
  get active() {
    return this.presses.length > 0;
  }
  /** Pointeur encore appuyé, s'il y en a un. */
  get pointerId() {
    return this.live?.pointerId ?? null;
  }

  /** Rend faux si trop d'appuis attendent déjà : l'appelant le signale. */
  begin(event: PointerEvent, at: number, contextKey: string) {
    if (this.presses.length >= MAX_DEFERRED_STARTUP_PRESSES) return false;
    if (this.live) this.live.ended = true;
    this.presses.push({
      pointerId: event.pointerId,
      startedAt: at,
      contextKey,
      samples: [{ event, at }],
      ended: false,
    });
    return true;
  }

  append(event: PointerEvent, at: number) {
    const live = this.live;
    if (!live || event.pointerId !== live.pointerId) return false;
    if (live.samples.length < MAX_DEFERRED_STARTUP_SAMPLES) live.samples.push({ event, at });
    return true;
  }

  end(event: PointerEvent): 'ended' | 'cancelled' | 'ignored' {
    const live = this.live;
    if (!live || event.pointerId !== live.pointerId) return 'ignored';
    if (event.type === 'pointercancel') {
      this.presses.pop();
      return 'cancelled';
    }
    live.ended = true;
    return 'ended';
  }

  matchesContext(contextKey: string) {
    return this.active && this.presses.every(press => press.contextKey === contextKey);
  }

  /** L'appui le plus ancien attend depuis trop longtemps pour surgir sur le visage. */
  isExpired(now: number, maxAgeMs = 10_000) {
    return this.active && now - this.presses[0]!.startedAt > maxAgeMs;
  }

  /** Le plus ancien appui retenu ; les suivants restent en attente. */
  take() {
    return this.presses.shift() ?? null;
  }

  cancel() {
    if (!this.active) return false;
    this.presses = [];
    return true;
  }
}
