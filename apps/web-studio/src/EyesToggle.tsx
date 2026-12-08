import { Eye, EyeClosed, ScanEye, SquareDashed } from 'lucide-react';
import type { ZoneOutlineMode } from './zone-outlines';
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

const ZONES_LABEL: Record<ZoneOutlineMode, string> = {
  off: 'masquées',
  product: 'zones du produit en main',
  all: 'toutes les zones',
};
const NEXT_ZONES: Record<ZoneOutlineMode, ZoneOutlineMode> = { off: 'product', product: 'all', all: 'off' };

/**
 * Contours en pointillés des zones, accessibles quel que soit l'outil (zone-outlines-button-v1). Même préférence que
 * le réglage « Zones » : masquées → zones du produit en main → toutes les zones.
 */
export function ZonesToggle({
  mode,
  onCycle,
  disabled,
}: {
  mode: ZoneOutlineMode;
  onCycle: () => void;
  disabled?: boolean;
}) {
  const label = `Zones en pointillés : ${ZONES_LABEL[mode]}. Passer à « ${ZONES_LABEL[NEXT_ZONES[mode]]} »`;
  return (
    <button
      type="button"
      className="icon-button zones-toggle"
      title={label}
      aria-label={label}
      aria-pressed={mode !== 'off'}
      data-zones={mode}
      onClick={onCycle}
      disabled={disabled}
    >
      <SquareDashed size={18} />
      {mode === 'all' && <i aria-hidden="true">∗</i>}
    </button>
  );
}
