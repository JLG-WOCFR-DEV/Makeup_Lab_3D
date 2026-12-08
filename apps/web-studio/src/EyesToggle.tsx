import { Eye, EyeClosed, ScanEye } from 'lucide-react';
import type { ForcedEyes } from './face-motion';

/** Ordre du cycle : les paupières se travaillent yeux fermés, le liner se vérifie yeux ouverts. */
export const NEXT_FORCED_EYES: Record<ForcedEyes, ForcedEyes> = { auto: 'closed', closed: 'open', open: 'auto' };
export const FORCED_EYES_LABEL: Record<ForcedEyes, string> = {
  auto: 'selon l’étape',
  closed: 'toujours fermés',
  open: 'toujours ouverts',
};

/**
 * Yeux forcés partout dans l'app, au-dessus des poses d'étape. Un appui fait passer de « selon l'étape » à
 * « toujours fermés », puis « toujours ouverts ». Préférence hors look et hors projet.
 */
export function EyesToggle({
  eyes,
  onChange,
  disabled,
}: {
  eyes: ForcedEyes;
  onChange: (eyes: ForcedEyes) => void;
  disabled?: boolean;
}) {
  const label = `Yeux : ${FORCED_EYES_LABEL[eyes]}. Passer à « ${FORCED_EYES_LABEL[NEXT_FORCED_EYES[eyes]]} » (O)`;
  const Icon = eyes === 'closed' ? EyeClosed : eyes === 'open' ? Eye : ScanEye;
  return (
    <button
      type="button"
      className="icon-button eyes-toggle"
      title={label}
      aria-label={label}
      aria-keyshortcuts="O"
      aria-pressed={eyes !== 'auto'}
      data-eyes={eyes}
      onClick={() => onChange(NEXT_FORCED_EYES[eyes])}
      disabled={disabled}
    >
      <Icon size={18} />
    </button>
  );
}
