import { useId, useRef } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import type { TryOnExportFormat } from './try-on-export';

const formats = {
  portrait: 'Enregistrer le maquillage',
  curtain: 'Enregistrer la comparaison',
  pair: 'Enregistrer côte à côte',
} satisfies Record<TryOnExportFormat, string>;

export function TryOnExportMenu({
  disabled = false,
  save,
}: {
  disabled?: boolean;
  save: (format: TryOnExportFormat) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button ref={trigger} type="button" className="secondary-button" popoverTarget={id} disabled={disabled}>
        <Download size={16} aria-hidden="true" />
        Exporter
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="export-options try-on-export-options"
        role="group"
        aria-label="Formats PNG"
      >
        {(Object.keys(formats) as TryOnExportFormat[]).map(format => (
          <button
            key={format}
            type="button"
            disabled={disabled}
            onClick={() => {
              save(format);
              menu.current?.hidePopover();
              trigger.current?.focus({ preventScroll: true });
            }}
          >
            {formats[format]}
          </button>
        ))}
      </div>
    </>
  );
}
