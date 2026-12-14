import './draft-indicator.css';
import type { DraftStatus } from './study-recovery';

const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const DETAIL = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Libellé court et détail de l'état du brouillon (`draft-status-v1`) ; null quand il n'y a rien à dire. */
export function draftLabel(status: DraftStatus): { text: string; detail: string } | null {
  const last = status.savedAt === null ? null : `Dernier brouillon : état de ${DETAIL.format(status.savedAt)}.`;
  switch (status.state) {
    case 'idle':
      return last
        ? { text: `Brouillon à ${TIME.format(status.savedAt!)}`, detail: `${last} Il se rouvre depuis Mes looks.` }
        : null;
    case 'pending':
      return {
        text: 'Modifications en attente',
        detail: last ?? 'Le brouillon s’écrit après deux secondes sans geste.',
      };
    case 'saving':
      return { text: 'Enregistrement du brouillon…', detail: last ?? 'Première écriture du brouillon.' };
    case 'failed':
      return {
        text: 'Brouillon non enregistré',
        detail: `${status.error ?? 'L’écriture a échoué.'} ${last ?? 'Aucun brouillon de cette séance.'} Exportez le projet pour le garder.`,
      };
    case 'conflict':
      return {
        text: 'Brouillon plus récent ailleurs',
        detail: 'Un autre onglet a enregistré un brouillon plus récent. Celui-ci ne l’a pas remplacé.',
      };
    case 'interrupted':
      return last
        ? {
            text: `Dernier brouillon à ${TIME.format(status.savedAt!)}`,
            detail: `Le rendu est interrompu. ${last}${status.unsaved ? ' Les gestes suivants n’y sont pas.' : ''}`,
          }
        : {
            text: status.unsaved ? 'Aucun brouillon de cette séance' : 'Étude inchangée',
            detail: status.unsaved
              ? 'Le rendu est interrompu avant le premier brouillon de cette séance.'
              : 'Le rendu est interrompu ; l’étude n’a pas changé depuis son ouverture.',
          };
  }
}

export function DraftIndicator({
  status,
  onRetry,
  onExport,
}: {
  status: DraftStatus;
  onRetry: () => void;
  onExport: () => void;
}) {
  const label = draftLabel(status);
  if (!label) return null;
  const failure = status.state === 'failed' || status.state === 'conflict';
  return (
    <div className="draft-status" data-state={status.state} title={label.detail}>
      {failure ? (
        <span role="status">
          {label.text}
          <span className="sr-only"> {label.detail}</span>
        </span>
      ) : (
        <span>{label.text}</span>
      )}
      {failure && (
        <>
          <button type="button" onClick={onRetry}>
            {status.state === 'conflict' ? 'Remplacer' : 'Réessayer'}
          </button>
          <button type="button" onClick={onExport}>
            Exporter .makeup
          </button>
        </>
      )}
    </div>
  );
}
