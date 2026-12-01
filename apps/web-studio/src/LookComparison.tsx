import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronsLeftRight, X } from 'lucide-react';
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

export function LookComparison({ state, onClose }: { state: ComparisonState; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    slider = useRef<HTMLInputElement>(null),
    close = useRef<HTMLButtonElement>(null);
  const [split, setSplit] = useState(50);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (state.phase === 'ready' && document.activeElement === close.current)
      slider.current?.focus({ preventScroll: true });
  }, [state.phase]);
  const atEdge = split === 0 || split === 100;
  const position = `calc(${split}% - ${split * 0.44}px + 22px)`;
  return (
    <dialog
      ref={dialog}
      className="comparison-dialog"
      aria-labelledby="comparison-title"
      onClose={onClose}
      onKeyDown={event => event.stopPropagation()}
    >
      <header className="reset-heading">
        <h3 id="comparison-title">Comparer avant et après</h3>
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
        <div
          className="comparison-viewport"
          style={{ '--handle': position, '--split': atEdge ? `${split}%` : position } as CSSProperties}
        >
          <ComparisonImage image={state.images.after} />
          <ComparisonImage image={state.images.before} before />
          <div className="comparison-labels" aria-hidden="true">
            <span>Avant</span>
            <span>Après</span>
          </div>
          {!atEdge && <div className="comparison-divider" aria-hidden="true" />}
          <input
            ref={slider}
            className="comparison-slider"
            type="range"
            min={0}
            max={100}
            value={split}
            aria-label="Position du rideau"
            aria-valuetext={`${split} % avant, ${100 - split} % après`}
            onChange={event => setSplit(event.currentTarget.valueAsNumber)}
          />
          <ChevronsLeftRight className="comparison-handle-mark" size={20} aria-hidden="true" />
        </div>
      )}
    </dialog>
  );
}
