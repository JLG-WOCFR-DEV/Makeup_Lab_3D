import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import {
  aiHairEnabled,
  isAIHairStyle,
  rememberAIHair,
  HAIR_DIRECTORY,
  HAIR_GROUPS,
  HAIR_STYLES,
  hairStyleLabel,
  rememberHair,
  type HairStyleId,
} from './avatar-hair';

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
}

/**
 * Hair gallery: one radio group in length sections, so arrow keys move through every
 * style. Offline thumbnails (scripts/render-hair-thumbnails.py); a missing one falls
 * back to the label alone. A style that is not cached loads on demand while the
 * previous one stays on screen.
 */
export function HairGallery({ ready, style, shown, loading, error, onChange, onProbe }: Props) {
  const [missing, setMissing] = useState<ReadonlySet<HairStyleId>>(new Set());
  const [ai, setAI] = useState(aiHairEnabled);
  const [probe, setProbe] = useState(false);
  const pending = loading && style !== shown;
  const choose = (next: HairStyleId) => {
    rememberHair(next);
    onChange(next);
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
                    checked={entry.id === style}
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
        Coupes Epic MetaHuman ajustées à ce visage. « Queue haute ondulée » est dessinée ici, toujours mèche par mèche.
        Choix de rendu, hors look et hors projet.
      </p>
    </details>
  );
}
