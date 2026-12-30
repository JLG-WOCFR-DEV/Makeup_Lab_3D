import { useEffect, useRef, useState } from 'react';
import { Download, LoaderCircle, Scissors, Upload } from 'lucide-react';
import {
  deleteHairstyle,
  hairstylesChanged,
  importHairstyleRecord,
  listHairstyles,
  loadHairstyleRecord,
  onHairstylesChange,
  type Hairstyle,
} from './hair-salon-store';
import './hair-salon.css';
import {
  aiHairEnabled,
  isAIHairStyle,
  isDrawnHair,
  rememberAIHair,
  HAIR_DIRECTORY,
  HAIR_GROUPS,
  HAIR_STYLES,
  hairStyleLabel,
  rememberHair,
  wornHairstyle,
  type HairStyleId,
} from './avatar-hair';
import {
  HAIRLINE_PRESETS,
  HAIRLINE_RECESSION,
  normalizeHairlineSettings,
  sameHairlineSettings,
  type HairlineSettings,
} from './hairline-recession';

interface Props {
  ready: boolean;
  /** Requested style, the one on screen and its load state (StudioSnapshot). */
  style: HairStyleId;
  shown: HairStyleId;
  loading: boolean;
  error: string | null;
  onChange: (style: HairStyleId) => void;
  /** hair-probe-v1 : affiche ou retire la sphère de test ; rend `false` si elle n'a pas pu apparaître. */
  onProbe?: (active: boolean) => Promise<boolean>;
  salon?: HairSalonLink;
  /** hairline-recession-v1 : implantation frontale et recul des tempes (vraies mèches). */
  hairRender?: 'cards' | 'strands' | 'missing';
  hairline?: HairlineSettings;
  onHairline?: (next: HairlineSettings) => void;
}
/** hair-salon-v1 : ouvre l'outil sur la coupe affichée, ou porte une coiffure enregistrée. */
export interface HairSalonLink {
  open: () => void;
  wear: (style: HairStyleId, id: string | null) => Promise<void>;
}

/**
 * Hair gallery: one radio group in length sections, so arrow keys move through every
 * style. Offline thumbnails (scripts/render-hair-thumbnails.py); a missing one falls
 * back to the label alone. A style that is not cached loads on demand while the
 * previous one stays on screen.
 */
export function HairGallery({
  ready,
  style,
  shown,
  loading,
  error,
  onChange,
  onProbe,
  salon,
  hairRender,
  hairline,
  onHairline,
}: Props) {
  const [missing, setMissing] = useState<ReadonlySet<HairStyleId>>(new Set());
  const [ai, setAI] = useState(aiHairEnabled);
  const [probe, setProbe] = useState(false);
  const pending = loading && style !== shown;
  const [mine, setMine] = useState<Hairstyle[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [fileStatus, setFileStatus] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const salonLink = !!salon;
  useEffect(() => {
    if (!salonLink) return;
    let live = true;
    const read = () =>
      void listHairstyles().then(
        list => live && setMine(list.filter(entry => HAIR_STYLES.some(known => known.id === entry.base))),
        () => {},
      );
    read();
    const stop = onHairstylesChange(read);
    return () => {
      live = false;
      stop();
    };
  }, [salonLink]);
  const worn = salon ? wornHairstyle(style) : null;
  const choose = (next: HairStyleId, custom: string | null = null) => {
    rememberHair(next);
    if (!salon) onChange(next);
    else
      void salon.wear(next, custom).then(() => {
        onChange(next);
        setMine(list => [...list]);
      });
  };
  const remove = async (entry: Hairstyle) => {
    if (deleting !== entry.id) {
      setDeleting(entry.id);
      return;
    }
    setDeleting(null);
    if (wornHairstyle(entry.base as HairStyleId) === entry.id) await salon!.wear(entry.base as HairStyleId, null);
    await deleteHairstyle(entry.id);
    setMine(await listHairstyles());
  };
  const exportEntry = async (entry: Hairstyle) => {
    try {
      const [record, file] = await Promise.all([loadHairstyleRecord(entry.id), import('./hair-salon-file')]);
      if (!record) throw new Error('Coiffure introuvable.');
      const packed = file.encodeHairstyleFile(record, record.strands);
      file.downloadHairstyleFile(record.name, packed);
      setFileStatus(`Coiffure « ${record.name} » exportée.`);
    } catch (caught) {
      setFileStatus(caught instanceof Error ? caught.message : 'Export impossible.');
    }
  };
  const importFile = async (picked: File | null) => {
    if (!picked || !salon) return;
    try {
      const [buffer, file] = await Promise.all([picked.arrayBuffer(), import('./hair-salon-file')]);
      const { meta, strands } = file.decodeHairstyleFile(buffer);
      const id = `hair-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await importHairstyleRecord({ id, name: meta.name, base: meta.base, thumbnail: meta.thumbnail }, strands);
      hairstylesChanged();
      setMine(await listHairstyles());
      choose(meta.base, id);
      setFileStatus(`Coiffure « ${meta.name} » importée.`);
    } catch (caught) {
      setFileStatus(caught instanceof Error ? caught.message : 'Import impossible.');
    }
  };
  const toggleAI = (enabled: boolean) => {
    setAI(enabled);
    rememberAIHair(enabled);
    if (!enabled && isAIHairStyle(style)) choose('bob');
  };
  // La sphère n'existe que dans cette galerie : la quitter (autre étape) la retire.
  const probeRef = useRef(onProbe);
  useEffect(() => {
    probeRef.current = onProbe;
  });
  useEffect(() => () => void probeRef.current?.(false), []);
  const noHair = shown === 'none';
  const wanted = probe && !noHair;
  // Sans coiffure affichée la sphère se retire ; elle revient avec la coupe suivante.
  useEffect(() => {
    let live = true;
    void probeRef.current?.(wanted).then(shownNow => {
      if (live && wanted && !shownNow) setProbe(false);
    });
    return () => {
      live = false;
    };
  }, [wanted]);
  const toggleProbe = () => setProbe(!probe);

  return (
    <details className="hair-gallery" onKeyDown={event => event.stopPropagation()}>
      <summary>
        <span className="hair-summary-thumb" aria-hidden="true">
          {!missing.has(style) && <img src={`${HAIR_DIRECTORY}thumb-${style}.webp`} alt="" width={36} height={36} />}
        </span>
        <span className="hair-summary-text">
          Coiffure
          <small>
            {hairStyleLabel(style)}
            {pending && ' · chargement…'}
          </small>
        </span>
        {pending && <LoaderCircle className="hair-spinner" size={16} aria-hidden="true" />}
      </summary>
      {salon && (
        <div className="hair-salon-actions">
          <button
            type="button"
            className="hair-salon-open"
            disabled={!ready || shown === 'none' || pending}
            onClick={salon.open}
          >
            <Scissors size={16} aria-hidden="true" /> Coiffer cette coupe
          </button>
          <input
            ref={importInput}
            type="file"
            accept=".mlhair,application/octet-stream"
            className="sr-only"
            aria-label="Importer une coiffure (.mlhair)"
            onChange={event => {
              const picked = event.target.files?.[0] ?? null;
              event.target.value = '';
              void importFile(picked);
            }}
          />
          <button
            type="button"
            className="hair-salon-import"
            disabled={!ready || pending}
            onClick={() => importInput.current?.click()}
          >
            <Upload size={16} aria-hidden="true" /> Importer une coiffure
          </button>
        </div>
      )}
      {fileStatus && (
        <p className="microcopy" role="status">
          {fileStatus}
        </p>
      )}
      {mine.length > 0 && (
        <fieldset disabled={!ready}>
          <legend>Mes coiffures</legend>
          <div className="hair-grid">
            {mine.map(entry => {
              const exportable = isDrawnHair(entry.base as HairStyleId);
              return (
                <div key={entry.id} className="hair-custom">
                  <label className="hair-tile">
                    <input
                      className="sr-only"
                      type="radio"
                      name="hair-style"
                      value={entry.id}
                      checked={entry.base === style && worn === entry.id}
                      onChange={() => choose(entry.base as HairStyleId, entry.id)}
                    />
                    <span className="hair-thumb">
                      {entry.thumbnail && <img src={entry.thumbnail} alt="" width={96} height={96} />}
                    </span>
                    <span className="hair-name">{entry.name}</span>
                  </label>
                  <button
                    type="button"
                    disabled={!exportable}
                    title={
                      exportable
                        ? 'Exporter cette coiffure (.mlhair)'
                        : 'Export bloqué : coupe d’origine Epic non exportable'
                    }
                    aria-label={
                      exportable ? `Exporter « ${entry.name} »` : `Export bloqué pour « ${entry.name} » (coupe Epic)`
                    }
                    onClick={() => void exportEntry(entry)}
                  >
                    <Download size={14} aria-hidden="true" /> {exportable ? 'Exporter' : 'Local seul'}
                  </button>
                  <button
                    type="button"
                    aria-label={`${deleting === entry.id ? 'Confirmer la suppression de' : 'Supprimer'} « ${entry.name} »`}
                    onBlur={() => setDeleting(null)}
                    onClick={() => void remove(entry)}
                  >
                    {deleting === entry.id ? 'Confirmer' : 'Supprimer'}
                  </button>
                </div>
              );
            })}
          </div>
        </fieldset>
      )}
      {HAIR_GROUPS.map(group => (
        <fieldset key={group.id} disabled={!ready}>
          <legend>{group.label}</legend>
          <div className="hair-grid">
            {HAIR_STYLES.filter(entry => entry.group === group.id && (ai || !isAIHairStyle(entry.id))).map(entry => {
              const busy = pending && entry.id === style;
              return (
                <label key={entry.id} className="hair-tile" aria-busy={busy}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="hair-style"
                    value={entry.id}
                    checked={entry.id === style && !worn}
                    onChange={() => choose(entry.id)}
                  />
                  <span className="hair-thumb">
                    {!missing.has(entry.id) && (
                      <img
                        src={`${HAIR_DIRECTORY}thumb-${entry.id}.webp`}
                        alt=""
                        width={96}
                        height={96}
                        loading="lazy"
                        decoding="async"
                        onError={() => setMissing(previous => new Set(previous).add(entry.id))}
                      />
                    )}
                    {busy && <LoaderCircle className="hair-spinner" size={20} aria-hidden="true" />}
                  </span>
                  <span className="hair-name">{entry.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <label className="hair-option">
        <input type="checkbox" checked={ai} disabled={!ready} onChange={event => toggleAI(event.target.checked)} />
        <span>
          Coupes IA (SAFE-Hair)
          <small>Coupes reconstruites par IA à partir de portraits. Rendu encore expérimental.</small>
        </span>
      </label>
      {onHairline && (
        <details className="hair-hairline">
          <summary>Implantation et tempes</summary>
          {(() => {
            const current = normalizeHairlineSettings(hairline),
              patch = (part: Partial<HairlineSettings>) =>
                onHairline(normalizeHairlineSettings({ ...current, ...part }));
            return (
              <div className="hair-hairline-body">
                <div className="hair-hairline-presets">
                  {HAIRLINE_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!ready || noHair}
                      aria-pressed={sameHairlineSettings(current, preset.settings)}
                      onClick={() => onHairline({ ...preset.settings })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <label className="hair-salon-range">
                  <span>
                    Front <output>{current.frontMm} mm</output>
                  </span>
                  <input
                    type="range"
                    aria-label="Front"
                    aria-valuetext={`${current.frontMm} mm`}
                    min={0}
                    max={HAIRLINE_RECESSION.maxFrontMm}
                    step={1}
                    value={current.frontMm}
                    disabled={!ready || noHair}
                    onChange={event => patch({ frontMm: Number(event.target.value) })}
                  />
                </label>
                <label className="hair-salon-range">
                  <span>
                    Tempe gauche <output>{current.leftTempleMm} mm</output>
                  </span>
                  <input
                    type="range"
                    aria-label="Tempe gauche"
                    aria-valuetext={`${current.leftTempleMm} mm`}
                    min={0}
                    max={HAIRLINE_RECESSION.maxTempleMm}
                    step={1}
                    value={current.leftTempleMm}
                    disabled={!ready || noHair}
                    onChange={event => patch({ leftTempleMm: Number(event.target.value) })}
                  />
                </label>
                <label className="hair-salon-range">
                  <span>
                    Tempe droite <output>{current.rightTempleMm} mm</output>
                  </span>
                  <input
                    type="range"
                    aria-label="Tempe droite"
                    aria-valuetext={`${current.rightTempleMm} mm`}
                    min={0}
                    max={HAIRLINE_RECESSION.maxTempleMm}
                    step={1}
                    value={current.rightTempleMm}
                    disabled={!ready || noHair}
                    onChange={event => patch({ rightTempleMm: Number(event.target.value) })}
                  />
                </label>
                <label className="hair-salon-range">
                  <span>
                    Lisière douce <output>{current.softEdgeMm} mm</output>
                  </span>
                  <input
                    type="range"
                    aria-label="Lisière douce"
                    aria-valuetext={`${current.softEdgeMm} mm`}
                    min={0}
                    max={HAIRLINE_RECESSION.maxSoftEdgeMm}
                    step={1}
                    value={current.softEdgeMm}
                    disabled={!ready || noHair}
                    onChange={event => patch({ softEdgeMm: Number(event.target.value) })}
                  />
                </label>
                <label className="hair-salon-range">
                  <span>
                    Densité <output>{current.density} %</output>
                  </span>
                  <input
                    type="range"
                    aria-label="Densité"
                    aria-valuetext={`${current.density} %`}
                    min={HAIRLINE_RECESSION.minDensity}
                    max={HAIRLINE_RECESSION.maxDensity}
                    step={5}
                    value={current.density}
                    disabled={!ready || noHair}
                    onChange={event => patch({ density: Number(event.target.value) })}
                  />
                </label>
                <p className="microcopy">
                  {hairRender === 'cards'
                    ? 'Agit sur les vraies mèches : déplacer un curseur bascule automatiquement cette coupe en mèches.'
                    : 'Recule la ligne frontale et les golfes temporaux en temps réel. Hors look et hors projet.'}
                </p>
              </div>
            );
          })()}
        </details>
      )}
      {onProbe && (
        <div className="hair-probe">
          <button type="button" aria-pressed={wanted} disabled={!ready || noHair} onClick={toggleProbe}>
            {wanted ? 'Retirer la sphère de test' : 'Sphère de test'}
          </button>
          <p className="microcopy">
            {wanted
              ? 'Glissez la sphère dans les cheveux ; la molette au-dessus d’elle la rapproche ou l’éloigne. La simulation pilote quatre mèches guides : elle plie la coiffure entière, sans écarter les mèches une à une.'
              : 'Fait apparaître une sphère à passer dans les cheveux pour juger la simulation.'}
          </p>
        </div>
      )}
      <p className="microcopy" role="status">
        {error ? `Coiffure indisponible : ${error}` : pending ? `Chargement de « ${hairStyleLabel(style)} »…` : ''}
      </p>
      <p className="microcopy">
        Coupes Epic MetaHuman ajustées à ce visage. Les pixies, les crops, les nouveaux carrés et « Queue haute ondulée
        » sont dessinés ici, toujours mèche par mèche. Choix de rendu, hors look et hors projet.
      </p>
    </details>
  );
}
