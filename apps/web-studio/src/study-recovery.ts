/**
 * draft-status-v1 : brouillon exact de l'étude après une période calme, avec un état lisible par l'interface.
 * Aucune dépendance à React ni au studio : le hook `useStudyRecovery` fournit les accès, les tests les simulent.
 */

/** Durée pendant laquelle l'étude doit rester inchangée avant une capture. */
export const RECOVERY_CALM_MS = 2000;
/** Attente avant une nouvelle tentative automatique après un échec. */
export const RECOVERY_RETRY_MS = 60_000;

/** Clé fictive d'un état inconnu : interruption pendant un appui ou un verrou. */
const INTERRUPTED_PRESS = '\u0000interrupted';

export type DraftState =
  /** Aucune modification depuis l'ouverture, ou tout est dans le brouillon. */
  | 'idle'
  /** Des modifications ne sont pas encore dans le brouillon. */
  | 'pending'
  /** Capture, encodage ou écriture en cours. */
  | 'saving'
  /** La dernière écriture a échoué ; les modifications ne sont pas dans le brouillon. */
  | 'failed'
  /** Un autre onglet a enregistré un brouillon plus récent : celui-ci ne l'a pas remplacé. */
  | 'conflict'
  /** Le rendu s'est arrêté (perte du GPU, erreur fatale) : plus aucune capture, l'heure reste celle du dernier brouillon. */
  | 'interrupted';

export interface DraftStatus {
  state: DraftState;
  /** Heure de la capture du dernier brouillon dont la transaction est validée dans cette session, sinon null. */
  savedAt: number | null;
  /** Vrai si l'étude affichée diffère du dernier brouillon validé. */
  unsaved: boolean;
  /** Message de la dernière erreur, pour `failed`. */
  error?: string;
}

export interface RecoveryDeps {
  /** Clé de l'état exact, ou null pendant un appui, une édition ou un verrou. */
  key(): string | null;
  hidden(): boolean;
  /** Horloge monotone (ms). */
  now(): number;
  /** Heure murale (ms), enregistrée avec le brouillon. */
  clock(): number;
  /** Capture et encode l'étude courante ; null si l'utilisateur vient de reprendre la main. */
  capture(signal: AbortSignal): Promise<{ title: string; bytes: Uint8Array } | null>;
  /** Écrit le brouillon ; vrai seulement après validation de la transaction, faux si un brouillon plus récent existe. */
  store(title: string, bytes: Uint8Array, startedAt: number): Promise<boolean>;
}

export function describeStorageError(error: unknown) {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (name === 'QuotaExceededError') return 'Le stockage du navigateur est plein.';
  if (name === 'InvalidStateError' || name === 'UnknownError') return 'Le stockage du navigateur est indisponible.';
  return error instanceof Error && error.message ? error.message : 'Le brouillon n’a pas pu être écrit.';
}

export class StudyRecovery {
  private lastSaved: string;
  private latest: string;
  private observed: string | null = null;
  private observedAt = 0;
  private retryAfter = 0;
  private saving = false;
  /** Après un conflit, plus d'écriture automatique : seul Remplacer écrase le brouillon de l'autre onglet. */
  private held = false;
  /** Rendu arrêté : une capture du studio n'est plus fiable, aucune nouvelle écriture n'est lancée. */
  private halted = false;
  private disposed = false;
  private readonly controller = new AbortController();
  private readonly listeners = new Set<() => void>();
  status: DraftStatus = { state: 'idle', savedAt: null, unsaved: false };

  constructor(
    baseline: string,
    private readonly deps: RecoveryDeps,
  ) {
    this.lastSaved = baseline;
    this.latest = baseline;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(next: Partial<DraftStatus>) {
    const status = { ...this.status, ...next, unsaved: this.latest !== this.lastSaved };
    if (status.state !== 'failed') delete status.error;
    if (
      status.state === this.status.state &&
      status.savedAt === this.status.savedAt &&
      status.unsaved === this.status.unsaved &&
      status.error === this.status.error
    )
      return;
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  /** État hors écriture : un échec ou un conflit reste affiché tant qu'aucun brouillon n'a été validé depuis. */
  private settle() {
    const failure = this.status.state === 'failed' || this.status.state === 'conflict';
    this.publish({ state: failure ? this.status.state : this.latest === this.lastSaved ? 'idle' : 'pending' });
  }

  private observe() {
    const key = this.deps.key();
    if (key !== null) this.latest = key;
    if (key !== this.observed) {
      this.observed = key;
      this.observedAt = this.deps.now();
    }
    return key;
  }

  /** Appelé chaque seconde. */
  async tick() {
    if (this.disposed || this.halted) return;
    const key = this.observe();
    if (this.saving) {
      this.publish({});
      return;
    }
    this.settle();
    if (
      !key ||
      key === this.lastSaved ||
      this.held ||
      this.deps.hidden() ||
      this.deps.now() < this.retryAfter ||
      this.deps.now() - this.observedAt < RECOVERY_CALM_MS
    )
      return;
    await this.save(key);
  }

  /** Nouvelle tentative immédiate, sans attendre la période calme ni le délai après échec. */
  async retry() {
    if (this.disposed || this.halted || this.saving) return;
    this.retryAfter = 0;
    this.held = false;
    const key = this.deps.key();
    if (!key || key === this.lastSaved || this.deps.hidden()) {
      await this.tick();
      return;
    }
    this.latest = key;
    this.observed = key;
    await this.save(key);
  }

  private async save(key: string) {
    const startedAt = this.deps.clock(),
      previous = this.status.state;
    this.saving = true;
    this.publish({ state: 'saving' });
    try {
      const captured = await this.deps.capture(this.controller.signal);
      if (this.halted) return;
      // Une modification pendant la capture rend celle-ci périmée : rien n'est écrit, la suivante la remplacera.
      if (this.disposed || !captured || this.observe() !== key) {
        this.publish({ state: previous === 'failed' || previous === 'conflict' ? previous : 'pending' });
        return;
      }
      const stored = await this.deps.store(captured.title, captured.bytes, startedAt);
      if (this.disposed) return;
      if (this.halted) {
        // Une écriture lancée avant l'arrêt et validée ensuite reste le dernier état certain.
        if (stored) {
          this.lastSaved = key;
          this.publish({ state: 'interrupted', savedAt: startedAt });
        }
        return;
      }
      if (!stored) {
        this.held = true;
        this.publish({ state: 'conflict' });
        return;
      }
      this.lastSaved = key;
      this.observe();
      // Une écriture lente peut se terminer après une nouvelle modification : l'heure vaut pour la capture, l'état
      // reste « en attente ».
      this.publish({ state: this.latest === key ? 'idle' : 'pending', savedAt: startedAt });
    } catch (error) {
      if (this.disposed || this.halted) return;
      this.retryAfter = this.deps.now() + RECOVERY_RETRY_MS;
      this.publish({ state: 'failed', error: describeStorageError(error) });
    } finally {
      this.saving = false;
    }
  }

  /**
   * Arrête le brouillon après une interruption du rendu : la capture en cours est abandonnée, aucune écriture
   * n'est relancée et `savedAt` garde l'heure du dernier brouillon validé (une écriture déjà lancée peut encore
   * se valider et l'avancer).
   */
  halt() {
    if (this.disposed || this.halted) return;
    // Un appui ou un verrou en cours (clé nulle) peut porter des gestes absents du brouillon : sans clé, on ne
    // promet rien.
    const key = this.deps.key();
    this.latest = key ?? INTERRUPTED_PRESS;
    this.halted = true;
    this.controller.abort();
    this.publish({ state: 'interrupted' });
  }

  dispose() {
    this.disposed = true;
    this.controller.abort();
    this.listeners.clear();
  }
}
