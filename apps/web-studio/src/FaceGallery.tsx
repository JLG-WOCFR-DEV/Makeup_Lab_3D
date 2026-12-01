import { useState } from 'react';
import { METAHUMAN_FACES, faceDirectory, metaHumanFaceLabel, type MetaHumanFaceId } from './metahuman-faces';

interface Props {
  ready: boolean;
  face: MetaHumanFaceId;
  onChange: (face: MetaHumanFaceId) => void;
}

/**
 * MetaHuman face picker, same tiles as the hair gallery. Offline thumbnails
 * (scripts/render-face-thumbnails.py); a missing one falls back to the label alone.
 * Changing face keeps the look: every face shares the transferred UV1.
 */
export function FaceGallery({ ready, face, onChange }: Props) {
  const [missing, setMissing] = useState<ReadonlySet<MetaHumanFaceId>>(new Set());
  return (
    <details className="hair-gallery face-gallery" onKeyDown={event => event.stopPropagation()}>
      <summary>
        <span className="hair-summary-thumb" aria-hidden="true">
          {!missing.has(face) && <img src={`${faceDirectory(face)}thumb.webp`} alt="" width={36} height={36} />}
        </span>
        <span className="hair-summary-text">
          Personnage
          <small>
            {metaHumanFaceLabel(face)}
            {!ready && ' · chargement…'}
          </small>
        </span>
      </summary>
      <fieldset disabled={!ready}>
        <legend className="sr-only">Personnage MetaHuman</legend>
        <div className="hair-grid">
          {METAHUMAN_FACES.map(entry => (
            <label key={entry.id} className="hair-tile">
              <input
                className="sr-only"
                type="radio"
                name="metahuman-face"
                value={entry.id}
                checked={entry.id === face}
                onChange={() => onChange(entry.id)}
              />
              <span className="hair-thumb">
                {!missing.has(entry.id) && (
                  <img
                    src={`${faceDirectory(entry.id)}thumb.webp`}
                    alt=""
                    width={96}
                    height={96}
                    loading="lazy"
                    decoding="async"
                    onError={() => setMissing(previous => new Set(previous).add(entry.id))}
                  />
                )}
              </span>
              <span className="hair-name">{entry.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="microcopy">
        Presets Epic MetaHuman. Le même maquillage suit chaque visage ; correspondance expérimentale.
      </p>
    </details>
  );
}
