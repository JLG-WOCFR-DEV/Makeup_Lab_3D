import { useEffect, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { ComparisonCurtain } from './ComparisonCurtain';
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
        <div className="comparison-viewport">
          <ComparisonImage image={state.images.after} />
          <ComparisonCurtain slider={slider}>
            <ComparisonImage image={state.images.before} before />
          </ComparisonCurtain>
        </div>
      )}
    </dialog>
  );
}
export default LookComparison;
