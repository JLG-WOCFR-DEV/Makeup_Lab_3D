import { useEffect, useRef, useState, type RefObject } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { decodeProject } from '../../../packages/project-io/src/archive';
import { encodeLookPNG } from './look-images';
import { saveLibraryLook } from './look-library-storage';
import { readLocalProject, removeLocalProject } from './project-storage';
import { clearSettings, resetToDefaults } from './reset-defaults';
import type { Studio } from './studio';
import { encodeStudyInWorker } from './study-encoding';

/** Étude d'« Enregistrer ». Illisible, elle reste en place : mieux vaut une étude de trop qu'une étude perdue. */
async function savedStudy() {
  try {
    const bytes = await readLocalProject();
    return bytes && { bytes, project: await decodeProject(bytes) };
  } catch {
    return null;
  }
}

/** Confirmation de « Réinitialiser par défaut » (`reset-defaults-v1`). Le studio se recharge une fois tout rangé. */
export default function ResetDefaultsDialog({
  studio,
  onClose,
}: {
  studio: RefObject<Studio | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    keep = useRef<HTMLButtonElement>(null),
    opener = useRef<Element | null>(null);
  const [busy, setBusy] = useState(false),
    [failure, setFailure] = useState('');
  // Comme ResetDialog : pas de close() au nettoyage (StrictMode), et le choix sûr reçoit le focus.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    keep.current?.focus();
  }, []);
  const finish = () => {
    (opener.current as HTMLElement | null)?.focus?.();
    onClose();
  };
  const close = () => {
    if (!busy) dialog.current?.close();
  };
  const confirm = async () => {
    const instance = studio.current;
    if (!instance || busy) return;
    setBusy(true);
    setFailure('');
    try {
      await resetToDefaults({
        capture: () => instance.captureLibraryProject(),
        saved: savedStudy,
        shelve: async (title, project, bytes, thumbnail) =>
          saveLibraryLook(
            title,
            bytes ?? (await encodeStudyInWorker(project)),
            thumbnail && (await encodeLookPNG(thumbnail).catch(() => undefined)),
          ),
        removeSaved: removeLocalProject,
        storage: localStorage,
      });
      // Un réglage encore écrit pendant le départ de la page ne doit pas survivre.
      addEventListener('pagehide', () => clearSettings());
      location.reload();
    } catch (error) {
      setBusy(false);
      setFailure(
        `Rien n’a été réinitialisé. ${error instanceof Error ? error.message : String(error)} Réessayez, ou exportez d’abord votre look.`,
      );
    }
  };
  return (
    <dialog
      ref={dialog}
      className="reset-dialog"
      aria-labelledby="defaults-title"
      aria-describedby="defaults-text"
      aria-busy={busy}
      onClose={finish}
      onCancel={event => {
        if (busy) event.preventDefault();
      }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="reset-heading">
        <h3 id="defaults-title">Réinitialiser par défaut ?</h3>
        <button type="button" className="icon-button" aria-label="Fermer" disabled={busy} onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div id="defaults-text">
        <p>
          Le studio redevient <strong>comme à la première ouverture</strong> : visage, cheveux, sourcils, cils, bijoux,
          lumière, rendu, trousse, pinceaux et interface.
        </p>
        <p>
          Votre maquillage en cours est d’abord <strong>rangé dans Mes looks</strong>.
        </p>
        <p className="microcopy">
          Sont aussi gardés : Mes looks, les coiffures du salon, Mes pinceaux, les teintes favorites, le profil beauté
          et les records des défis. Les réglages, eux, ne pourront pas être retrouvés. La page se recharge.
        </p>
      </div>
      {failure && <p role="alert">{failure}</p>}
      <div className="reset-actions">
        <button ref={keep} type="button" className="secondary-button" disabled={busy} onClick={close}>
          Garder mes réglages
        </button>
        <button type="button" className="danger-button" disabled={busy} onClick={() => void confirm()}>
          <RotateCcw size={16} aria-hidden="true" />
          {busy ? 'Réinitialisation…' : 'Réinitialiser'}
        </button>
      </div>
    </dialog>
  );
}
