import { GitCompareArrows, History, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { MakeupLook } from '../../../packages/domain/src';
import { historyPoints, type HistoryPoint } from './history-points';
import type { Studio } from './studio';
import type { RenderThumbnails } from './timelapse-render';
import './look-variant.css';

/** Vignettes déjà rendues, par point (préfixe du journal) : rouvrir la frise ne les recalcule pas. Au plus 64. */
const rendered = new Map<string, string>();
const remember = (key: string, image: string) => {
  rendered.delete(key);
  rendered.set(key, image);
  while (rendered.size > 64) rendered.delete(rendered.keys().next().value!);
};

interface Props {
  studio: RefObject<Studio | null>;
  ready: boolean;
  /** Change dès que le journal change (gestes, annulations, teintes) : la frise se relit alors. */
  revision: string;
  onClose: () => void;
  onNotice: (message: string) => void;
  /** Essayer une variante depuis un point (OP-08) : l'état actuel est d'abord gardé comme original. */
  onVariant?: (point: { count: number; label: string }) => void;
}

/**
 * Historique visuel (lot 6) : frise des gestes regroupés par étape du parcours, avec une vignette de l'étude à la fin de
 * chaque étape. Les vignettes sont rendues par la scène séparée du timelapse (même origine, chargée à la demande) : ni la
 * pose ni les champs de l'atelier n'avancent. Choisir un point revient à plusieurs annulations regroupées, qu'un seul
 * Rétablir rend. Panneau non modal : l'atelier reste utilisable pendant le rendu des vignettes.
 */
export default function HistoryTimeline({ studio, ready, revision, onClose, onNotice, onVariant }: Props) {
  const panel = useRef<HTMLElement>(null),
    frame = useRef<HTMLIFrameElement>(null);
  const [look, setLook] = useState<MakeupLook | null>(null);
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, string>>(() => new Map(rendered));
  const [frameReady, setFrameReady] = useState(false),
    [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Préparation des vignettes…'),
    [pass, setPass] = useState(0);
  const running = useRef<AbortController | null>(null);

  // Relit le journal à chaque changement d'historique, sans copier l'étude à chaque image.
  useEffect(() => {
    setLook(studio.current?.exportLook() ?? null);
  }, [studio, revision]);
  const points = useMemo(() => (look ? historyPoints(look) : []), [look]);
  const current = points.at(-1);

  // À l'ouverture, le focus va au point actuel, en fin de frise ; sans geste, au panneau.
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !look) return;
    focused.current = true;
    const here = panel.current?.querySelector<HTMLElement>('[aria-current="step"]');
    (here ?? panel.current?.querySelector<HTMLElement>('.close-button'))?.focus({ preventScroll: true });
    here?.scrollIntoView({ inline: 'end', block: 'nearest' });
  }, [look]);
  useEffect(() => () => running.current?.abort(), []);

  // Vignettes manquantes, rendues dans l'ordre ; une nouvelle passe reprend après chaque changement du journal.
  const missing = points.filter(point => !thumbs.has(point.key));
  const missingKey = missing.map(point => point.key).join(',');
  useEffect(() => {
    if (!frameReady || !missing.length || running.current || !ready) return;
    const render = (frame.current?.contentWindow as (Window & { renderMakeupThumbnails?: RenderThumbnails }) | null)
      ?.renderMakeupThumbnails;
    const instance = studio.current;
    if (!render || !instance) {
      setStatus('Les vignettes ne peuvent pas être rendues ici.');
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    void (async () => {
      try {
        const source = await instance.captureTimelapseSource();
        controller.signal.throwIfAborted();
        const wanted = historyPoints(source.project.look).filter(point => !thumbs.has(point.key));
        const byCount = new Map(wanted.map(point => [point.count, point.key]));
        setStatus(`Rendu de ${wanted.length} vignette${wanted.length > 1 ? 's' : ''}…`);
        await render(
          source,
          wanted.map(point => point.count),
          controller.signal,
          (count, image) => {
            const key = byCount.get(count);
            if (key) {
              remember(key, image);
              setThumbs(previous => new Map(previous).set(key, image));
            }
          },
        );
        setStatus('Vignettes à jour.');
        if (!controller.signal.aborted) setPass(value => value + 1);
      } catch (error) {
        if (!controller.signal.aborted)
          setStatus(`Vignettes indisponibles : ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        if (running.current === controller) running.current = null;
      }
    })();
    // `missingKey` résume `missing` ; la passe en cours garde son propre instantané du journal, `pass` relance la suivante.
  }, [frameReady, missingKey, ready, studio, pass]);

  const rewind = async (point: HistoryPoint) => {
    const instance = studio.current;
    if (!instance || busy) return;
    setBusy(true);
    try {
      const removed = await instance.rewindTo(point.count);
      onNotice(
        removed
          ? `Retour ${point.count ? `après ${point.label}` : 'au visage nu'} : ${removed} action${removed > 1 ? 's' : ''} annulée${removed > 1 ? 's' : ''}. Rétablir les rend en une fois.`
          : 'Vous êtes déjà à ce point de l’historique.',
      );
    } catch (error) {
      onNotice(`Retour impossible. ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const query = new URLSearchParams(),
    search = new URLSearchParams(location.search);
  for (const key of ['backend', 'paint']) {
    const value = search.get(key);
    if (value) query.set(key, value);
  }
  return (
    <section
      ref={panel}
      id="history-timeline"
      className="history-timeline"
      aria-labelledby="history-title"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header>
        <h2 id="history-title">
          <History size={14} aria-hidden="true" />
          Historique
        </h2>
        <p className="microcopy" role="status">
          {status}
        </p>
        <button type="button" className="close-button" aria-label="Fermer l’historique" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      {points.length <= 1 ? (
        <p className="microcopy history-empty">
          Aucun geste pour l’instant : la frise se remplit à mesure que vous maquillez.
        </p>
      ) : (
        <ol className="history-points">
          {points.map(point => {
            const here = point === current,
              image = thumbs.get(point.key);
            return (
              <li key={point.key}>
                {/* aria-disabled plutôt que disabled : le rendu des vignettes verrouille brièvement l'étude, le focus doit rester. */}
                <button
                  type="button"
                  aria-disabled={!ready || busy}
                  aria-current={here ? 'step' : undefined}
                  aria-label={
                    here
                      ? `${point.label}, état actuel (${point.count} geste${point.count > 1 ? 's' : ''})`
                      : `Revenir ${point.count ? `après ${point.label}` : 'au visage nu'} (${point.count} geste${point.count > 1 ? 's' : ''})`
                  }
                  onClick={() => {
                    if (here) onNotice('Vous êtes à ce point de l’historique.');
                    else if (!ready || busy) onNotice('L’atelier est occupé : réessayez dans un instant.');
                    else void rewind(point);
                  }}
                >
                  <span className="history-thumb">
                    {image ? (
                      <img src={image} alt="" width={96} height={120} />
                    ) : (
                      <span className="history-thumb-pending" aria-hidden="true" />
                    )}
                  </span>
                  <strong>{point.label}</strong>
                  <small>{point.detail}</small>
                  {!here && <RotateCcw size={12} aria-hidden="true" className="history-return" />}
                </button>
                {!here && onVariant && (
                  <button
                    type="button"
                    className="history-variant"
                    aria-disabled={!ready || busy}
                    aria-label={`Essayer une variante ${point.count ? `après ${point.label}` : 'depuis le visage nu'} (l’état actuel est gardé comme original)`}
                    title="Variante depuis ce point"
                    onClick={() => {
                      if (!ready || busy) onNotice('L’atelier est occupé : réessayez dans un instant.');
                      else onVariant({ count: point.count, label: point.label });
                    }}
                  >
                    <GitCompareArrows size={14} aria-hidden="true" />
                    Variante
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <iframe
        ref={frame}
        className="history-frame"
        src={`/timelapse.html?${query}`}
        title="Rendu des vignettes de l’historique"
        tabIndex={-1}
        aria-hidden="true"
        inert
        onLoad={() => setFrameReady(true)}
      />
    </section>
  );
}
