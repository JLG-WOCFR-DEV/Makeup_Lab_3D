import { useEffect, useEffectEvent, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { STYLE_REFERENCES } from './style-references';
import type { LookStyle } from './look-styles';

export function StyleReferenceDialog({ style, onClose }: { style: LookStyle; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    heading = useId();
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const previous = document.activeElement as HTMLElement | null;
    const keyboard = (event: KeyboardEvent) => {
      event.stopPropagation();
      // Un seul contrôle : Tab reste sur Fermer, sans passer à la barre du navigateur.
      if (event.key === 'Tab') {
        event.preventDefault();
        node.querySelector('button')?.focus();
      }
    };
    const backdrop = (event: MouseEvent) => {
      if (event.target === node) close();
    };
    node.addEventListener('keydown', keyboard);
    node.addEventListener('click', backdrop);
    node.showModal();
    return () => {
      node.removeEventListener('keydown', keyboard);
      node.removeEventListener('click', backdrop);
      node.close();
      previous?.focus({ preventScroll: true });
    };
  }, []);
  const reference = STYLE_REFERENCES[style.id]!;
  return (
    <dialog ref={dialog} className="style-reference-dialog" aria-labelledby={heading} onClose={onClose}>
      <div className="style-reference-content">
        <header>
          <h2 id={heading}>{style.label}</h2>
          <button type="button" autoFocus className="novice-help" aria-label="Fermer l’illustration" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <figure className="style-reference">
          <img src={reference.src} alt={reference.alt} width="864" height="648" />
          <figcaption>{reference.credit ?? 'Illustration de référence · générée par IA'}</figcaption>
        </figure>
        <p>{style.summary}</p>
      </div>
    </dialog>
  );
}
export default StyleReferenceDialog;
