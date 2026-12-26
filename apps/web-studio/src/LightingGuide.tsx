import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Check, Columns2, Grid2X2, PanelsTopLeft, X } from 'lucide-react';
import { LIGHTING_PRESETS, lightingPreset, type LightingPreset, type LightSources } from './lighting';
import { LIGHTING_GUIDE } from './lighting-guide';
import type { CaptureLightingPreviews, LightingPortraits } from './lighting-previews';
import { LightingIllustration } from './LightingIllustration';
import { useLightingPreviews } from './useLightingPreviews';
import { LightingZoomControls, LightingZoomViewport } from './LightingZoom';
import { FULL_PORTRAIT } from './lighting-zoom';
import { LightingComparisonExport } from './LightingComparisonExport';
import { LightingGridExport } from './LightingGridExport';
import './lighting-guide.css';

interface Props {
  current: LightingPreset;
  capturePreviews: CaptureLightingPreviews;
  onChoose: (preset: LightingPreset) => void;
  onClose: () => void;
}

/** Portrait d'une seule source, ou de toutes sauf elle. Changer d'avis annule la demande en cours. */
function useSoloPreview(
  capture: CaptureLightingPreviews,
  preset: LightingPreset,
  sources: LightSources | null,
  revision: number,
) {
  const key = sources && `${preset} ${JSON.stringify(sources)} ${revision}`,
    [result, setResult] = useState<{ key: string; image?: string; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController(),
      { signal } = controller;
    void capture({
      signal,
      presets: [preset],
      sources: JSON.parse(key.slice(key.indexOf('{'), key.indexOf('}') + 1)) as LightSources,
      onPreview: (_, image) => {
        if (!signal.aborted) setResult({ key, image });
      },
    }).catch(() => {
      if (!signal.aborted) setResult({ key, failed: true });
    });
    return () => controller.abort();
  }, [capture, preset, key]);
  return result?.key === key ? { image: result?.image, failed: !!result?.failed } : { failed: false };
}

function LightingPortrait({
  preset,
  image,
  loading,
  compact = false,
}: {
  preset: LightingPreset;
  image?: string;
  loading: boolean;
  compact?: boolean;
}) {
  const [unavailable, setUnavailable] = useState(false);
  return unavailable || !image ? (
    <span className="lighting-portrait-unavailable">
      {compact ? '—' : loading ? 'Préparation de votre look…' : 'Aperçu indisponible'}
    </span>
  ) : (
    <img
      className="lighting-portrait"
      src={image}
      width="384"
      height="480"
      draggable={false}
      alt={compact ? '' : `Votre visage et votre maquillage sous l’éclairage « ${lightingPreset(preset).label} »`}
      decoding="async"
      onError={() => setUnavailable(true)}
    />
  );
}

export function LightingGuide({ current, capturePreviews, onChoose, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    titleId = useId();
  const compareButton = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState(current);
  const [view, setView] = useState<'grid' | 'scene' | 'pick' | 'compare'>('grid');
  const [pair, setPair] = useState<LightingPreset[]>([]);
  const { portraits, loading, error, revision, refresh } = useLightingPreviews(capturePreviews);
  const preset = lightingPreset(selected),
    guide = LIGHTING_GUIDE[selected];
  // Une source seule, ou retirée, le temps de comprendre ce qu'elle apporte. Le studio garde son éclairage.
  const [shown, setShown] = useState<{ preset: LightingPreset; sources: LightSources } | null>(null),
    sources = view === 'scene' && shown?.preset === selected ? shown.sources : null,
    solo = useSoloPreview(capturePreviews, selected, sources, revision);
  const toggleSource = (next: LightSources) =>
    setShown(JSON.stringify(sources) === JSON.stringify(next) ? null : { preset: selected, sources: next });
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (view === 'pick') compareButton.current?.focus();
  }, [view]);
  const close = () => dialog.current?.close();
  const apply = (id: LightingPreset) => {
    if (id !== current) onChoose(id);
    close();
  };
  const chooseCard = (id: LightingPreset) => {
    if (view !== 'pick') {
      setSelected(id);
      return;
    }
    setPair(previous =>
      previous.includes(id)
        ? previous.filter(value => value !== id)
        : previous.length < 2
          ? [...previous, id]
          : previous,
    );
  };

  return (
    <dialog
      ref={dialog}
      className="lighting-guide"
      data-view={view}
      aria-labelledby={titleId}
      onClose={onClose}
      onKeyDown={event => event.stopPropagation()}
    >
      <header className="lighting-guide-header">
        <div>
          <h2 id={titleId}>
            {view === 'compare'
              ? 'Votre look, deux éclairages'
              : `Votre look sous ${LIGHTING_PRESETS.length} éclairages`}
          </h2>
          <p>
            {view === 'pick'
              ? 'Sélectionnez deux cartes pour comparer le maquillage en grand.'
              : 'Comparez les ambiances, puis choisissez celle du studio.'}
          </p>
        </div>
        <button className="icon-button" onClick={close} aria-label="Fermer le guide des éclairages">
          <X size={19} />
        </button>
      </header>
      {view === 'compare' ? (
        <LightingComparison
          pair={pair}
          current={current}
          previews={portraits}
          capturePreviews={capturePreviews}
          onBack={() => setView('pick')}
          onApply={apply}
        />
      ) : (
        <>
          <div className="lighting-guide-toolbar">
            <div className="lighting-guide-views" role="group" aria-label="Affichage des éclairages">
              <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
                <Grid2X2 size={16} aria-hidden="true" /> Grille
              </button>
              <button type="button" aria-pressed={view === 'scene'} onClick={() => setView('scene')}>
                <PanelsTopLeft size={16} aria-hidden="true" /> Schémas
              </button>
              <button ref={compareButton} type="button" aria-pressed={view === 'pick'} onClick={() => setView('pick')}>
                <Columns2 size={16} aria-hidden="true" /> Comparer à deux
              </button>
            </div>
            <p className="lighting-reference-note" role="status">
              {error ||
                (loading
                  ? `Création des aperçus de votre look… ${Object.keys(portraits).length}/${LIGHTING_PRESETS.length}`
                  : 'Même look, même angle, même zoom.')}
            </p>
            <button
              className="secondary-button"
              type="button"
              disabled={loading}
              onClick={refresh}
              aria-label={error ? 'Réessayer les aperçus' : 'Actualiser les aperçus'}
            >
              {error ? 'Réessayer' : 'Actualiser'}
            </button>
            {view === 'grid' && (
              <LightingGridExport key={revision} portraits={portraits} disabled={loading || !!error} />
            )}
          </div>
          <div className="lighting-guide-body">
            <LightingChoices
              picking={view === 'pick'}
              pair={pair}
              selected={selected}
              current={current}
              portraits={portraits}
              loading={loading}
              revision={revision}
              onChoose={chooseCard}
            />
            {view === 'scene' && (
              <section className="lighting-guide-detail" aria-label="Scène illustrée">
                <h3>{preset.label}</h3>
                <div className="lighting-guide-visuals">
                  <figure>
                    <div className="lighting-guide-scene">
                      <LightingIllustration preset={preset} />
                    </div>
                    <figcaption>Disposition des sources</figcaption>
                  </figure>
                  <figure>
                    <div className="lighting-guide-portrait" aria-busy={loading && !portraits[selected]}>
                      <LightingPortrait
                        key={`${selected}-${revision}-${JSON.stringify(sources)}`}
                        preset={selected}
                        image={sources ? solo.image : portraits[selected]}
                        loading={sources ? !solo.failed : loading}
                      />
                    </div>
                    <figcaption role="status">
                      {!sources
                        ? 'Résultat sur votre look'
                        : 'alone' in sources
                          ? `Lumière ${sources.alone + 1} seule`
                          : `Sans la lumière ${sources.without + 1}`}
                    </figcaption>
                  </figure>
                </div>
                <ol className="lighting-source-list">
                  {guide.sources.map((source, i) => (
                    <li key={source.label}>
                      <span aria-hidden="true">{i + 1}</span>
                      <span className="lighting-source-text">
                        {source.label}
                        <small>Regardez {source.watch}.</small>
                      </span>
                      <span className="lighting-source-actions" role="group" aria-label={source.label}>
                        <button
                          type="button"
                          aria-pressed={!!sources && 'alone' in sources && sources.alone === i}
                          onClick={() => toggleSource({ alone: i })}
                        >
                          Seule
                        </button>
                        <button
                          type="button"
                          aria-pressed={!!sources && 'without' in sources && sources.without === i}
                          onClick={() => toggleSource({ without: i })}
                        >
                          Sans elle
                        </button>
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="lighting-guide-effect">
                  <h4>Sur le visage</h4>
                  <p>{guide.effect}</p>
                </div>
              </section>
            )}
          </div>
          <LightingSelectionFooter
            picking={view === 'pick'}
            pair={pair}
            selected={selected}
            current={current}
            loading={loading}
            onCompare={() => setView('compare')}
            onApply={apply}
          />
        </>
      )}
    </dialog>
  );
}

function LightingSelectionFooter({
  picking,
  pair,
  selected,
  current,
  loading,
  onCompare,
  onApply,
}: {
  picking: boolean;
  pair: readonly LightingPreset[];
  selected: LightingPreset;
  current: LightingPreset;
  loading: boolean;
  onCompare: () => void;
  onApply: (id: LightingPreset) => void;
}) {
  return (
    <footer className="lighting-guide-footer">
      {picking ? (
        <>
          <div role="status">
            <strong className="lighting-guide-selection">
              {pair.length}/2 éclairages sélectionnés
              {pair.length > 0 && ` · ${pair.map(id => lightingPreset(id).label).join(' / ')}`}
            </strong>
            <p>
              {pair.length === 2
                ? 'Cliquez sur une carte sélectionnée pour la retirer et changer de duo.'
                : 'Choisissez deux éclairages distincts dans la grille.'}
            </p>
          </div>
          <button className="primary-button" disabled={loading || pair.length !== 2} onClick={onCompare}>
            Comparer en grand
          </button>
        </>
      ) : (
        <>
          <div>
            <strong className="lighting-guide-selection">{lightingPreset(selected).label}</strong>
          </div>
          <button className="primary-button" disabled={loading} onClick={() => onApply(selected)}>
            {selected === current ? 'Garder cet éclairage' : 'Utiliser cet éclairage'}
          </button>
        </>
      )}
    </footer>
  );
}

function LightingChoices({
  picking,
  pair,
  selected,
  current,
  portraits,
  loading,
  revision,
  onChoose,
}: {
  picking: boolean;
  pair: readonly LightingPreset[];
  selected: LightingPreset;
  current: LightingPreset;
  portraits: LightingPortraits;
  loading: boolean;
  revision: number;
  onChoose: (id: LightingPreset) => void;
}) {
  return (
    <nav
      className="lighting-guide-list"
      aria-label={`Comparer les ${LIGHTING_PRESETS.length} éclairages sur votre look`}
    >
      {LIGHTING_PRESETS.map(item => (
        <button
          key={item.id}
          type="button"
          aria-label={item.label}
          aria-pressed={picking ? pair.includes(item.id) : selected === item.id}
          disabled={picking && pair.length === 2 && !pair.includes(item.id)}
          onClick={() => onChoose(item.id)}
        >
          {picking && (
            <span className="lighting-pair-marker" aria-hidden="true">
              {pair.includes(item.id) ? (pair.indexOf(item.id) === 0 ? 'A' : 'B') : '+'}
            </span>
          )}
          <span className="lighting-guide-thumb" aria-hidden="true">
            <LightingPortrait
              key={`${item.id}-${revision}`}
              preset={item.id}
              image={portraits[item.id]}
              loading={loading}
              compact
            />
          </span>
          <span className="lighting-guide-label">
            {item.label}
            {current === item.id && (
              <small>
                <Check size={11} aria-hidden="true" /> Dans le studio
              </small>
            )}
          </span>
        </button>
      ))}
    </nav>
  );
}

function LightingComparison({
  pair,
  current,
  previews,
  capturePreviews,
  onBack,
  onApply,
}: {
  pair: readonly LightingPreset[];
  current: LightingPreset;
  previews: LightingPortraits;
  capturePreviews: CaptureLightingPreviews;
  onBack: () => void;
  onApply: (preset: LightingPreset) => void;
}) {
  const { portraits, framing, loading, error, revision, refresh } = useLightingPreviews(capturePreviews, pair, 960);
  const [zoom, setZoom] = useState(FULL_PORTRAIT),
    zoomHelpId = useId();
  const [zoomFrame, setZoomFrame] = useState({ width: 0, height: 0 });
  const comparison = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus();
  }, []);
  return (
    <>
      <div className="lighting-guide-toolbar">
        <button ref={back} type="button" className="secondary-button lighting-comparison-back" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Modifier la sélection
        </button>
        <p className="lighting-reference-note" role="status">
          {error ||
            (loading
              ? `Préparation des grands aperçus… ${Object.keys(portraits).length}/2`
              : 'Même look, même angle, même zoom.')}
        </p>
        <button
          type="button"
          className="secondary-button"
          disabled={loading}
          onClick={refresh}
          aria-label="Actualiser la comparaison"
        >
          {error ? 'Réessayer' : 'Actualiser'}
        </button>
      </div>
      <LightingZoomControls view={zoom} frame={zoomFrame} onChange={setZoom} framing={framing} helpId={zoomHelpId} />
      <section ref={comparison} className="lighting-comparison" aria-label="Votre look côte à côte">
        {pair.map((id, index) => (
          <figure key={id}>
            <figcaption>
              <span className="lighting-comparison-letter" aria-hidden="true">
                {index === 0 ? 'A' : 'B'}
              </span>
              <h3>{lightingPreset(id).label}</h3>
              {id === current && (
                <small>
                  <Check size={11} aria-hidden="true" /> Dans le studio
                </small>
              )}
            </figcaption>
            <LightingZoomViewport
              view={zoom}
              frame={zoomFrame}
              onFrame={setZoomFrame}
              onChange={setZoom}
              label={lightingPreset(id).label}
              helpId={zoomHelpId}
              busy={loading}
            >
              <LightingPortrait
                key={`${id}-${revision}`}
                preset={id}
                image={portraits[id] ?? previews[id]}
                loading={loading}
              />
            </LightingZoomViewport>
            <button
              type="button"
              className="secondary-button"
              disabled={loading}
              onClick={() => onApply(id)}
              aria-label={`Utiliser l’éclairage ${lightingPreset(id).label}`}
            >
              {id === current ? 'Garder cet éclairage' : 'Utiliser cet éclairage'}
            </button>
          </figure>
        ))}
      </section>
      <LightingComparisonExport
        key={revision}
        pair={pair}
        portraits={portraits}
        view={zoom}
        frame={zoomFrame}
        container={comparison}
        disabled={loading || !!error}
      />
    </>
  );
}

export { LightingPreview } from './LightingPreview';
export default LightingGuide;
