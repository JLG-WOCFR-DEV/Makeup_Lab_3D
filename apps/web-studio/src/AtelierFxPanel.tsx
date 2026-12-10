import { useEffect, useRef, useState } from 'react';
import { Gem, Moon, Palette, Sparkles, X } from 'lucide-react';
import {
  skinApplicationProduct,
  type CatalogEntry,
  type FaceGemKind,
  type FaceGemSize,
} from '../../../packages/domain/src';
import { CREATIVE_CATALOG } from '../../../packages/domain/src/creative-catalog';
import { FACE_GEMS } from '../../../packages/domain/src/makeup-fx';
import { BRUSH_STENCIL, type StencilShape } from '../../../packages/domain/src/brush-stencil';
import { productSwatch } from './kit';
import { FACE_GEM_LABELS, GEM_SIZE_LABELS, STENCIL_LABELS } from './fx-labels';
import { applyFxMood, FX_MOOD, fxMood, fxMoodAt, type FxMoodTarget } from './fx-mood';
import './atelier-fx.css';

/** Produits créatifs du catalogue (makeup-fx-v1), dans l'ordre du catalogue. */
const FX_ENTRIES = CREATIVE_CATALOG.entries;
const fxTag = (fx: NonNullable<(typeof FX_ENTRIES)[number]['product']['fx']>) =>
  fx.duochrome ? 'Duochrome' : fx.glitter ? 'Paillettes' : 'Fluo UV';

/**
 * Atelier FX (lot 30) : panneau non modal, chargé à la demande. Il ne fait que régler les options du pinceau (strass,
 * pochoir), l'ambiance Club UV et ajouter un produit créatif par le même chemin qu'une teinte du nuancier.
 */
export default function AtelierFxPanel({
  ready,
  gem,
  onGem,
  stencil,
  onStencil,
  clubUV,
  onClubUV,
  activeProductId,
  onTakeProduct,
  gems,
  onFxMood,
  onClose,
}: {
  ready: boolean;
  gem: { kind: FaceGemKind; size: FaceGemSize } | null;
  onGem: (next: { kind: FaceGemKind; size: FaceGemSize } | null) => void;
  stencil: StencilShape | null;
  onStencil: (next: StencilShape | null) => void;
  clubUV: boolean;
  onClubUV: (enabled: boolean) => void;
  activeProductId: string;
  /** Entrée du catalogue créatif (makeup-catalog-fx-v1), hors du catalogue principal. */
  onTakeProduct: (entry: CatalogEntry) => void;
  gems: number;
  /** fx-mood-v1 : pose ou retire l'ambiance sur le studio (`Studio.setFxMood`). */
  onFxMood: FxMoodTarget['setFxMood'];
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], :popover-open'))
        return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('keydown', onEscape);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // Ambiance de session (fx-mood-v1) : gardée par le module quand le panneau se ferme. Le curseur redessine le décor au
  // plus une fois par image.
  const [mood, setMood] = useState(fxMood);
  const moodFrame = useRef(0);
  const onFxMoodRef = useRef(onFxMood);
  useEffect(() => {
    onFxMoodRef.current = onFxMood;
  }, [onFxMood]);
  useEffect(() => () => cancelAnimationFrame(moodFrame.current), []);
  const chooseMood = (t: number | null) => {
    setMood(t);
    cancelAnimationFrame(moodFrame.current);
    moodFrame.current = requestAnimationFrame(() => applyFxMood({ setFxMood: onFxMoodRef.current }, t));
  };
  const kind = gem?.kind ?? 'crystal',
    size = gem?.size ?? 'M';
  return (
    <section ref={panel} className="atelier-fx-card" aria-labelledby="atelier-fx-title">
      <header>
        <h2 id="atelier-fx-title">
          <Sparkles size={16} aria-hidden="true" /> Atelier FX
        </h2>
        <button type="button" className="close-button" aria-label="Fermer l’Atelier FX" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <p className="microcopy">
        Strass, pochoirs et finis créatifs. Leur premier usage fait passer l’étude au format v0.25 ; vos gestes restent
        identiques.
      </p>

      <h3>
        <Gem size={14} aria-hidden="true" /> Strass et perles
      </h3>
      <button
        type="button"
        className="atelier-fx-toggle"
        aria-pressed={!!gem}
        disabled={!ready}
        onClick={() => onGem(gem ? null : { kind, size })}
      >
        {gem ? 'Poser des strass : clic sur le visage' : 'Poser des strass'}
      </button>
      <div className="atelier-fx-grid" role="group" aria-label="Forme du strass">
        {FACE_GEMS.kinds.map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={kind === id}
            disabled={!ready}
            onClick={() => onGem({ kind: id, size })}
          >
            {FACE_GEM_LABELS[id]}
          </button>
        ))}
      </div>
      <div className="atelier-fx-grid three" role="group" aria-label="Taille du strass">
        {FACE_GEMS.sizes.map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={size === id}
            disabled={!ready}
            onClick={() => onGem({ kind, size: id })}
          >
            {GEM_SIZE_LABELS[id]} · {(FACE_GEMS.diameter[id] * 1000).toFixed(1)} mm
          </button>
        ))}
      </div>
      <p className="microcopy">
        {gems ? `${gems} strass posé${gems > 1 ? 's' : ''}. ` : ''}La symétrie miroir (M) pose aussi la gemme opposée ;
        Annuler retire la dernière pose.
      </p>

      <h3>Pochoirs du pinceau</h3>
      <div className="atelier-fx-grid" role="group" aria-label="Pochoir">
        <button type="button" aria-pressed={!stencil} disabled={!ready} onClick={() => onStencil(null)}>
          Aucun
        </button>
        {BRUSH_STENCIL.shapes.map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={stencil === id}
            disabled={!ready}
            onClick={() => onStencil(stencil === id ? null : id)}
          >
            {STENCIL_LABELS[id]}
          </button>
        ))}
      </div>

      <h3>Finis créatifs</h3>
      <ul className="atelier-fx-products">
        {FX_ENTRIES.map(entry => {
          const product = skinApplicationProduct(entry.product);
          return (
            <li key={entry.product.id}>
              <button
                type="button"
                aria-pressed={activeProductId === product.id}
                disabled={!ready}
                onClick={() => onTakeProduct(entry)}
              >
                <span className="atelier-fx-swatch" style={{ background: productSwatch(product) }} aria-hidden="true" />
                <span>
                  {entry.product.label}
                  <small>{fxTag(entry.product.fx!)}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        className="atelier-fx-toggle"
        aria-pressed={clubUV}
        disabled={!ready}
        onClick={() => onClubUV(!clubUV)}
      >
        <Moon size={16} aria-hidden="true" /> {clubUV ? 'Quitter le Club UV' : 'Ambiance Club UV · lumière noire'}
      </button>

      <h3>
        <Palette size={14} aria-hidden="true" /> Ambiance des éclats
      </h3>
      <p className="microcopy">
        Teinte la lumière et les paillettes, et pose un décor sombre. Réglage de rendu : il ne change pas votre look.
      </p>
      <div className="atelier-fx-grid three" role="group" aria-label="Ambiance des éclats">
        {FX_MOOD.stops.map((stop, i) => {
          const t = i / (FX_MOOD.stops.length - 1);
          return (
            <button
              key={stop.label}
              type="button"
              aria-pressed={mood === t}
              disabled={!ready}
              onClick={() => chooseMood(t)}
            >
              {stop.label}
            </button>
          );
        })}
      </div>
      <input
        type="range"
        className="atelier-fx-mood"
        min={0}
        max={100}
        step={1}
        value={Math.round((mood ?? 0.5) * 100)}
        disabled={!ready}
        aria-label="Ambiance, d’argent à ambre"
        aria-valuetext={mood === null ? 'Sans ambiance' : `${fxMoodAt(mood).label} · ${Math.round(mood * 100)} %`}
        onChange={event => chooseMood(Number(event.currentTarget.value) / 100)}
      />
      <button
        type="button"
        className="atelier-fx-toggle"
        disabled={!ready || mood === null}
        onClick={() => chooseMood(null)}
      >
        Retirer l’ambiance
      </button>
    </section>
  );
}
