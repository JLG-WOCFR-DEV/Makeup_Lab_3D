import { AlertTriangle } from 'lucide-react';
import type { StrokeBudgetStatus } from './stroke-budget';

export default function StrokeBudgetBanner({
  status,
  busy,
  onExport,
  onSaveCopy,
  onDismiss,
}: {
  status: StrokeBudgetStatus;
  busy: boolean;
  onExport: () => void;
  onSaveCopy: () => void;
  onDismiss?: () => void;
}) {
  return (
    <aside
      className="stroke-budget-banner glass-island"
      data-level={status.level}
      role={status.blocking ? 'alert' : 'status'}
      aria-live={status.blocking ? 'assertive' : 'polite'}
    >
      <div className="stroke-budget-copy">
        <strong>
          <AlertTriangle size={16} aria-hidden="true" />
          {status.title}
        </strong>
        <p>{status.detail}</p>
      </div>
      <div className="stroke-budget-actions">
        <button type="button" disabled={busy} onClick={onExport}>
          Exporter .makeup
        </button>
        <button type="button" disabled={busy} onClick={onSaveCopy}>
          Copie dans Mes looks
        </button>
        {!status.blocking && onDismiss && (
          <button type="button" className="stroke-budget-dismiss" onClick={onDismiss}>
            Masquer
          </button>
        )}
      </div>
    </aside>
  );
}
