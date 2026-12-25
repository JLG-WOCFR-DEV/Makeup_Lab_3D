import { describe, expect, it } from 'vitest';
import {
  RECOVERY_CALM_MS,
  RECOVERY_RETRY_MS,
  StudyRecovery,
  describeStorageError,
} from '../apps/web-studio/src/study-recovery';
import { draftLabel } from '../apps/web-studio/src/DraftIndicator';

/** Simulation de l'étude et du stockage : clé, horloges, capture et écriture contrôlées par le test. */
function harness() {
  const world = {
    key: 'k0' as string | null,
    hidden: false,
    now: 0,
    clock: 1_000_000,
    captures: 0,
    stored: [] as { title: string; startedAt: number }[],
    storeResult: true as boolean | Error,
    /** Écriture suspendue jusqu'à `release()`. */
    slow: false,
    release: () => {},
    /** Modification simulée pendant la capture. */
    duringCapture: null as (() => void) | null,
    /** L'utilisateur a repris la main avant la capture. */
    busy: false,
  };
  const recovery = new StudyRecovery('k0', {
    key: () => world.key,
    hidden: () => world.hidden,
    now: () => world.now,
    clock: () => world.clock,
    capture: async () => {
      world.captures++;
      world.duringCapture?.();
      if (world.busy) return null;
      return { title: 'Étude', bytes: new Uint8Array([1, 2, 3]) };
    },
    store: async (title, _bytes, startedAt) => {
      if (world.slow) await new Promise<void>(resolve => (world.release = resolve));
      if (world.storeResult instanceof Error) throw world.storeResult;
      if (world.storeResult) world.stored.push({ title, startedAt });
      return world.storeResult;
    },
  });
  const states: string[] = [];
  recovery.subscribe(() => states.push(recovery.status.state));
  /** Avance l'horloge monotone puis lance un tick. */
  const step = (ms = 1000) => {
    world.now += ms;
    world.clock += ms;
    return recovery.tick();
  };
  return { world, recovery, states, step };
}

const quota = () => new DOMException('quota', 'QuotaExceededError');

describe('draft-status-v1', () => {
  it('reste silencieux sans modification et attend la période calme', async () => {
    const { world, recovery, step } = harness();
    await step();
    expect(recovery.status).toEqual({ state: 'idle', savedAt: null, unsaved: false });
    expect(draftLabel(recovery.status)).toBeNull();
    world.key = 'k1';
    await step();
    expect(recovery.status.state).toBe('pending');
    expect(recovery.status.unsaved).toBe(true);
    await step(RECOVERY_CALM_MS - 1);
    expect(world.captures).toBe(0);
    await step(1);
    expect(world.stored).toHaveLength(1);
    expect(recovery.status).toEqual({ state: 'idle', savedAt: world.stored[0]!.startedAt, unsaved: false });
    expect(draftLabel(recovery.status)?.text).toMatch(/^Brouillon à \d\d:\d\d$/);
  });

  it('laisse la main à un appui commencé juste avant la capture, puis enregistre au calme suivant', async () => {
    const { world, recovery, states, step } = harness();
    world.key = 'k1';
    await step();
    world.busy = true;
    await step(RECOVERY_CALM_MS);
    expect(world.captures).toBe(1);
    expect(world.stored).toHaveLength(0);
    expect(recovery.status).toEqual({ state: 'pending', savedAt: null, unsaved: true });
    expect(states).not.toContain('failed');
    world.busy = false;
    await step();
    expect(world.stored).toHaveLength(1);
    expect(recovery.status.state).toBe('idle');
  });

  it('ne capture rien pendant un appui ni dans un onglet masqué, mais signale l’attente', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    await step();
    world.key = null; // appui en cours
    await step(5000);
    expect(world.captures).toBe(0);
    expect(recovery.status.state).toBe('pending');
    world.key = 'k1';
    world.hidden = true;
    await step();
    await step(5000);
    expect(world.captures).toBe(0);
    expect(recovery.status.state).toBe('pending');
    world.hidden = false;
    await step();
    expect(world.stored).toHaveLength(1);
  });

  it('quota plein : échec visible, heure précédente conservée, puis Réessayer', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    await step();
    await step(RECOVERY_CALM_MS);
    const first = recovery.status.savedAt;
    expect(first).not.toBeNull();
    world.key = 'k2';
    world.storeResult = quota();
    await step();
    await step(RECOVERY_CALM_MS);
    expect(recovery.status).toMatchObject({
      state: 'failed',
      savedAt: first,
      unsaved: true,
      error: 'Le stockage du navigateur est plein.',
    });
    expect(draftLabel(recovery.status)?.text).toBe('Brouillon non enregistré');
    // Pas de nouvelle tentative automatique avant le délai, et l'échec reste affiché.
    await step(RECOVERY_RETRY_MS / 2);
    expect(recovery.status.state).toBe('failed');
    world.storeResult = true;
    await recovery.retry();
    expect(recovery.status).toEqual({ state: 'idle', savedAt: world.clock, unsaved: false });
    expect(world.stored).toHaveLength(2);
  });

  it('retente seul après le délai d’échec', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    world.storeResult = new Error('disque');
    await step();
    await step(RECOVERY_CALM_MS);
    expect(recovery.status).toMatchObject({ state: 'failed', error: 'disque' });
    world.storeResult = true;
    await step(RECOVERY_RETRY_MS - 1000);
    expect(world.stored).toHaveLength(0);
    await step(1000);
    expect(world.stored).toHaveLength(1);
    expect(recovery.status.state).toBe('idle');
  });

  it('écriture lente terminée après une nouvelle modification : aucune fausse confirmation', async () => {
    const { world, recovery, step, states } = harness();
    world.key = 'k1';
    world.slow = true;
    await step();
    const saving = step(RECOVERY_CALM_MS);
    await Promise.resolve();
    await Promise.resolve();
    expect(recovery.status.state).toBe('saving');
    expect(recovery.status.savedAt).toBeNull();
    world.key = 'k2';
    await step(); // le tick pendant l'écriture voit la modification
    expect(recovery.status).toMatchObject({ state: 'saving', unsaved: true });
    world.release();
    await saving;
    expect(world.stored).toHaveLength(1);
    expect(recovery.status.state).toBe('pending');
    expect(recovery.status.unsaved).toBe(true);
    expect(recovery.status.savedAt).toBe(world.stored[0]!.startedAt);
    expect(states).not.toContain('idle');
    world.slow = false;
    await step();
    await step(RECOVERY_CALM_MS);
    expect(world.stored).toHaveLength(2);
    expect(recovery.status.state).toBe('idle');
  });

  it('abandonne une capture devenue périmée sans rien écrire', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    world.duringCapture = () => {
      world.key = 'k2';
    };
    await step();
    await step(RECOVERY_CALM_MS);
    expect(world.captures).toBe(1);
    expect(world.stored).toHaveLength(0);
    expect(recovery.status).toMatchObject({ state: 'pending', savedAt: null, unsaved: true });
  });

  it('conflit entre onglets : rien n’est remplacé en silence, Remplacer écrit explicitement', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    world.storeResult = false;
    await step();
    await step(RECOVERY_CALM_MS);
    expect(recovery.status).toMatchObject({ state: 'conflict', savedAt: null, unsaved: true });
    expect(draftLabel(recovery.status)?.text).toBe('Brouillon plus récent ailleurs');
    // La même étude n'est pas réécrite à chaque seconde.
    await step(5000);
    expect(recovery.status.state).toBe('conflict');
    expect(world.captures).toBe(1);
    // Une nouvelle modification n'écrase pas non plus le brouillon de l'autre onglet.
    world.storeResult = true;
    world.key = 'k2';
    await step();
    await step(RECOVERY_CALM_MS);
    expect(world.captures).toBe(1);
    expect(recovery.status.state).toBe('conflict');
    await recovery.retry();
    expect(world.stored).toHaveLength(1);
    expect(recovery.status.state).toBe('idle');
  });

  it('rendu interrompu : dernier brouillon validé conservé, plus aucune capture ni nouvelle tentative', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    await step();
    await step(RECOVERY_CALM_MS);
    const savedAt = world.stored[0]!.startedAt;
    world.key = 'k2'; // gestes postérieurs au brouillon
    await step();
    recovery.halt();
    expect(recovery.status).toEqual({ state: 'interrupted', savedAt, unsaved: true });
    expect(draftLabel(recovery.status)?.text).toMatch(/^Dernier brouillon à \d\d:\d\d$/);
    expect(draftLabel(recovery.status)?.detail).toContain('Les gestes suivants n’y sont pas.');
    await step(RECOVERY_RETRY_MS + RECOVERY_CALM_MS);
    await recovery.retry();
    expect(world.captures).toBe(1);
    expect(recovery.status.state).toBe('interrupted');
  });

  it('rendu interrompu pendant un appui : l’état n’est jamais déclaré à jour', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    await step();
    await step(RECOVERY_CALM_MS);
    world.key = null; // appui en cours au moment de la perte
    recovery.halt();
    expect(recovery.status).toEqual({ state: 'interrupted', savedAt: world.stored[0]!.startedAt, unsaved: true });
  });

  it('rendu interrompu pendant une écriture : une transaction validée ensuite avance l’heure, une capture en cours est abandonnée', async () => {
    const { world, recovery, step } = harness();
    world.key = 'k1';
    world.slow = true;
    await step();
    const saving = step(RECOVERY_CALM_MS);
    await Promise.resolve();
    recovery.halt();
    world.release();
    await saving;
    expect(recovery.status).toEqual({ state: 'interrupted', savedAt: world.stored[0]!.startedAt, unsaved: false });

    const other = harness();
    other.world.key = 'k1';
    other.world.duringCapture = () => other.recovery.halt();
    await other.step();
    await other.step(RECOVERY_CALM_MS);
    expect(other.world.stored).toHaveLength(0);
    expect(other.recovery.status).toEqual({ state: 'interrupted', savedAt: null, unsaved: true });
    expect(draftLabel(other.recovery.status)?.text).toBe('Aucun brouillon de cette séance');
  });

  it('libéré : plus aucune écriture ni notification', async () => {
    const { world, recovery, step, states } = harness();
    world.key = 'k1';
    await step();
    recovery.dispose();
    const before = states.length;
    await step(RECOVERY_CALM_MS);
    expect(world.captures).toBe(0);
    expect(states).toHaveLength(before);
  });

  it('nomme les erreurs du stockage', () => {
    expect(describeStorageError(quota())).toBe('Le stockage du navigateur est plein.');
    expect(describeStorageError(new DOMException('x', 'InvalidStateError'))).toBe(
      'Le stockage du navigateur est indisponible.',
    );
    expect(describeStorageError('?')).toBe('Le brouillon n’a pas pu être écrit.');
  });
});
