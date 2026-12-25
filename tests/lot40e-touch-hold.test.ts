import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PendingPointerStroke } from '../apps/web-studio/src/pending-pointer-stroke';
import { Studio } from '../apps/web-studio/src/studio';

/** Lot 40e (`touch-hold-v1`) : appui long sans dépôt, tapes brèves conservées, double tap sans dépôt. */
const GESTURES = { tapMs: 280, doubleTapMs: 320, slop: 10, doubleTapSlop: 32 };
const pointer = (x: number, y: number, pointerId = 1, type = 'pointermove') =>
  ({ clientX: x, clientY: y, pointerId, pointerType: 'touch', type }) as unknown as PointerEvent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

it('sans tolérance, l’arbitrage historique de 80 ms reste inchangé', () => {
  const pending = new PendingPointerStroke();
  const flush = vi.fn();
  pending.begin(pointer(0, 0), 0, flush);
  expect(pending.waitingForTouch).toBe(true);
  vi.advanceTimersByTime(80);
  expect(flush).toHaveBeenCalledTimes(1);
  expect(pending.waitingForTouch).toBe(false);
  expect(pending.still).toBe(false);
});

it('un appui immobile reste retenu, et repart au premier déplacement au-delà de la tolérance', () => {
  const pending = new PendingPointerStroke();
  const flush = vi.fn(() => pending.take());
  pending.begin(pointer(100, 100), 0, flush, 10);
  vi.advanceTimersByTime(600);
  expect(flush).not.toHaveBeenCalled();
  expect(pending.still).toBe(true);
  expect(pending.waitingForTouch).toBe(true);
  pending.append(pointer(106, 104));
  expect(flush).not.toHaveBeenCalled();
  pending.append(pointer(112, 100));
  expect(flush).toHaveBeenCalledTimes(1);
  expect(pending.buffering).toBe(false);
});

it('un déplacement avant 80 ms laisse l’arbitrage historique décider', () => {
  const pending = new PendingPointerStroke();
  const flush = vi.fn();
  pending.begin(pointer(0, 0), 0, flush, 10);
  pending.append(pointer(30, 0));
  expect(flush).not.toHaveBeenCalled();
  expect(pending.still).toBe(false);
  vi.advanceTimersByTime(80);
  expect(flush).toHaveBeenCalledTimes(1);
});

/** Studio réduit : seuls la retenue tactile et ses dépôts sont réels ; le dépôt est journalisé. */
function harness() {
  const log: string[] = [];
  const strokes: string[] = [];
  const studio = Object.assign(Object.create(Studio.prototype), {
    pendingStroke: new PendingPointerStroke(),
    touchGestures: GESTURES,
    parkedTap: null,
    tapCandidate: false,
    poseGate: null,
    layerJob: null,
    disposed: false,
    ioLocks: 0,
    snapshot: { preparingShaders: false },
    startupPending: false,
    press: 0,
    strokeStart: 0,
    pressStrokeBase: 0,
    pointerId: null as number | null,
    active: null as string | null,
    look: { strokes },
    renderRequested: false,
    emit() {},
    hit: () => null,
    finishStroke(this: { active: string | null }) {
      if (this.active) strokes.push(this.active);
      this.active = null;
    },
    paintPointer(
      this: { press: number; strokeStart: number; active: string | null; pointerId: number | null },
      e: PointerEvent,
      _hit: unknown,
      at: number,
    ) {
      this.active ??= `appui${this.press}`;
      log.push(`${this.active}:${e.clientX}@${Math.round(at - this.strokeStart)}`);
    },
  }) as unknown as {
    pendingStroke: PendingPointerStroke;
    pointerId: number | null;
    press: number;
    strokeStart: number;
    tapCandidate: boolean;
    parkedTap: { timer: ReturnType<typeof setTimeout> } | null;
    parkTap(e: PointerEvent): boolean;
    releaseParkedTap(): void;
    cancelPress(): boolean;
  };
  /** Appui tel que `pointerDown` le prépare (retenue tactile active). */
  const down = (x: number, id = 1) => {
    studio.press++;
    studio.pointerId = id;
    studio.strokeStart = performance.now();
    studio.pendingStroke.begin(pointer(x, 100, id, 'pointerdown'), studio.strokeStart, () => undefined, 10);
  };
  /** Fin d'appui telle que `pointerEnd` la traite : tape garée, sinon dépôt des échantillons retenus. */
  const up = (x: number, id = 1) => {
    const e = pointer(x, 100, id, 'pointerup');
    if (!studio.parkTap(e)) {
      for (const sample of studio.pendingStroke.take() ?? [])
        (studio as unknown as { paintPointer: (e: PointerEvent, h: null, at: number) => void }).paintPointer(
          sample.event,
          null,
          sample.at,
        );
    }
    (studio as unknown as { finishStroke: () => void }).finishStroke();
    studio.pointerId = null;
  };
  /** `pointerDown` : seconde tape à moins de 32 px, dans la fenêtre (le délai de la première est suspendu). */
  const candidate = () => {
    studio.tapCandidate = true;
    if (studio.parkedTap) clearTimeout(studio.parkedTap.timer);
  };
  return { studio, log, strokes, down, up, candidate };
}

it('une tape brève dépose après la fenêtre du double tap, à son heure d’arrivée', () => {
  const { log, strokes, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(60);
  up(50);
  expect(strokes).toEqual([]);
  vi.advanceTimersByTime(319);
  expect(strokes).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(strokes).toEqual(['appui1']);
  expect(log).toEqual(['appui1:50@0']);
});

it('deux tapes rapprochées forment un double tap : aucune ne dépose', () => {
  const { strokes, down, up, candidate } = harness();
  down(50);
  vi.advanceTimersByTime(40);
  up(50);
  vi.advanceTimersByTime(90);
  candidate();
  down(54);
  vi.advanceTimersByTime(40);
  up(54);
  vi.advanceTimersByTime(2000);
  expect(strokes).toEqual([]);
});

it('une seconde tape trop tardive dépose les deux tapes, dans l’ordre', () => {
  const { strokes, down, up, candidate } = harness();
  down(50);
  vi.advanceTimersByTime(40);
  up(50);
  vi.advanceTimersByTime(200);
  candidate();
  down(54);
  vi.advanceTimersByTime(200); // relâchée 400 ms après la première : hors fenêtre
  up(54);
  expect(strokes).toEqual(['appui1']);
  vi.advanceTimersByTime(320);
  expect(strokes).toEqual(['appui1', 'appui2']);
});

it('appui long abandonné (pipette) : rien de déposé, la tape garée juste avant reste un vrai dépôt', () => {
  const { studio, strokes, log, down, up, candidate } = harness();
  down(50);
  vi.advanceTimersByTime(40);
  up(50);
  vi.advanceTimersByTime(100);
  candidate();
  down(52);
  vi.advanceTimersByTime(520);
  // `cancelPress` réduit à sa part tactile : échantillons retirés, tape garée rejouée.
  studio.pendingStroke.take();
  studio.pointerId = null;
  studio.tapCandidate = false;
  studio.releaseParkedTap();
  expect(strokes).toEqual(['appui1']);
  expect(log).toEqual(['appui1:50@0']);
});

it('un appui immobile plus long qu’une tape (sans pipette) dépose à son relâchement', () => {
  const { strokes, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(400);
  up(50);
  expect(strokes).toEqual(['appui1']);
});

it('sur une page qui rame, la durée d’une tape se lit sur les événements, pas sur leur traitement', () => {
  const { studio, strokes, candidate } = harness();
  const late = (x: number, type: string, timeStamp: number) =>
    Object.assign(pointer(x, 100, 1, type), { timeStamp }) as PointerEvent;
  // Doigt posé 60 ms, mais la page met 500 ms à traiter chaque événement.
  const tap = (at: number) => {
    studio.press++;
    studio.pointerId = 1;
    studio.strokeStart = performance.now();
    studio.pendingStroke.begin(late(100, 'pointerdown', at), studio.strokeStart, () => undefined, 10);
    vi.advanceTimersByTime(500);
    expect(studio.parkTap(late(100, 'pointerup', at + 60))).toBe(true);
    studio.pointerId = null;
  };
  tap(1000);
  candidate();
  tap(1150);
  vi.advanceTimersByTime(1000);
  expect(studio.parkedTap).toBeNull();
  expect(strokes).toEqual([]);
});
