import { useEffect, useRef } from 'react';
import { AlertTriangle, FileArchive, X } from 'lucide-react';
import type { ImportInspection } from './import-summary';

interface Props {
  inspection: ImportInspection;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mio`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} Kio`;
  return `${bytes} o`;
}

/**
 * C08 · Dialogue modal de résumé avant import (`import-preview-v1`).
 * Un fichier refusé ou annulé laisse l'étude, l'historique et le brouillon intacts.
 */
export default function ImportPreviewDialog({ inspection, busy, onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const safeFocus = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    safeFocus.current?.focus({ preventScroll: true });
  }, []);

  const finish = () => {
    (opener.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    onClose();
  };

  const close = () => {
    if (busy) return;
    const element = dialog.current;
    if (element?.open) element.close();
    else finish();
  };

  const refused = !inspection.ok || !inspection.canImport;
  const refusalReason = !inspection.ok ? inspection.error : !inspection.canImport ? inspection.incompatibility : null;

  return (
    <dialog
      ref={dialog}
      className="tutorial-dialog import-preview-dialog"
      aria-labelledby="import-preview-title"
      onCancel={event => {
        if (busy) {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        close();
      }}
      onClose={finish}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="import-preview-head">
        <h3 id="import-preview-title">
          {refused ? <AlertTriangle size={18} aria-hidden="true" /> : <FileArchive size={18} aria-hidden="true" />}
          {refused ? 'Import refusé' : 'Importer ce projet ?'}
        </h3>
        <button type="button" className="icon-button" aria-label="Fermer" disabled={busy} onClick={close}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      {refused ? (
        <div className="import-preview-refusal" role="alert">
          <p>{refusalReason}</p>
          <p className="microcopy">L’étude affichée, son historique et son brouillon restent intacts.</p>
        </div>
      ) : (
        <>
          <dl className="import-preview-summary">
            <dt>Fichier</dt>
            <dd>
              {inspection.summary.fileName} ({formatBytes(inspection.summary.fileBytes)})
            </dd>
            <dt>Format</dt>
            <dd>{inspection.summary.format}</dd>
            <dt>Titre du look</dt>
            <dd>{inspection.summary.title}</dd>
            <dt>Version</dt>
            <dd>v{inspection.summary.schemaVersion}</dd>
            <dt>Gestes</dt>
            <dd>{inspection.summary.strokeCount}</dd>
            <dt>Produits / Calques</dt>
            <dd>
              {inspection.summary.productCount} / {inspection.summary.layerCount}
            </dd>
            <dt>Champs exacts</dt>
            <dd>{inspection.summary.hasCheckpoint ? 'Oui (sans rejeu)' : 'Non (rejeu des gestes)'}</dd>
            <dt>Visage personnalisé</dt>
            <dd>{inspection.summary.hasFaceProfile ? 'Oui' : 'Non'}</dd>
          </dl>
          {inspection.summary.warnings.length > 0 && (
            <ul className="import-preview-warnings" aria-label="Avertissements avant import">
              {inspection.summary.warnings.map(warning => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="import-preview-actions">
        <button ref={safeFocus} type="button" className="secondary-button" disabled={busy} onClick={close}>
          {refused ? 'Fermer' : 'Annuler'}
        </button>
        {!refused && (
          <button type="button" className="primary-button" disabled={busy} onClick={onConfirm}>
            {busy ? 'Import en cours…' : 'Importer ce projet'}
          </button>
        )}
      </div>
    </dialog>
  );
}
