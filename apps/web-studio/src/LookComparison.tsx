import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { ComparisonCurtain } from './ComparisonCurtain';
import './look-variant.css';
import type { LookImagePair } from './look-images';

export type ComparisonState =
  | { phase: 'loading' }
  | { phase: 'ready'; images: LookImagePair }
  | { phase: 'error'; message: string };

function ComparisonImage({ image, before = false }: { image: HTMLCanvasElement; before?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    host.current?.append(image);
    return () => image.remove();
  }, [image]);
  return (
    <div className={before ? 'comparison-image comparison-before' : 'comparison-image'} aria-hidden="true" ref={host} />
  );
}

export function LookComparison({
  state,
  onClose,
  title = 'Comparer avant et après',
  labels = ['Avant', 'Après'],
}: {
  state: ComparisonState;
  onClose: () => void;
  title?: string;
  /** Côté gauche (image `before`), côté droit (image `after`). */
  labels?: readonly [string, string];
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    slider = useRef<HTMLInputElement>(null),
    close = useRef<HTMLButtonElement>(null);
  const [split, setSplit] = useState(50);
  // Bascule instantanée (F08) : tout l'un, puis tout l'autre, au même cadrage.
  const toggle = () => setSplit(value => (value < 50 ? 100 : 0));
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (state.phase === 'ready' && document.activeElement === close.current)
      slider.current?.focus({ preventScroll: true });
  }, [state.phase]);
  return (
    <dialog
      ref={dialog}
      className="comparison-dialog"
      aria-labelledby="comparison-title"
      onClose={onClose}
      onKeyDown={event => {
        event.stopPropagation();
        if (
          state.phase === 'ready' &&
          event.key.toLowerCase() === 'b' &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey
        ) {
          event.preventDefault();
          toggle();
        }
      }}
    >
      <header className="reset-heading">
        <h3 id="comparison-title">{title}</h3>
        <button
          ref={close}
          type="button"
          className="icon-button"
          aria-label="Fermer la comparaison"
          onClick={() => dialog.current?.close()}
        >
          <X size={17} aria-hidden="true" />
        </button>
      </header>
      {state.phase === 'loading' && (
        <p className="comparison-message" role="status">
          Capture des deux vues…
        </p>
      )}
      {state.phase === 'error' && (
        <p className="comparison-message" role="alert">
          {state.message}
        </p>
      )}
      {state.phase === 'ready' && (
        <div className="comparison-viewport">
          <ComparisonImage image={state.images.after} />
          <ComparisonCurtain slider={slider} labels={labels} position={{ value: split, onChange: setSplit }}>
            <ComparisonImage image={state.images.before} before />
          </ComparisonCurtain>
        </div>
      )}
      {state.phase === 'ready' && (
        <div className="comparison-actions">
          <button type="button" className="secondary-button" aria-keyshortcuts="B" onClick={toggle}>
            <ArrowLeftRight size={16} aria-hidden="true" />
            {split < 50 ? `Voir tout « ${labels[0]} »` : `Voir tout « ${labels[1]} »`}
            <kbd>B</kbd>
          </button>
        </div>
      )}
    </dialog>
  );
}
export default LookComparison;
