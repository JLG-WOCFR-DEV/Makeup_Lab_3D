import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PendingPointerStroke } from '../apps/web-studio/src/pending-pointer-stroke';
import { pressIntake } from './fake-press-host';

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

/** Vraie réception tactile ; seul le dépôt est journalisé. */
function harness() {
  const { intake, host, log, strokes } = pressIntake();
  intake.setGestures(GESTURES);
  const event = (x: number, type: string, timeStamp = performance.now()) =>
    Object.assign(pointer(x, 100, 1, type), { timeStamp }) as PointerEvent;
  const down = (x: number, timeStamp?: number) => {
    const e = event(x, 'pointerdown', timeStamp);
    intake.approach(e);
    intake.touch.down(e, true);
    intake.begin(e);
  };
  const up = (x: number, timeStamp?: number) => {
    const e = event(x, 'pointerup', timeStamp);
    intake.end(e);
    intake.touch.end(e, true);
  };
  return { intake, host, log, down, up, presses: () => strokes.map(stroke => `appui${stroke.press}`) };
}

it('une tape brève dépose après la fenêtre du double tap, à son heure d’arrivée', () => {
  const { log, presses, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(60);
  up(50);
  expect(presses()).toEqual([]);
  vi.advanceTimersByTime(319);
  expect(presses()).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(presses()).toEqual(['appui1']);
  expect(log).toEqual(['g1a:50@0', 'fin g1a']);
});

it('deux tapes rapprochées forment un double tap : aucune ne dépose', () => {
  const { presses, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(40);
  up(50);
  vi.advanceTimersByTime(90);
  down(54);
  vi.advanceTimersByTime(40);
  up(54);
  vi.advanceTimersByTime(2000);
  expect(presses()).toEqual([]);
});

it('une seconde tape trop tardive dépose les deux tapes, dans l’ordre', () => {
  const { presses, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(40);
  up(50);
  vi.advanceTimersByTime(200);
  down(54);
  vi.advanceTimersByTime(200); // relâchée 400 ms après la première : hors fenêtre
  up(54);
  expect(presses()).toEqual(['appui1']);
  vi.advanceTimersByTime(320);
  expect(presses()).toEqual(['appui1', 'appui2']);
});

it('appui long abandonné (pipette) : rien de déposé, la tape garée juste avant reste un vrai dépôt', () => {
  const { intake, presses, log, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(40);
  up(50);
  vi.advanceTimersByTime(100);
  down(52);
  vi.advanceTimersByTime(520);
  // La pipette s'est déclenchée : l'appui n'avait rien enregistré.
  expect(intake.abandon()).toBe(false);
  expect(presses()).toEqual(['appui1']);
  expect(log).toEqual(['g1a:50@0', 'fin g1a']);
});

it('un appui immobile plus long qu’une tape (sans pipette) dépose à son relâchement', () => {
  const { presses, down, up } = harness();
  down(50);
  vi.advanceTimersByTime(400);
  up(50);
  expect(presses()).toEqual(['appui1']);
});

it('sur une page qui rame, la durée d’une tape se lit sur les événements, pas sur leur traitement', () => {
  const { intake, presses, down, up } = harness();
  // Doigt posé 60 ms, mais la page met 500 ms à traiter chaque événement.
  const tap = (at: number) => {
    down(100, at);
    vi.advanceTimersByTime(500);
    const release = vi.spyOn(intake, 'receive');
    up(100, at + 60);
    expect(release).not.toHaveBeenCalled();
  };
  // Le double tap se juge aux heures des événements : la première tape est encore garée à l'arrivée de la seconde.
  tap(1000);
  tap(1150);
  vi.advanceTimersByTime(1000);
  expect(presses()).toEqual([]);
});

it('pendant un clignement, un double tap ne dépose rien et une tape seule dépose, pose achevée', () => {
  const { host, presses, down, up } = harness(),
    left: boolean[] = [];
  let posing = false;
  host.openPose = (x, y) => ((posing = true), host.hit(x, y));
  host.posing = () => posing;
  host.leavePose = complete => {
    if (posing) left.push(complete);
    posing = false;
  };
  const tap = (x: number) => {
    down(x);
    vi.advanceTimersByTime(40);
    up(x);
  };
  tap(50);
  expect(posing).toBe(false);
  vi.advanceTimersByTime(90);
  tap(54);
  vi.advanceTimersByTime(1000);
  expect(presses()).toEqual([]);
  expect(left).toEqual([false, false]);
  tap(50);
  vi.advanceTimersByTime(319);
  expect(presses()).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(presses()).toEqual(['appui3']);
  // La pose rouverte au dépôt s'achève avant lui.
  expect(left).toEqual([false, false, false, true]);
});
