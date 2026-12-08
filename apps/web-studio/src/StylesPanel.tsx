import type { CheekReading } from './cheek-color';
import { lazy, Suspense, useState } from 'react';
import { Check, CircleHelp, ExternalLink, Flame } from 'lucide-react';
import { sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { CARNATION_LABELS, LOOK_STYLES, carnationOf, styleProductLabel, styleProducts } from './look-styles';
import { STYLE_REFERENCES } from './style-references';
import { HelpTooltip } from './HelpTooltip';
import { CARNATION_NAMES, faceCarnation, kitAdvice } from './carnation-advice';
import { eyeShapeAdvice } from './eye-shape-advice';
import { catalogEntry } from '../../../packages/domain/src/catalog';
import './guidance.css';

const StyleReferenceDialog = lazy(() => import('./StyleReferenceDialog'));

interface Props {
  products: readonly CosmeticProduct[];
  ready: boolean;
  canAdd: boolean;
  onPrepare: (label: string, ids: readonly string[]) => Promise<void>;
  /** Visage ouvert : les teintes suivent sa carnation (fond de teint, fards, contour, blush, nude). */
  face?: string;
  onMeasure: () => Promise<CheekReading[]>;
  /** Mode Défi (lot 29) : ouvre le défi, avec ce style pour cible. */
  onChallenge?: (style?: string) => void;
  /** Mode « Inspire-moi » (lot 32) : palette photo et roulette créative. */
  onInspire?: () => void;
}

/** Styles connus : une explication derrière « ? », la liste des produits, et un bouton qui les ajoute à l'étude. */
export function StylesPanel({ products, ready, canAdd, onPrepare, face, onMeasure, onChallenge, onInspire }: Props) {
  const [explained, setExplained] = useState<string | null>(null),
    [busy, setBusy] = useState<string | null>(null);
  const [enlarged, setEnlarged] = useState<string | null>(null),
    [review, setReview] = useState(false);
  const selectedStyle = LOOK_STYLES.find(style => style.id === enlarged);
  const owned = new Set(products.map(product => sourceProductId(product)));
  return (
    <section className="styles-panel" aria-label="Styles de maquillage">
      <p className="microcopy">
        Ouvrez un exemple déjà maquillé dans un nouvel onglet pour le retoucher. Vous pouvez aussi ajouter les produits
        du style à votre trousse actuelle.
      </p>
      <p className="microcopy">Illustrations de référence générées par IA, pour observer chaque style.</p>
      <p className="microcopy">Teintes choisies pour ce visage ({CARNATION_LABELS[carnationOf(face)]}).</p>
      {eyeShapeAdvice(face) && (
        <p className="microcopy" data-eye-shape="pli-couvert">
          {eyeShapeAdvice(face)}
        </p>
      )}
      {LOOK_STYLES.map(style => {
        const open = explained === style.id,
          ids = styleProducts(style, face),
          missing = ids.filter(id => !owned.has(id));
        return (
          <article key={style.id} className="style-card">
            <header>
              <div>
                <h3>{style.label}</h3>
                {style.tag && <p className="microcopy">{style.tag}</p>}
              </div>
              <HelpTooltip label={style.label} text={style.summary}>
                {descriptionId => (
                  <button
                    className="style-help"
                    aria-describedby={descriptionId}
                    aria-label={`${open ? 'Masquer' : 'Afficher'} l’explication du style ${style.label}`}
                    aria-expanded={open}
                    aria-controls={`style-help-${style.id}`}
                    onClick={() => setExplained(open ? null : style.id)}
                  >
                    <CircleHelp size={18} />
                  </button>
                )}
              </HelpTooltip>
            </header>
            <figure className="style-reference">
              <button
                type="button"
                className="style-reference-open"
                aria-label={`Agrandir l’illustration de référence : ${style.label}`}
                onClick={() => setEnlarged(style.id)}
              >
                <img
                  src={STYLE_REFERENCES[style.id]!.src}
                  alt={STYLE_REFERENCES[style.id]!.alt}
                  width="864"
                  height="648"
                  loading="lazy"
                />
              </button>
              <figcaption>Illustration de référence · agrandir</figcaption>
            </figure>
            {open && (
              <div id={`style-help-${style.id}`} className="style-explanation">
                <p>{style.summary}</p>
                <dl>
                  {style.points.map(point => (
                    <div key={point.title}>
                      <dt>{point.title}</dt>
                      <dd>{point.text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <ul className="style-products">
              {ids.map(id => (
                <li key={id} className={owned.has(id) ? 'is-owned' : undefined}>
                  {owned.has(id) && <Check size={12} aria-label="Dans l’étude" />}
                  {styleProductLabel(id)}
                </li>
              ))}
            </ul>
            {onChallenge && (
              <button
                type="button"
                className="secondary-button"
                disabled={!ready}
                aria-label={`Relever le défi : reproduire le style ${style.label}`}
                onClick={() => onChallenge(style.id)}
              >
                <Flame size={15} aria-hidden="true" /> Relever le défi
              </button>
            )}
            <a
              className="primary-button style-example-link"
              href={`?step=styles&example=${style.id}`}
              target="_blank"
              rel="noopener"
              aria-label={`Ouvrir l’exemple ${style.label} dans un nouvel onglet`}
            >
              Ouvrir le visage maquillé <ExternalLink size={15} aria-hidden="true" />
            </a>
            <button
              className="secondary-button"
              disabled={!ready || !canAdd || !missing.length || busy !== null}
              onClick={() => {
                setBusy(style.id);
                void onPrepare(style.label, missing).finally(() => setBusy(null));
              }}
            >
              {busy === style.id
                ? 'Ajout en cours…'
                : !missing.length
                  ? 'Produits prêts'
                  : `Préparer ${missing.length} produit${missing.length > 1 ? 's' : ''}`}
            </button>
          </article>
        );
      })}
      {/* Les styles d'abord : défi, palette photo et bilan des teintes viennent ensuite. */}
      {onChallenge && (
        <button type="button" className="secondary-button" disabled={!ready} onClick={() => onChallenge()}>
          <Flame size={15} aria-hidden="true" /> Lancer un défi
        </button>
      )}
      {onInspire && (
        <button type="button" className="secondary-button" disabled={!ready} onClick={onInspire}>
          Inspire-moi · Palette photo & roulette
        </button>
      )}
      <KitReview open={review} onToggle={() => setReview(value => !value)} products={products} face={face} />
      {review && <CheekMeasurement key={face} ready={ready} onMeasure={onMeasure} />}
      {!canAdd && (
        <p className="microcopy">
          Cette étude garde ses produits d’origine : les styles se préparent sur une nouvelle étude.
        </p>
      )}
      {selectedStyle && (
        <Suspense fallback={null}>
          <StyleReferenceDialog style={selectedStyle} onClose={() => setEnlarged(null)} />
        </Suspense>
      )}
    </section>
  );
}
/** Bilan optionnel des teintes de l'étude pour ce visage, d'après la table des carnations (`carnation-advice-v1`). */
function KitReview({
  open,
  onToggle,
  products,
  face,
}: {
  open: boolean;
  onToggle: () => void;
  products: readonly CosmeticProduct[];
  face?: string;
}) {
  const carnation = faceCarnation(face),
    advice = open ? kitAdvice(products, carnation) : [];
  return (
    <div className="kit-advice">
      <button
        type="button"
        className="secondary-button"
        aria-expanded={open}
        aria-controls="kit-advice"
        onClick={onToggle}
      >
        {open ? 'Masquer le bilan des teintes' : 'Bilan des teintes de ma trousse'}
      </button>
      {open && (
        <div id="kit-advice" role="status">
          {advice.length ? (
            <>
              <p className="microcopy">
                Ces teintes sont prévues pour une autre carnation que ce visage ({CARNATION_NAMES[carnation]}) :
              </p>
              <ul>
                {advice.map(entry => (
                  <li key={entry.productId}>
                    {entry.label}
                    {entry.suggestion
                      ? ` → préférez ${catalogEntry(entry.suggestion)?.product.label ?? entry.suggestion}`
                      : ''}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="microcopy">
              Aucune teinte de votre trousse n’est signalée pour ce visage ({CARNATION_NAMES[carnation]}).
            </p>
          )}
          <p className="microcopy">
            Repère tiré de l’étalonnage du studio (clarté de la pommette au rendu), pas d’une mesure de votre peau.
          </p>
        </div>
      )}
    </div>
  );
}
function CheekMeasurement({ ready, onMeasure }: Pick<Props, 'ready' | 'onMeasure'>) {
  const [readings, setReadings] = useState<CheekReading[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const measure = async () => {
    setBusy(true);
    setError('');
    try {
      setReadings(await onMeasure());
    } catch (cause) {
      setReadings([]);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  const format = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return (
    <section aria-label="Couleur des pommettes">
      <button className="secondary-button" disabled={!ready || busy} onClick={() => void measure()}>
        {busy ? 'Mesure en cours…' : 'Mesurer la couleur des pommettes'}
      </button>
      <div role="status">
        {error && <p>{error}</p>}
        {readings.length > 0 && (
          <>
            <p className="microcopy">
              Dernière mesure sous l’éclairage courant, de la peau nue au maquillage. ΔE mesure l’écart de couleur et
              ΔL* la variation de clarté.
            </p>
            {readings.map(r => (
              <p key={r.side} className="microcopy">
                {r.side} · {r.before} → {r.after} · ΔE {format(r.deltaE)} · ΔL* {format(r.lightness)}
              </p>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
export default StylesPanel;
