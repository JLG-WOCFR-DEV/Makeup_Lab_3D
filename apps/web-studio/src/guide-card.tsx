import { useEffect, useRef, useState, type RefObject } from 'react';

/** Carte d'un guide : prend le focus, le rend à la fermeture, se ferme avec Échap. Rend la scène qui la contient. */
export function useGuideCard(
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
  onShown?: (shown: boolean) => void,
) {
  const [host, setHost] = useState<HTMLElement | null>(null),
    close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    onShown?.(true);
    return () => onShown?.(false);
  }, [onShown]);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setHost(panel.current?.parentElement ?? null);
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [panel]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open], :popover-open')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);
  return host;
}

/** Point tenu sur la peau : glisser, ou flèches du clavier. `heldRef` dit au guide qu'un point est en main. */
export function GuideHandle({
  name,
  side,
  label,
  heldRef,
  place,
  onDrag,
  onArrow,
}: {
  name: string;
  side?: string;
  label: string;
  heldRef?: RefObject<boolean>;
  place: (element: HTMLButtonElement | null) => void;
  onDrag: (x: number, y: number) => void;
  /** Vrai si la flèche a réglé quelque chose. */
  onArrow: (key: string) => boolean;
}) {
  const grab = useRef<{ x: number; y: number } | null>(null);
  return (
    <button
      type="button"
      className="liner-guide-handle"
      data-handle={name}
      data-side={side}
      ref={place}
      aria-label={`${label}. Flèches pour régler.`}
      onPointerDown={event => {
        if (event.button) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        const box = event.currentTarget.getBoundingClientRect();
        grab.current = {
          x: event.clientX - box.left - box.width / 2,
          y: event.clientY - box.top - box.height / 2,
        };
        if (heldRef) heldRef.current = true;
      }}
      onPointerMove={event => {
        if (grab.current && event.currentTarget.hasPointerCapture(event.pointerId))
          onDrag(event.clientX - grab.current.x, event.clientY - grab.current.y);
      }}
      onLostPointerCapture={() => {
        grab.current = null;
        if (heldRef) heldRef.current = false;
      }}
      onKeyDown={event => {
        if (event.key.startsWith('Arrow') && onArrow(event.key)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    />
  );
}
