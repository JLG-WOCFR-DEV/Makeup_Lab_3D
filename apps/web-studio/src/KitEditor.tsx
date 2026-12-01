import { useEffect, useRef, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import {
  CATALOG,
  COVERAGE_LABELS,
  FINISH_LABELS,
  MAX_SKIN_PRODUCTS,
  REGION_LABELS,
  ROUTINE,
  catalogEntry,
  type CosmeticProduct,
  type RoutineStep,
} from '../../../packages/domain/src';
import { applicationKit, productSwatch } from './kit';
import { sourceProductId, skinApplicationProduct } from '../../../packages/domain/src';

interface Props {
  initialProductId?: string;
  products: CosmeticProduct[];
  canChange: boolean;
  busy: boolean;
  onApply: (ids: string[]) => void;
  onClose: () => void;
}
const zones = (product: CosmeticProduct) =>
  product.allowedRegions
    .map(region => REGION_LABELS[region].split(' ')[0])
    .filter((word, i, all) => all.indexOf(word) === i)
    .join(', ');
// "Or" steps share the number of the step they replace.
const NUMBERS = new Map<string, number>();
for (const step of ROUTINE.steps) if (!step.alternativeTo) NUMBERS.set(step.id, NUMBERS.size + 1);
const PAINTABLE = ROUTINE.steps.filter(step => !step.pending).length;

/** Chooses the products of a new study along makeup-routine-v1, in a modal dialog (Escape closes it). */
export function KitEditor({ initialProductId, products, canChange, busy, onApply, onClose }: Props) {
  const current = products.map(sourceProductId);
  const [selected, setSelected] = useState<string[]>(() => {
    const ids = current.filter(id => CATALOG.entries.some(entry => entry.product.id === id));
    return initialProductId && !ids.includes(initialProductId) && ids.length < CATALOG.kitLimit
      ? [...ids, initialProductId]
      : ids;
  });
  const toggle = (id: string) =>
    setSelected(ids =>
      ids.includes(id) ? ids.filter(other => other !== id) : ids.length < CATALOG.kitLimit ? [...ids, id] : ids,
    );
  const unchanged = selected.join() === current.join() && products.every(product => product.application);
  let selectionError = '';
  try {
    applicationKit(selected);
  } catch (error) {
    selectionError = error instanceof Error ? error.message : String(error);
  }
  const skinProducts = new Set(
    CATALOG.entries.filter(entry => entry.product.allowedRegions.includes('faceSkin')).map(entry => entry.product.id),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  // No close() on cleanup: its asynchronous close event would reopen-then-close the dialog under StrictMode.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="kit-editor"
      id="kit-editor"
      aria-labelledby="kit-title"
      onClose={onClose}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="kit-heading">
        <h3 id="kit-title">Composer la trousse</h3>
        <output aria-live="polite">
          {selected.length} / {CATALOG.kitLimit}
        </output>
        <button className="icon-button" aria-label="Fermer" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <p className="microcopy">
        Les étapes d’un maquillage complet, dans l’ordre d’application : {PAINTABLE} sur {ROUTINE.steps.length} se
        peignent déjà. Les faux cils se choisissent dans les collections 3D ; le spray reste à venir. Choisissez jusqu’à{' '}
        {CATALOG.kitLimit} produits par étude ; l’ordre de sélection donne les touches 1 à {CATALOG.kitLimit}. Pose
        libre sur le visage et le cou, sauf rouge et gloss réservés aux lèvres. Au plus {MAX_SKIN_PRODUCTS} produits de
        teint au départ ; Les collections en ajoutent d’autres pendant l’étude. Produits génériques, sans marque ; une
        étude enregistrée garde toujours ses propres produits.
      </p>
      <div className="kit-routine">
        {ROUTINE.phases.map(phase => (
          <section key={phase.id} className="kit-phase" aria-labelledby={`kit-phase-${phase.id}`}>
            <h4 id={`kit-phase-${phase.id}`}>{phase.label}</h4>
            {ROUTINE.steps
              .filter(step => step.phase === phase.id)
              .map(step => (
                <Step key={step.id} step={step} selected={selected} skinProducts={skinProducts} onToggle={toggle} />
              ))}
          </section>
        ))}
      </div>
      {!canChange && (
        <p className="kit-warning" role="note">
          La trousse se recompose sur une étude vide. Pour compléter celle-ci, ajoutez un produit depuis Les
          collections.
        </p>
      )}
      {selectionError && (
        <p className="kit-warning" role="status">
          {selectionError}
        </p>
      )}
      <div className="kit-actions">
        <button
          className="primary-button"
          disabled={!canChange || busy || !selected.length || !!selectionError || unchanged}
          onClick={() => onApply(selected)}
        >
          <Check size={16} />
          Utiliser cette trousse
        </button>
        <button className="secondary-button" onClick={onClose}>
          Fermer
        </button>
      </div>
    </dialog>
  );
}

interface StepProps {
  step: RoutineStep;
  selected: string[];
  skinProducts: Set<string>;
  onToggle: (id: string) => void;
}
function Step({ step, selected, skinProducts, onToggle }: StepProps) {
  const number = step.alternativeTo ? 'ou' : NUMBERS.get(step.id);
  const lashCollection = step.id === 'faux-cils';
  return (
    <fieldset className={`kit-step ${step.pending && !lashCollection ? 'is-pending' : ''}`}>
      <legend>
        <span className="kit-step-number" aria-hidden="true">
          {number}
        </span>
        {step.alternativeTo ? `Ou ${step.label.charAt(0).toLowerCase()}${step.label.slice(1)}` : step.label}
        {step.pending && <span className="kit-badge">{lashCollection ? 'Collection 3D' : 'À venir'}</span>}
      </legend>
      <p className="kit-hint">{step.hint}</p>
      {lashCollection ? (
        <p className="kit-pending-note">
          Légers, Œil de biche ou Volume : ouvrez Les collections → Faux cils, à droite. Ils se posent sur les cils et
          ne prennent pas de place dans la trousse.
        </p>
      ) : step.pending ? (
        <>
          <ul className="kit-pending-options" aria-label="Options prévues">
            {step.options.map(option => (
              <li key={option.label}>{option.label}</li>
            ))}
          </ul>
          <p className="kit-pending-note">{step.pending}</p>
        </>
      ) : (
        <div className="kit-options">
          {step.options.map(option => {
            const entry = catalogEntry(option.productId!)!,
              { product } = entry,
              index = selected.indexOf(product.id);
            // A starting kit keeps its MAX_SKIN_PRODUCTS complexion products (kitFrom); others are added during the study.
            const skinTaken =
              skinProducts.has(product.id) &&
              selected.filter(id => id !== product.id && skinProducts.has(id)).length >= MAX_SKIN_PRODUCTS;
            const full = index < 0 && (selected.length >= CATALOG.kitLimit || skinTaken);
            return (
              <label
                key={product.id}
                className={`kit-entry ${index >= 0 ? 'is-selected' : ''} ${full ? 'is-full' : ''}`}
                title={product.label}
              >
                <input type="checkbox" checked={index >= 0} disabled={full} onChange={() => onToggle(product.id)} />
                <span
                  className={`product-swatch swatch-${product.family}`}
                  style={{ background: productSwatch(product) }}
                  aria-hidden="true"
                >
                  {index >= 0 ? (
                    <span className="kit-key">{index + 1}</span>
                  ) : (
                    product.family === 'gloss' && <Sparkles size={15} />
                  )}
                </span>
                <span className="kit-text">
                  <strong>{option.label}</strong>
                  <small>
                    {entry.kind} · {FINISH_LABELS[entry.finish]} · {COVERAGE_LABELS[entry.coverage]} ·{' '}
                    {zones(skinApplicationProduct(product))}
                  </small>
                  <small className="kit-description">{entry.description}</small>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
export default KitEditor;
