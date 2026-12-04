import { useEffect, useRef, useState } from 'react';
import type { Studio } from './studio';
import type { ReelExportOptions, RenderReel, RenderTimelapse } from './timelapse-render';

export default function TimelapseExport({
  studio,
  mode = 'timelapse',
  reelOptions,
  finish,
}: {
  studio: Studio;
  mode?: 'timelapse' | 'reel';
  reelOptions?: ReelExportOptions;
  finish: (file?: Blob) => void;
}) {
  const isReel = mode === 'reel',
    dialog = useRef<HTMLDialogElement>(null),
    task = useRef<AbortController | null>(null);
  const [message, setMessage] = useState(isReel ? 'Préparation du Reel 9:16…' : 'Préparation du portrait…'),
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
    const c = (task.current = new AbortController());
    try {
      const win = frame.contentWindow as
        | (Window & { renderMakeupTimelapse?: RenderTimelapse; renderMakeupReel?: RenderReel })
        | null;
      const fn = isReel ? win?.renderMakeupReel : win?.renderMakeupTimelapse;
      if (!fn) throw new Error('Le moteur vidéo n’a pas pu être chargé.');
      const source = await studio.captureTimelapseSource();
      c.signal.throwIfAborted();
      const report = (text: string) => {
        if (!c.signal.aborted) setMessage(text);
      };
      const file = isReel
        ? await (fn as RenderReel)(source, reelOptions ?? {}, c.signal, report)
        : await (fn as RenderTimelapse)(source, c.signal, report);
      if (!c.signal.aborted) finish(file);
    } catch (error) {
      if (!c.signal.aborted) {
        setMessage(error instanceof Error ? error.message : String(error));
        setFailed(true);
      }
    }
  };
  const query = new URLSearchParams(),
    current = new URLSearchParams(location.search);
  for (const key of ['backend', 'paint']) {
    const v = current.get(key);
    if (v) query.set(key, v);
  }
  return (
    <dialog
      ref={dialog}
      className="reset-dialog"
      aria-labelledby="video-title"
      onCancel={e => {
        e.preventDefault();
        close();
      }}
      onKeyDown={e => e.stopPropagation()}
    >
      <h3 id="video-title">{isReel ? 'Export Reel / Story 9:16' : 'Timelapse du maquillage'}</h3>
      {!failed && (
        <iframe
          src={`/timelapse.html?${query}`}
          title="Aperçu vidéo du portrait"
          tabIndex={-1}
          inert
          style={{
            display: 'block',
            border: 0,
            width: isReel ? 'min(100%, 24vh, 216px)' : 'min(100%, 32vh, 288px)',
            aspectRatio: isReel ? '9 / 16' : '4 / 5',
            margin: 'auto',
          }}
          onLoad={e => void start(e.currentTarget)}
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
