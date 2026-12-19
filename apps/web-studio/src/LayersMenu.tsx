import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Layers } from 'lucide-react';

/**
 * Bilan UX du 8 décembre (demande de l'utilisateur : « calques […] dans un menu en bas à gauche, et pas à chaque
 * fois ») : sur bureau, les calques quittent le tiroir de chaque étape de maquillage. Un bouton de la barre du bas à
 * gauche ouvre un panneau non modal juste au-dessus ; Échap ou un appui ailleurs le referme et rend le focus au
 * bouton. Le contenu (LayersPanel, mêmes gestionnaires) est fourni par App.
 */
export function LayersMenu({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ host: Element; left: number; bottom: number } | null>(null);
  useLayoutEffect(() => {
    const trigger = button.current,
      host = trigger?.closest('.app-shell');
    if (!open || !trigger || !host) return void setPlace(null);
    const box = trigger.getBoundingClientRect();
    setPlace({ host, left: Math.max(8, box.left - 6), bottom: Math.max(8, innerHeight - box.top + 10) });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (focus: boolean) => {
      setOpen(false);
      if (focus) button.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Un dialogue ouvert depuis un calque (effacement, popover d'actions) se ferme d'abord lui-même.
      if (document.querySelector('dialog[open], :popover-open')) return;
      e.preventDefault();
      e.stopPropagation();
      close(true);
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || panel.current?.contains(target) || button.current?.contains(target)) return;
      if (target.closest('dialog, [popover], .layer-preview')) return;
      close(false);
    };
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onDown, true);
    return () => {
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);
  const label = count ? `Calques · ${count}` : 'Calques';
  return (
    <>
      <button
        ref={button}
        type="button"
        className="tool-overlay-layers"
        aria-expanded={open}
        aria-controls={open ? 'layers-menu' : undefined}
        aria-label={label}
        title={open ? 'Fermer les calques' : 'Calques de maquillage : zones peintes, visibilité, opacité'}
        onClick={() => setOpen(value => !value)}
      >
        <Layers size={19} aria-hidden="true" />
        {count > 0 && <b aria-hidden="true">{count}</b>}
      </button>
      {open &&
        place &&
        createPortal(
          <div
            ref={panel}
            id="layers-menu"
            className="view-menu layers-menu"
            role="dialog"
            aria-label="Calques de maquillage"
            style={{ left: place.left, bottom: place.bottom }}
          >
            {children}
          </div>,
          place.host,
        )}
    </>
  );
}
