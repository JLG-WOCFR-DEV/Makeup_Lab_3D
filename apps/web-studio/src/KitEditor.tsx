import { useEffect, useRef, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { CATALOG, COVERAGE_LABELS, FINISH_LABELS, MAX_SKIN_PRODUCTS, REGION_LABELS, type CosmeticProduct } from '../../../packages/domain/src';
import { productGroup, productSwatch, type KitGroup } from './kit';

interface Props {
  products: CosmeticProduct[]; canChange: boolean; busy: boolean;
  onApply: (ids: string[]) => void; onClose: () => void;
}
const GROUPS: readonly KitGroup[] = ['Teint', 'Joues', 'Yeux', 'Lèvres'];

/** Chooses the products of a new study from makeup-catalog-v1, in a modal dialog (Escape closes it). */
export function KitEditor({ products, canChange, busy, onApply, onClose }: Props) {
  const current = products.map(product => product.id);
  const [selected, setSelected] = useState<string[]>(() => current.filter(id => CATALOG.entries.some(entry => entry.product.id === id)));
  const toggle = (id: string) => setSelected(ids => ids.includes(id) ? ids.filter(other => other !== id) : ids.length < CATALOG.kitLimit ? [...ids, id] : ids);
  const unchanged = selected.join() === current.join();
  const skinProducts = new Set(CATALOG.entries.filter(entry => entry.product.allowedRegions.includes('faceSkin')).map(entry => entry.product.id));
  const dialog = useRef<HTMLDialogElement>(null);
  // No close() on cleanup: its asynchronous close event would reopen-then-close the dialog under StrictMode.
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); }, []);
  return <dialog ref={dialog} className="kit-editor" id="kit-editor" aria-labelledby="kit-title" onClose={onClose} onKeyDown={event => event.stopPropagation()}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kit-heading"><h3 id="kit-title">Composer la trousse</h3><output aria-live="polite">{selected.length} / {CATALOG.kitLimit}</output>
      <button className="icon-button" aria-label="Fermer" onClick={onClose}><X size={17} /></button></div>
    <p className="microcopy">Produits génériques, sans marque. L’ordre de sélection donne les touches 1 à {CATALOG.kitLimit}. Au plus {MAX_SKIN_PRODUCTS} produits pour le teint. Une étude enregistrée garde toujours ses propres produits.</p>
    <div className="kit-groups">{GROUPS.map(group => <fieldset key={group} className="kit-group">
      <legend>{group}</legend>
      {CATALOG.entries.filter(entry => productGroup(entry.product) === group).map(entry => {
        const { product } = entry, index = selected.indexOf(product.id);
        // At most MAX_SKIN_PRODUCTS face-skin products per kit: that tile covers most of the atlas.
        const skinTaken = product.allowedRegions.includes('faceSkin') && selected.filter(id => id !== product.id && skinProducts.has(id)).length >= MAX_SKIN_PRODUCTS;
        const full = index < 0 && (selected.length >= CATALOG.kitLimit || skinTaken);
        return <label key={product.id} className={`kit-entry ${index >= 0 ? 'is-selected' : ''} ${full ? 'is-full' : ''}`}>
          <input type="checkbox" checked={index >= 0} disabled={full} onChange={() => toggle(product.id)} />
          <span className={`product-swatch swatch-${product.family}`} style={{ background: productSwatch(product) }} aria-hidden="true">
            {index >= 0 ? <span className="kit-key">{index + 1}</span> : product.family === 'gloss' && <Sparkles size={15} />}
          </span>
          <span className="kit-text"><strong>{product.label}</strong>
            <small>{entry.kind} · {FINISH_LABELS[entry.finish]} · {COVERAGE_LABELS[entry.coverage]} · {product.allowedRegions.map(region => REGION_LABELS[region].split(' ')[0]).filter((word, i, all) => all.indexOf(word) === i).join(', ')}</small>
            <small className="kit-description">{entry.description}</small></span>
        </label>;
      })}
    </fieldset>)}</div>
    {!canChange && <p className="kit-warning" role="note">La trousse se change sur une étude vide. Enregistrez ou exportez votre étude, puis utilisez Effacer.</p>}
    <div className="kit-actions">
      <button className="primary-button" disabled={!canChange || busy || !selected.length || unchanged} onClick={() => onApply(selected)}><Check size={16} />Utiliser cette trousse</button>
      <button className="secondary-button" onClick={onClose}>Fermer</button>
    </div>
  </dialog>;
}
