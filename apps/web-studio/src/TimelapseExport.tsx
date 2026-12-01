import { useEffect, useRef, useState } from 'react';
import type { Studio } from './studio';
import type { RenderTimelapse } from './timelapse-render';

interface Props {
  studio: Studio;
  finish: (file?: Blob) => void;
}
export default function TimelapseExport({ studio, finish }: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    task = useRef<AbortController | null>(null);
  const [message, setMessage] = useState('Préparation du portrait…'),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    return () => task.current?.abort();
  }, []);
  const close = () => {
    task.current?.abort();
    finish();
  };
  const start = async (frame: HTMLIFrameElement) => {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    try {
      const render = (frame.contentWindow as (Window & { renderMakeupTimelapse?: RenderTimelapse }) | null)
        ?.renderMakeupTimelapse;
      if (!render) throw new Error('Le moteur vidéo n’a pas pu être chargé.');
      const source = await studio.captureTimelapseSource();
      controller.signal.throwIfAborted();
      const file = await render(source, controller.signal, text => {
        if (!controller.signal.aborted) setMessage(text);
      });
      if (!controller.signal.aborted) finish(file);
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(error instanceof Error ? error.message : String(error));
        setFailed(true);
      }
    }
  };
  const query = new URLSearchParams();
  const current = new URLSearchParams(location.search);
  for (const key of ['backend', 'paint']) {
    const value = current.get(key);
    if (value) query.set(key, value);
  }
  return (
    <dialog
      ref={dialog}
      className="reset-dialog"
      aria-labelledby="video-title"
      onCancel={event => {
        event.preventDefault();
        close();
      }}
      onKeyDown={event => event.stopPropagation()}
    >
      <h3 id="video-title">Timelapse du maquillage</h3>
      {!failed && (
        <iframe
          src={`/timelapse.html?${query}`}
          title="Aperçu vidéo du portrait"
          tabIndex={-1}
          inert
          style={{ display: 'block', border: 0, width: 'min(100%, 32vh, 288px)', aspectRatio: '4 / 5', margin: 'auto' }}
          onLoad={event => {
            void start(event.currentTarget);
          }}
        />
      )}
      <p className="microcopy" role="status">
        {message}
      </p>
      <button className="secondary-button" onClick={close}>
        {failed ? 'Fermer' : 'Annuler l’export'}
      </button>
    </dialog>
  );
}
