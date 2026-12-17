import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react';
import { Copy, Image, Pencil, Trash2, X } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import type { Studio } from './studio';
import {
  deleteLibraryLook,
  duplicateLibraryLook,
  libraryTitle,
  listLibraryLooks,
  readLibraryLook,
  RECOVERY_ID,
  renameLibraryLook,
  saveLibraryLook,
  type LibraryLook,
} from './look-library-storage';
import { encodeStudyInWorker } from './study-encoding';
import { encodeLookPNG } from './look-images';
import './look-library.css';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
/** variant-compare-v1 : parenté locale affichée sous le titre, sans changer l'ouverture ni l'archive. */
function lineageText(look: LibraryLook, looks: readonly LibraryLook[]) {
  const lineage = look.lineage;
  if (!lineage) return null;
  if (lineage.role === 'original') {
    const count = looks.filter(other => other.lineage?.parentId === look.id).length;
    return count ? `Original · ${count} variante${count > 1 ? 's' : ''}` : 'Original d’un essai de variante';
  }
  const parent = looks.find(other => other.id === lineage.parentId);
  return parent ? `Variante de « ${parent.title} »` : 'Variante (original supprimé)';
}
type Action = { kind: 'open' | 'rename' | 'delete'; look: LibraryLook };

function Thumbnail({ image }: { image?: LibraryLook['thumbnail'] }) {
  const picture = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = picture.current;
    if (!image || !host) return;
    const source = URL.createObjectURL(image instanceof Blob ? image : new Blob([image], { type: 'image/png' }));
    const element = new window.Image();
    element.alt = '';
    element.src = source;
    host.append(element);
    return () => {
      element.remove();
      URL.revokeObjectURL(source);
    };
  }, [image]);
  return (
    <span className="library-thumbnail" aria-hidden="true" ref={picture}>
      {!image && <Image size={18} />}
    </span>
  );
}

function ConfirmLookAction({
  action,
  busy,
  ready,
  onCancel,
  onConfirm,
}: {
  action: Action;
  busy: boolean;
  ready: boolean;
  onCancel: () => void;
  onConfirm: (title: string) => void;
}) {
  const focus = useRef<HTMLInputElement | HTMLButtonElement | null>(null);
  const [title, setTitle] = useState(action.look.title);
  useEffect(() => {
    focus.current?.focus({ preventScroll: true });
  }, []);
  const renaming = action.kind === 'rename',
    opening = action.kind === 'open';
  return (
    <form
      className="library-confirm"
      onSubmit={event => {
        event.preventDefault();
        onConfirm(title);
      }}
    >
      {renaming ? (
        <label>
          Nouveau titre
          <input
            ref={node => {
              focus.current = node;
            }}
            required
            maxLength={140}
            value={title}
            disabled={busy}
            onChange={event => setTitle(event.currentTarget.value)}
          />
        </label>
      ) : (
        <>
          <h3>
            {opening ? 'Ouvrir' : 'Supprimer'} «{' '}
            {action.look.id === RECOVERY_ID ? 'Brouillon automatique' : action.look.title} » ?
          </h3>
          <p>
            {opening
              ? 'Cette action remplace l’étude affichée. Ajoutez-la à la galerie pour en garder une copie.'
              : 'La suppression de cette copie locale est définitive.'}
          </p>
        </>
      )}
      <div className="library-confirm-actions">
        <button
          type="button"
          ref={node => {
            if (!renaming) focus.current = node;
          }}
          className="secondary-button"
          disabled={busy}
          onClick={onCancel}
        >
          Annuler
        </button>
        <button
          type="submit"
          className={action.kind === 'delete' ? 'danger-button' : 'primary-button'}
          disabled={busy || (opening && !ready)}
        >
          {opening ? 'Ouvrir le look' : renaming ? 'Enregistrer le titre' : 'Supprimer'}
        </button>
      </div>
    </form>
  );
}

export default function LookLibrary({
  studio,
  ready,
  onClose,
  onOpened,
}: {
  studio: RefObject<Studio | null>;
  ready: boolean;
  onClose: () => void;
  onOpened: (look: MakeupLook) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rowOpener = useRef<HTMLButtonElement | null>(null);
  const [looks, setLooks] = useState<LibraryLook[] | null>(null);
  const [title, setTitle] = useState(() => studio.current?.projectTitle() ?? 'Étude de maquillage');
  const [action, setAction] = useState<Action | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!dialog.current?.open) dialog.current?.showModal();
    void listLibraryLooks().then(
      rows => {
        if (!cancelled) setLooks(rows);
      },
      error => {
        if (!cancelled) {
          setLooks([]);
          setStatus(String(error instanceof Error ? error.message : error));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const cancel = () => {
    setAction(null);
    requestAnimationFrame(() => rowOpener.current?.focus({ preventScroll: true }));
  };
  const change = async (work: () => Promise<string | undefined>) => {
    setBusy(true);
    setStatus('');
    try {
      const result = await work();
      if (result) {
        setLooks(await listLibraryLooks());
        setStatus(result);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void change(async () => {
      const instance = studio.current,
        name = libraryTitle(title);
      if (!instance) throw new Error('Le studio est encore en préparation.');
      const { project, thumbnail } = await instance.captureLibraryProject();
      project.look.title = name;
      const [bytes, preview] = await Promise.all([
        encodeStudyInWorker(project),
        thumbnail ? encodeLookPNG(thumbnail).catch(() => undefined) : undefined,
      ]);
      await saveLibraryLook(name, bytes, preview);
      return `« ${name} » est dans Mes looks.`;
    });
  };
  const execute = (name: string) => {
    if (!action) return;
    void change(async () => {
      const { kind, look } = action;
      if (kind === 'rename') {
        if (!(await renameLibraryLook(look.id, name))) throw new Error('Ce look n’est plus disponible.');
        cancel();
        return 'Titre enregistré.';
      }
      if (kind === 'delete') {
        if (!(await deleteLibraryLook(look))) throw new Error('La sélection a changé dans un autre onglet.');
        setAction(null);
        return 'Look supprimé de la galerie.';
      }
      const instance = studio.current;
      if (!instance?.canMutate()) throw new Error(instance?.refusal() ?? 'Le studio est indisponible.');
      await instance.withProjectIO(async () => {
        const bytes = await readLibraryLook(look);
        if (!bytes) throw new Error('La sélection a changé dans un autre onglet. Fermez puis rouvrez la galerie.');
        const { decodeProject } = await import('../../../packages/project-io/src/archive');
        const project = await decodeProject(new Uint8Array(bytes));
        project.look.title = libraryTitle(look.title);
        await instance.loadProject(project);
        onOpened(project.look);
      });
      dialog.current?.close();
      return undefined;
    });
  };
  const start = (event: MouseEvent<HTMLButtonElement>, kind: Action['kind'], look: LibraryLook) => {
    rowOpener.current = event.currentTarget;
    setAction({ kind, look });
    setStatus('');
  };
  const recovery = looks?.find(look => look.id === RECOVERY_ID);
  const saved = looks?.filter(look => look.id !== RECOVERY_ID) ?? [];
  return (
    <dialog
      ref={dialog}
      className="look-library"
      aria-labelledby="library-title"
      aria-busy={busy || undefined}
      onClose={onClose}
      onCancel={event => {
        if (busy) event.preventDefault();
      }}
      onKeyDown={event => event.stopPropagation()}
    >
      <header className="reset-heading">
        <h2 id="library-title">Mes looks</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Fermer Mes looks"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div hidden={!!action}>
        <form className="library-save" onSubmit={save}>
          <label>
            Titre de la copie
            <input
              required
              maxLength={140}
              value={title}
              onChange={event => setTitle(event.currentTarget.value)}
              disabled={busy}
            />
          </label>
          <button type="submit" className="primary-button" disabled={busy || !ready || !title.trim()}>
            Ajouter le look ouvert
          </button>
        </form>
        {recovery && (
          <article className="library-draft">
            <div>
              <h3>Brouillon automatique</h3>
              <p>
                {recovery.title} · {dateFormat.format(recovery.savedAt)}
              </p>
            </div>
            <button
              type="button"
              className="secondary-button"
              disabled={busy || !ready}
              onClick={event => start(event, 'open', recovery)}
            >
              Reprendre
            </button>
            <button
              type="button"
              className="icon-button"
              disabled={busy}
              aria-label="Supprimer le brouillon"
              onClick={event => start(event, 'delete', recovery)}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </article>
        )}
        {looks === null ? (
          <p className="library-message" role="status">
            Chargement de la galerie…
          </p>
        ) : saved.length === 0 ? (
          <p className="library-message">Les looks ajoutés seront disponibles ici sur ce navigateur.</p>
        ) : (
          <ul className="library-list">
            {saved.map(look => (
              <li key={look.id}>
                <Thumbnail image={look.thumbnail} />
                <button
                  type="button"
                  className="library-open"
                  disabled={busy || !ready}
                  aria-label={`Ouvrir ${look.title}`}
                  onClick={event => start(event, 'open', look)}
                >
                  <strong>{look.title}</strong>
                  <small>{dateFormat.format(look.savedAt)}</small>
                  {look.lineage && <small className="library-lineage">{lineageText(look, saved)}</small>}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={busy}
                  aria-label={`Renommer ${look.title}`}
                  title="Renommer"
                  onClick={event => start(event, 'rename', look)}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={busy}
                  aria-label={`Dupliquer ${look.title}`}
                  title="Dupliquer"
                  onClick={() => {
                    void change(async () => {
                      if (!(await duplicateLibraryLook(look))) throw new Error('Ce look n’est plus disponible.');
                      return 'Copie ajoutée.';
                    });
                  }}
                >
                  <Copy size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={busy}
                  aria-label={`Supprimer ${look.title}`}
                  title="Supprimer"
                  onClick={event => start(event, 'delete', look)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {action && <ConfirmLookAction action={action} busy={busy} ready={ready} onCancel={cancel} onConfirm={execute} />}
      <p className="library-message" role="status">
        {busy ? 'Opération en cours…' : status}
      </p>
    </dialog>
  );
}
