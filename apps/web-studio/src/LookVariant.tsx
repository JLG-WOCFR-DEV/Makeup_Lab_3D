import { useEffect, useRef, useState, type RefObject } from 'react';
import { GitCompareArrows, X } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import type { Studio } from './studio';
import { LookComparison, type ComparisonState } from './LookComparison';
import { readLibraryLook, saveLibraryLook, type LibraryLook } from './look-library-storage';
import { encodeStudyInWorker } from './study-encoding';
import { encodeLookPNG } from './look-images';
import {
  variantMismatchMessage,
  VariantLockError,
  variantTitles,
  type VariantMismatch,
  type VariantViewLock,
} from './variant-lock';
import './look-variant.css';

export type VariantRequest =
  | { id: number; from: 'current' }
  | { id: number; from: 'point'; count: number; label: string };

interface Session {
  original: LibraryLook;
  /** Image de l'original sous le verrou : la seule copie gardée en mémoire (l'archive reste dans Mes looks). */
  image: HTMLCanvasElement;
  lock: VariantViewLock;
  titles: { original: string; variant: string };
}
type Phase =
  | { kind: 'saving' }
  | { kind: 'failed'; message: string }
  | { kind: 'active' }
  | { kind: 'busy'; label: string };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));

/**
 * Essayer une variante (OP-08, variant-compare-v1). Le départ enregistre l'original dans Mes looks avant toute
 * modification ; si l'écriture échoue, l'étude reste telle quelle et l'export `.makeup` est proposé. Comparer rend la
 * variante sous le verrou pris au départ (même caméra, même pose de repos, mêmes réglages) : deux rendus successifs du
 * même studio, jamais deux studios. « Garder les deux » ajoute la variante liée à l'original ; « Revenir à l'original »
 * rouvre l'archive enregistrée, après avertissement si la variante n'est pas gardée.
 */
export default function LookVariant({
  studio,
  ready,
  request,
  onEnd,
  onNotice,
  onOpened,
  onExport,
  onRestoreLight,
}: {
  studio: RefObject<Studio | null>;
  ready: boolean;
  request: VariantRequest;
  onEnd: () => void;
  onNotice: (message: string, important?: boolean) => void;
  onOpened: (look: MakeupLook, message: string) => void;
  onExport: () => void;
  onRestoreLight: (light: VariantViewLock['light']) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'saving' });
  const [session, setSession] = useState<Session | null>(null);
  const [comparison, setComparison] = useState<ComparisonState | null>(null);
  const [mismatch, setMismatch] = useState<VariantMismatch[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const baseline = useRef<string | null>(null),
    started = useRef<number | null>(null),
    compareJob = useRef(0),
    bar = useRef<HTMLElement>(null),
    confirmDialog = useRef<HTMLDialogElement>(null),
    safeChoice = useRef<HTMLButtonElement>(null);

  const start = async () => {
    setPhase({ kind: 'saving' });
    const instance = studio.current;
    try {
      if (!instance) throw new Error('Le studio est encore en préparation.');
      const before = instance.recoveryKey(false);
      // L'image puis l'archive de l'original, sans geste entre les deux : sinon on recommence.
      const { image, lock } = await instance.captureVariantImage(null);
      const { project, thumbnail } = await instance.captureLibraryProject();
      if (instance.recoveryKey(false) !== before)
        throw new Error('L’étude a changé pendant la préparation. Réessayez sans peindre.');
      const titles = variantTitles(project.look.title);
      project.look.title = titles.original;
      const [bytes, preview] = await Promise.all([
        encodeStudyInWorker(project),
        thumbnail ? encodeLookPNG(thumbnail).catch(() => undefined) : undefined,
      ]);
      const original = await saveLibraryLook(titles.original, bytes, preview, id => ({
        family: id,
        role: 'original',
      }));
      let from = 'de l’état actuel';
      if (request.from === 'point') {
        try {
          await instance.rewindTo(request.count);
          from = request.count ? `après ${request.label}` : 'du visage nu';
        } catch (error) {
          onNotice(`Retour au point impossible (${message(error)}) : la variante part de l’état actuel.`, true);
        }
      }
      baseline.current = instance.recoveryKey(false);
      setSession({ original, image, lock, titles });
      setPhase({ kind: 'active' });
      onNotice(
        `Original enregistré dans Mes looks (« ${titles.original} »). Variante ${from} : modifiez, puis comparez.`,
        true,
      );
    } catch (error) {
      setPhase({
        kind: 'failed',
        message: `L’original n’a pas pu être enregistré : ${message(error)} Votre étude reste ouverte et inchangée.`,
      });
    }
  };
  // Un seul départ par demande, y compris sous StrictMode.
  useEffect(() => {
    if (started.current === request.id) return;
    started.current = request.id;
    void start();
    // `start` lit la demande courante ; seule une nouvelle demande relance l'essai.
  }, [request.id]);

  useEffect(() => {
    if (confirming && !confirmDialog.current?.open) {
      confirmDialog.current?.showModal();
      safeChoice.current?.focus({ preventScroll: true });
    }
  }, [confirming]);

  const modified = () => baseline.current !== studio.current?.recoveryKey(false);

  const compare = async () => {
    const instance = studio.current;
    if (!instance || !session) return;
    const job = ++compareJob.current;
    setMismatch(null);
    setComparison({ phase: 'loading' });
    await nextFrame();
    if (job !== compareJob.current) return;
    try {
      const { image } = await instance.captureVariantImage(session.lock);
      if (job === compareJob.current)
        setComparison({ phase: 'ready', images: { before: session.image, after: image } });
    } catch (error) {
      if (job !== compareJob.current) return;
      if (error instanceof VariantLockError) {
        setComparison(null);
        setMismatch(error.reasons);
      } else setComparison({ phase: 'error', message: message(error) });
    }
  };

  const keepVariant = async () => {
    const instance = studio.current;
    if (!instance || !session) throw new Error('Le studio est indisponible.');
    const { project, thumbnail } = await instance.captureLibraryProject();
    project.look.title = session.titles.variant;
    const [bytes, preview] = await Promise.all([
      encodeStudyInWorker(project),
      thumbnail ? encodeLookPNG(thumbnail).catch(() => undefined) : undefined,
    ]);
    await saveLibraryLook(session.titles.variant, bytes, preview, {
      family: session.original.lineage?.family ?? session.original.id,
      role: 'variant',
      parentId: session.original.id,
    });
    baseline.current = instance.recoveryKey(false);
  };

  const run = async (label: string, work: () => Promise<void>) => {
    setPhase({ kind: 'busy', label });
    try {
      await work();
    } catch (error) {
      onNotice(`${label.replace(/…$/, '')} impossible : ${message(error)}`, true);
      setPhase({ kind: 'active' });
    }
  };

  const keepBoth = () =>
    run('Enregistrement de la variante…', async () => {
      await keepVariant();
      onNotice(`« ${session!.titles.original} » et « ${session!.titles.variant} » sont dans Mes looks.`, true);
      onEnd();
    });

  const revert = (keepFirst: boolean) => {
    setConfirming(false);
    void run('Retour à l’original…', async () => {
      const instance = studio.current;
      if (!instance || !session) throw new Error('Le studio est indisponible.');
      if (keepFirst) await keepVariant();
      if (!instance.canMutate()) throw new Error(instance.refusal());
      await instance.withProjectIO(async () => {
        const bytes = await readLibraryLook(session.original);
        if (!bytes) throw new Error('l’original n’est plus dans Mes looks (supprimé ou modifié dans un autre onglet).');
        const { decodeProject } = await import('../../../packages/project-io/src/archive');
        const project = await decodeProject(new Uint8Array(bytes));
        await instance.loadProject(project);
        onOpened(
          project.look,
          `Retour à l’original « ${session.original.title} » : gestes et champs relus depuis Mes looks.${keepFirst ? ' La variante y est gardée.' : ''}`,
        );
      });
      onEnd();
    });
  };

  const end = () => {
    onNotice(
      session
        ? `Essai terminé : vous continuez sur la variante. L’original reste dans Mes looks.`
        : 'Essai de variante annulé.',
    );
    onEnd();
  };

  const busy = phase.kind === 'saving' || phase.kind === 'busy' || comparison?.phase === 'loading';
  const status =
    phase.kind === 'saving'
      ? 'Enregistrement de l’original…'
      : phase.kind === 'busy'
        ? phase.label
        : phase.kind === 'failed'
          ? ''
          : `Original : « ${session?.original.title} »`;

  return (
    <section
      ref={bar}
      className="variant-bar"
      aria-labelledby="variant-title"
      data-phase={phase.kind}
      data-original={session?.original.id}
      data-image={session ? `${session.image.width}x${session.image.height}` : undefined}
    >
      <header>
        <h2 id="variant-title">
          <GitCompareArrows size={15} aria-hidden="true" />
          Essai de variante
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Terminer l’essai de variante"
          title="Terminer l’essai"
          disabled={busy}
          onClick={end}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      {phase.kind === 'failed' ? (
        <div className="variant-failure" role="alert">
          <p>{phase.message}</p>
          <div className="variant-actions">
            <button type="button" className="primary-button" onClick={onExport}>
              Exporter le projet .makeup
            </button>
            <button type="button" className="secondary-button" disabled={!ready} onClick={() => void start()}>
              Réessayer
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="microcopy" role="status">
            {status}
          </p>
          <div className="variant-actions">
            <button
              type="button"
              className="primary-button"
              disabled={busy || !session || !ready}
              onClick={() => void compare()}
            >
              Comparer à l’original
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={busy || !session || !ready}
              onClick={() => void keepBoth()}
            >
              Garder les deux
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={busy || !session || !ready}
              onClick={() => (modified() ? setConfirming(true) : revert(false))}
            >
              Revenir à l’original
            </button>
          </div>
          {mismatch && session && (
            <div className="variant-mismatch" role="alert">
              <p>{variantMismatchMessage(mismatch)}</p>
              {mismatch.includes('light') && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    onRestoreLight(session.lock.light);
                    setMismatch(null);
                  }}
                >
                  Reprendre la lumière de l’original
                </button>
              )}
            </div>
          )}
        </>
      )}
      {comparison && (
        <LookComparison
          state={comparison}
          title="Comparer l’original et la variante"
          labels={['Original', 'Variante']}
          onClose={() => {
            compareJob.current++;
            setComparison(null);
          }}
        />
      )}
      {confirming && (
        <dialog
          ref={confirmDialog}
          className="reset-dialog variant-confirm"
          aria-labelledby="variant-confirm-title"
          aria-describedby="variant-confirm-text"
          onClose={() => setConfirming(false)}
          onKeyDown={event => event.stopPropagation()}
        >
          <h3 id="variant-confirm-title">La variante n’est pas enregistrée</h3>
          <p id="variant-confirm-text">
            Revenir à l’original remplace l’étude affichée. Sans l’ajouter à Mes looks, la variante sera perdue.
          </p>
          <div className="variant-actions">
            <button ref={safeChoice} type="button" className="secondary-button" onClick={() => setConfirming(false)}>
              Continuer la variante
            </button>
            <button type="button" className="primary-button" onClick={() => revert(true)}>
              Garder la variante, puis revenir
            </button>
            <button type="button" className="danger-button" onClick={() => revert(false)}>
              Revenir sans la garder
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
