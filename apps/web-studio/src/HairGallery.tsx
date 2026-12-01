import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import {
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
}

/**
 * Hair gallery: one radio group in length sections, so arrow keys move through every
 * style. Offline thumbnails (scripts/render-hair-thumbnails.py); a missing one falls
 * back to the label alone. A style that is not cached loads on demand while the
 * previous one stays on screen.
 */
export function HairGallery({ ready, style, shown, loading, error, onChange }: Props) {
  const [missing, setMissing] = useState<ReadonlySet<HairStyleId>>(new Set());
  const pending = loading && style !== shown;
  const choose = (next: HairStyleId) => {
    rememberHair(next);
    onChange(next);
  };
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
            {HAIR_STYLES.filter(entry => entry.group === group.id).map(entry => {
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
      <p className="microcopy" role="status">
        {error ? `Coiffure indisponible : ${error}` : pending ? `Chargement de « ${hairStyleLabel(style)} »…` : ''}
      </p>
      <p className="microcopy">
        Cartes de mèches Epic MetaHuman ajustées à ce visage. Choix de rendu, hors look et hors projet.
      </p>
    </details>
  );
}
