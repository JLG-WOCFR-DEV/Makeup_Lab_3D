import type { Intersection } from 'three';
import type { CanonicalUV } from '../../../packages/domain/src';
import { StrokeStabilizer, paintIsland } from './brush-assist';
import {
  DeferredStartupPress,
  PendingPointerStroke,
  eventAt,
  movesOf,
  type DeferredStartupPressState,
} from './pending-pointer-stroke';
import { StudioGate, type GateState } from './studio-gate';
import type { StudioOptions } from './studio-types';
import { TouchHistory } from './touch-history';

/** Réglages dont le changement clôt le geste en cours, en direct comme au rejeu de la file. */
export const closesStroke = (a: StudioOptions, b: StudioOptions) =>
  a !== b &&
  (a.tool !== b.tool ||
    a.productId !== b.productId ||
    a.radius !== b.radius ||
    a.flow !== b.flow ||
    a.brush !== b.brush ||
    a.brushAngle !== b.brushAngle ||
    a.faceTarget !== b.faceTarget ||
    a.brushSymmetry !== b.brushSymmetry ||
    a.brushStabilization !== b.brushStabilization);

/** Deux dépliages (visage, cou, peau périphérique) ou la couture arrière ne se raccordent pas dans l'atlas. */
const breaksStroke = (from: CanonicalUV, to: CanonicalUV) => {
  const island = paintIsland(to),
    jump = Math.hypot(to.u - from.u, to.v - from.v);
  return paintIsland(from) !== island || (island === 'outerSkin' && jump > 0.045) || (island === 'neck' && jump > 0.06);
};

export interface TouchGestures {
  tapMs: number;
  doubleTapMs: number;
  slop: number;
  doubleTapSlop: number;
}

/** Ce que la réception demande au studio : viser la peau, déposer, clore un geste. */
export interface PressHost {
  /** Réglages courants ; le rejeu prête à chaque échantillon ceux de sa réception. */
  options: StudioOptions;
  state(): GateState;
  hit(x: number, y: number): Intersection | undefined;
  uvOf(hit: Intersection): CanonicalUV | null;
  /** Dernière coordonnée du geste ouvert, ou de celui qu'il prolonge. */
  lastUV(): CanonicalUV | undefined;
  /** Appui du geste ouvert. */
  openPress(): number | undefined;
  deposit(e: PointerEvent, hit: Intersection | null, at: number, uv: CanonicalUV | null): void;
  /** Clôt le geste ouvert ; `keepTouch` : sans toucher aux échantillons tactiles d'un appui plus récent. */
  finishStroke(keepContinuation?: boolean, keepTouch?: boolean): void;
  /** Une zone est prête : ce qui l'attendait passe avant la file. */
  zoneReady(): void;
  strokeCount(): number;
  /** Pose de travail : l'ouvrir sous le pointeur (rend la peau visée), savoir si elle arrive, la quitter. */
  openPose(x: number, y: number): Intersection | null | undefined;
  posing(): boolean;
  leavePose(complete: boolean): void;
  pressBegan(e: PointerEvent): void;
  pressEnded(): void;
  capturePointer(pointerId: number): void;
  contextKey(options?: StudioOptions): string;
  /** L'appui retenu peut encore se poser (outil de peinture, pas de rotation temporaire). */
  paints(): boolean;
  announce(message: string): void;
  refresh(): void;
}

type HeldPointerEvent =
  | {
      kind: 'sample';
      e: PointerEvent;
      hit: Intersection | null;
      uv: CanonicalUV | null;
      at: number;
      press: number;
      strokeStart: number;
      options: StudioOptions;
    }
  | { kind: 'end'; press: number };

/** Borne de sûreté : bien au-delà d'un trait lent reçu pendant la plus longue préparation de zone mesurée. */
const HELD_SAMPLES = 4096;
const DAB_PX = 4;
/** Une tape garée attend un studio occupé, puis est abandonnée. */
const PARKED_TAP_MS = 10_000;
const CANCELLED = 'Geste annulé pendant le chargement';

/**
 * Réception des gestes, de l'appui au dépôt, sans rendu ni solveur. `StudioGate` dit ce qu'il advient d'un appui ; cette
 * classe garde ce qui attend et le rejoue dans l'ordre, à ses heures d'arrivée :
 * - `retained` : appuis entiers reçus pendant une attente (démarrage, shaders, étude, brouillon, tracé guidé) ;
 * - `held` : échantillons reçus pendant la préparation d'une zone, déjà stabilisés, avec leurs réglages ;
 * - `pending` : appui en cours, le temps d'un second doigt ou de la pose de travail ;
 * - `parked` : tape brève, le temps d'un double tap.
 */
export class PressIntake {
  readonly gate: StudioGate;
  readonly touch = new TouchHistory();
  readonly pending = new PendingPointerStroke();
  readonly retained = new DeferredStartupPress();
  held: HeldPointerEvent[] = [];
  /** Appui en cours : son pointeur, son numéro, son début et le nombre de gestes de l'étude à ce moment. */
  pointerId: number | null = null;
  press = 0;
  strokeStart = 0;
  /** Heure du dernier échantillon reçu dans l'appui. */
  private latest = 0;
  private strokeBase = 0;
  private stabilizer = new StrokeStabilizer();
  /** Dernier échantillon stabilisé de l'appui : `settleStroke()` prolonge son heure et son rythme. */
  private steadied: { from: PointerEvent; e: PointerEvent; at: number; gap: number } | null = null;
  /**
   * Lot 40e (`touch-hold-v1`). Absent : arbitrage historique de 80 ms. Présent : un appui immobile reste retenu (appui
   * long sans dépôt) et une tape brève attend la fenêtre du double tap avant de déposer.
   */
  private gestures: TouchGestures | null = null;
  private parked: {
    samples: { event: PointerEvent; at: number }[];
    pointerId: number;
    press: number;
    start: number;
    upAt: number;
    x: number;
    y: number;
    /** Posée pendant un clignement ou une paupière en route : la pose s'achève avant le dépôt. */
    posing: boolean;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  /** L'appui en cours a commencé près d'une tape garée, dans la fenêtre du double tap. */
  private tapCandidate = false;

  constructor(private host: PressHost) {
    this.gate = new StudioGate(() => host.state());
  }

  /** Un appui déjà reçu attend de se poser : ses réglages ne doivent plus changer. */
  get waiting() {
    return this.retained.active || this.parked !== null;
  }

  // --- Appuis entiers, reçus pendant une attente

  /** Garde l'appui si le tableau le retient. */
  retain(e: PointerEvent) {
    if (this.gate.press !== 'retain') return;
    const live = this.retained.pointerId;
    if (e.pointerType === 'touch' && live !== null && e.pointerId !== live)
      return this.cancelRetained(`${CANCELLED} : geste tactile interrompu.`);
    if (!this.retained.begin(e, performance.now(), this.host.contextKey()))
      this.host.announce(`${CANCELLED} : trop de gestes en attente.`);
  }
  retainMove(e: PointerEvent) {
    for (const { event, at } of movesOf(e)) this.retained.append(event, at);
  }
  retainEnd(e: PointerEvent) {
    if (this.retained.end(e) === 'cancelled') this.cancelRetained(`${CANCELLED}.`);
  }
  cancelRetained(reason: string) {
    if (this.retained.cancel()) this.host.announce(reason);
  }
  /** Avant tout changement de réglages : un appui retenu ne se pose jamais avec d'autres que les siens. */
  checkContext(options?: StudioOptions) {
    if (this.retained.active && !this.retained.matchesContext(this.host.contextKey(options)))
      this.cancelRetained(`${CANCELLED} : le contexte a changé.`);
  }
  /** Une attente se termine : les appuis retenus se posent, sauf si une autre les retient encore ou les refuse. */
  settle() {
    if (!this.retained.active || this.host.state().closed) return;
    if (this.gate.press === 'refuse') return this.cancelRetained('Geste annulé : le studio était occupé.');
    if (!this.gate.open) return;
    if (!this.host.paints()) return this.cancelRetained(`${CANCELLED} : le contexte a changé.`);
    this.checkContext();
    let expired = 0;
    for (; this.retained.isExpired(performance.now()); expired++) this.retained.take();
    // Dans l'ordre de réception. Une zone à préparer met la suite dans la file des échantillons, comme en direct.
    for (let taken = this.retained.take(); taken; taken = this.retained.take()) this.replayRetained(taken);
    if (expired) this.host.announce(`${CANCELLED} : la préparation a duré trop longtemps.`);
  }
  private replayRetained(taken: DeferredStartupPressState) {
    const first = taken.samples[0]!.event;
    this.open(first, taken.pointerId, taken.startedAt);
    for (const { event, at } of taken.samples)
      this.receive(event, this.host.hit(event.clientX, event.clientY) ?? null, at);
    if (taken.ended) {
      this.settleStroke();
      this.holdEnd(false);
      this.close();
    } else this.host.capturePointer(taken.pointerId);
    this.host.refresh();
  }

  // --- Appui en cours

  /** Tout appui, avant même de savoir s'il peint : seconde tape d'un double tap, ou tape garée à déposer d'abord. */
  approach(e: PointerEvent) {
    const { parked, gestures } = this;
    this.tapCandidate =
      !!parked &&
      !!gestures &&
      e.pointerType === 'touch' &&
      this.pointerId === null &&
      eventAt(e) - parked.upAt < gestures.doubleTapMs &&
      Math.hypot(e.clientX - parked.x, e.clientY - parked.y) < gestures.doubleTapSlop;
    if (this.tapCandidate) clearTimeout(parked!.timer);
    else this.releaseTap();
  }
  private open(e: PointerEvent, pointerId: number, at: number) {
    this.stabilizer.reset();
    this.pointerId = pointerId;
    this.host.pressBegan(e);
    this.openGuided(at);
  }
  /** Nouvel appui sans pointeur (tracé guidé) ; rend son numéro. */
  openGuided(at: number) {
    this.strokeBase = this.host.strokeCount();
    this.strokeStart = this.latest = at;
    return ++this.press;
  }
  begin(e: PointerEvent) {
    this.open(e, e.pointerId, performance.now());
    this.host.capturePointer(e.pointerId);
    const hit = this.host.openPose(e.clientX, e.clientY);
    if (e.pointerType === 'touch')
      // Une courte attente laisse au second doigt le temps de rejoindre le premier avant tout dépôt.
      this.pending.begin(
        e,
        this.strokeStart,
        () => {
          this.touch.invalidate();
          if (!this.host.posing()) this.flush(true);
        },
        this.gestures?.slop,
      );
    else if (this.host.posing()) this.pending.begin(e, this.strokeStart);
    else this.receive(e, hit);
  }
  /** Échantillon de l'appui ; `frozenUV` : coordonnée lue à sa réception, avec les autorisations de surface de ce moment. */
  receive(
    e: PointerEvent,
    hit: Intersection | null = this.host.hit(e.clientX, e.clientY) ?? null,
    at = performance.now(),
    frozenUV?: CanonicalUV | null,
  ) {
    const { host } = this;
    // Un déplacement relu après coup garde son heure, sans jamais précéder l'échantillon déjà posé.
    if (frozenUV === undefined) at = this.latest = Math.max(at, this.latest);
    const rawUV = frozenUV !== undefined ? frozenUV : hit ? host.uvOf(hit) : null;
    const steady = frozenUV === undefined && (host.options.brushStabilization ?? 'off') !== 'off';
    if (steady && this.stabilizer.leaves(rawUV)) {
      this.settleStroke();
      this.stabilizer.reset();
    }
    // Un échantillon mis en file est stabilisé dès sa réception : rejoué, il prolonge le même trait que les suivants.
    if (this.gate.layer) {
      const uv = steady && rawUV ? this.steady(e, rawUV, at) : rawUV;
      if ((uv || !rawUV) && this.held.length < HELD_SAMPLES) this.hold(e, hit, at, uv);
      return;
    }
    // Clore le sous-geste avant le stabilisateur et repartir aussitôt sur la nouvelle région, dans le même appui.
    const last = host.lastUV();
    if (rawUV && last && breaksStroke(last, rawUV)) host.finishStroke(false, true);
    const uv = rawUV && steady ? this.steady(e, rawUV, at) : rawUV;
    if (uv || !rawUV) host.deposit(e, hit, at, uv);
  }
  private steady(e: PointerEvent, uv: CanonicalUV, at: number) {
    const last = this.stabilizer.started ? this.steadied : null;
    this.steadied = { from: last?.from ?? e, e, at, gap: last ? Math.min(34, Math.max(4, at - last.at)) : 16 };
    return this.stabilizer.step(uv, this.host.options.brushStabilization!);
  }
  /** Le trait stabilisé suit le pointeur avec du retard : le mener jusqu'où le pointeur s'est arrêté. */
  private settleStroke() {
    const last = this.steadied;
    if (!last) return;
    // Une touche au doigt bouge toujours un peu : tant que la corde n'a rien tiré, moins de 4 px reste une touche.
    if (
      this.stabilizer.idle &&
      Math.hypot(last.e.clientX - last.from.clientX, last.e.clientY - last.from.clientY) < DAB_PX
    )
      return;
    let at = last.at;
    for (const uv of this.stabilizer.settle()) this.receive(last.e, null, (at += last.gap), uv);
  }
  end(e: PointerEvent) {
    const cancelled = e.type === 'pointercancel';
    if (!this.parkTap(e)) {
      if (cancelled) this.holdEnd(true);
      this.flush(e.type === 'pointerup');
      if (!cancelled) {
        // La fin d'appui suit ses derniers échantillons dans la file, fin du trait stabilisé comprise.
        this.settleStroke();
        this.holdEnd(false);
      }
    }
    this.close();
  }
  private close() {
    this.host.finishStroke(!!this.gate.layer);
    this.pointerId = null;
    this.host.pressEnded();
  }
  /** Second doigt ou appui long : rien de l'appui en attente ne se pose. Vrai s'il avait déjà enregistré un geste. */
  abandon() {
    this.holdEnd(true);
    this.flush(false);
    this.host.finishStroke();
    this.pointerId = null;
    const recorded = this.host.strokeCount() > this.strokeBase;
    // Une tape garée juste avant est un vrai dépôt : elle est rejouée.
    this.tapCandidate = false;
    this.releaseTap();
    return recorded;
  }
  /** Fin de l'arbitrage tactile ou de la pose de travail : les échantillons en attente se posent ou disparaissent. */
  flush(deposit: boolean) {
    // Une tape garée précède toujours le dépôt de l'appui suivant.
    if (deposit) this.releaseTap();
    const samples = this.pending.take(),
      { closed } = this.host.state();
    // Appui plus court que la transition : la pose est atteinte avant que son tracé ne soit projeté.
    this.host.leavePose(deposit && !!samples && !closed);
    if (!deposit || closed || this.gate.waits || this.touch.size > 1) return;
    for (const { event, at } of samples ?? [])
      if (event.pointerId === this.pointerId)
        this.receive(event, this.host.hit(event.clientX, event.clientY) ?? null, at);
  }

  // --- Tapes brèves (touch-hold-v1)

  setGestures(gestures: TouchGestures | null) {
    this.gestures = gestures;
    if (!gestures) this.releaseTap();
  }
  /**
   * Une tape brève et immobile attend `doubleTapMs`. Si une seconde la rejoint, ni l'une ni l'autre ne dépose (double tap
   * = recadrer, côté interface) ; sinon elle est rejouée. Rend vrai si l'appui ne doit pas être vidé ici.
   */
  private parkTap(e: PointerEvent) {
    const { gestures, tapCandidate: candidate } = this;
    this.tapCandidate = false;
    if (!gestures || e.pointerType !== 'touch' || e.type !== 'pointerup' || !this.pending.still || this.gate.layer)
      return false;
    const now = eventAt(e),
      quick = now - this.pending.beganAt < gestures.tapMs,
      first = this.parked,
      posing = this.host.posing();
    if (quick && candidate && first && now - first.upAt < gestures.doubleTapMs) {
      clearTimeout(first.timer);
      this.parked = null;
      this.pending.take();
      this.host.leavePose(false);
      return true;
    }
    this.releaseTap();
    if (!quick) return false;
    this.host.leavePose(false);
    this.parked = {
      samples: this.pending.take() ?? [],
      pointerId: e.pointerId,
      press: this.press,
      start: this.strokeStart,
      upAt: now,
      x: e.clientX,
      y: e.clientY,
      posing,
      timer: setTimeout(() => this.releaseTap(), gestures.doubleTapMs),
    };
    return true;
  }
  /** Rejoue la tape garée comme un appui à part entière (son numéro, son début, ses échantillons), puis la clôt. */
  releaseTap() {
    const tap = this.parked;
    if (!tap) return;
    clearTimeout(tap.timer);
    const { closed } = this.host.state(),
      busy = this.gate.waits || this.gate.guide;
    if (busy && !closed && performance.now() - tap.upAt < PARKED_TAP_MS) {
      tap.timer = setTimeout(() => this.releaseTap(), 50);
      return;
    }
    this.parked = null;
    const { pointerId, press, strokeStart, latest, stabilizer } = this;
    this.pointerId = tap.pointerId;
    this.press = tap.press;
    this.strokeStart = this.latest = tap.start;
    this.stabilizer = new StrokeStabilizer();
    if (!closed && !busy) {
      if (tap.posing) {
        this.host.openPose(tap.x, tap.y);
        this.host.leavePose(true);
      }
      for (const { event, at } of tap.samples)
        this.receive(event, this.host.hit(event.clientX, event.clientY) ?? null, at);
    }
    this.host.finishStroke(false, true);
    Object.assign(this, { pointerId, press, strokeStart, latest, stabilizer });
    // L'appui en cours (pas encore déposé) ne compte pas la tape comme sienne (`abandon`).
    if (pointerId !== null) this.strokeBase = this.host.strokeCount();
    this.host.refresh();
  }

  // --- File d'une zone en préparation

  hold(e: PointerEvent, hit: Intersection | null, at: number, uv?: CanonicalUV | null) {
    // L'UV est figée maintenant : un autre produit choisi pendant l'attente ne change pas la surface déjà touchée.
    this.held.push({
      kind: 'sample',
      e,
      hit,
      uv: uv !== undefined ? uv : hit ? this.host.uvOf(hit) : null,
      at,
      press: this.press,
      strokeStart: this.strokeStart,
      options: this.host.options,
    });
  }
  /** Marque la fin de l'appui dans la file, à sa place ; annulé, il n'y laisse rien. */
  holdEnd(cancelled: boolean) {
    if (!this.gate.layer || this.pointerId === null) return;
    if (cancelled) this.held = this.held.filter(entry => entry.press !== this.press);
    else if (this.held.some(entry => entry.press === this.press)) this.held.push({ kind: 'end', press: this.press });
  }
  /** La zone est prête (ou a échoué) : la file se rejoue dans l'ordre, puis les appuis retenus entre-temps. */
  layerDone(done: boolean) {
    this.gate.layer = null;
    const held = this.held;
    this.held = [];
    if (this.host.state().closed) return;
    if (done) {
      this.host.zoneReady();
      this.replayHeld(held);
    }
    this.settle();
  }
  private replayHeld(held: HeldPointerEvent[]) {
    const { host } = this;
    const { press, strokeStart, stabilizer } = this,
      { options } = host;
    // Les échantillons rejoués sont déjà stabilisés ; leurs clôtures ne remettent pas à zéro l'appui en cours.
    this.stabilizer = new StrokeStabilizer();
    // Les clôtures du rejeu ne touchent pas au tampon tactile de l'appui en cours (80 ms d'arbitrage).
    const close = () => host.finishStroke(false, true);
    for (const [index, entry] of held.entries()) {
      // Un échantillon rejoué peut demander une autre zone : le reste attend alors, dans l'ordre.
      if (this.gate.layer) {
        this.held.push(...held.slice(index));
        break;
      }
      const owner = host.openPress();
      if (entry.kind === 'end') {
        if (owner === undefined || owner === entry.press) close();
        continue;
      }
      if (owner !== undefined && owner !== entry.press) close();
      // Un changement d'outil ou de réglage reçu entre deux échantillons clôt le geste, comme setOptions() en direct.
      else if (closesStroke(host.options, entry.options)) close();
      this.press = entry.press;
      this.strokeStart = entry.strokeStart;
      host.options = entry.options;
      this.receive(entry.e, entry.hit, entry.at, entry.uv);
    }
    // Le dernier appui rejoué n'est pas celui en cours, ou ses réglages ont changé depuis : son geste est clos.
    if ((this.press !== press || closesStroke(host.options, options)) && !this.gate.layer) close();
    host.options = options;
    Object.assign(this, { press, strokeStart, stabilizer });
    if (this.pointerId === null && !this.gate.layer) close();
  }

  dispose() {
    this.retained.cancel();
    this.flush(false);
    if (this.parked) clearTimeout(this.parked.timer);
    this.parked = null;
  }
}
