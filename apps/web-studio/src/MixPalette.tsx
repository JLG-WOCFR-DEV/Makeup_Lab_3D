import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CATALOG, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { mixKubelkaMunkProducts } from '../../../packages/paint-engine/src/km-mix';
import { productSwatch } from './kit';
import './mix-palette.css';

interface SlotState {
  productId: string;
  weight: number;
}

const FAMILY_LABELS: Record<CosmeticProduct['family'], string> = {
  powder: 'Poudre',
  cream: 'Crème',
  gloss: 'Gloss',
};

const isMixable = (product: CosmeticProduct) => !product.browCosmetic && !product.surfaceCosmetic;

/**
 * Palette « Dos de la main » (lot 31) : panneau non modal chargé en React.lazy.
 * Sélectionne 2 à 3 produits, dose leurs proportions, calcule la teinte physique Kubelka-Munk (K, S, rugosité, fini)
 * et ajoute un CosmeticProduct sur mesure à la trousse sans changer le schéma MakeupLook.
 */
export default function MixPalette({
  ready,
  canAddProducts,
  kitProducts,
  onAddProduct,
  onClose,
}: {
  ready: boolean;
  canAddProducts: boolean;
  kitProducts: readonly CosmeticProduct[];
  onAddProduct: (product: CosmeticProduct) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.querySelector<HTMLElement>('select, button')?.focus({ preventScroll: true });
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

  const pool = useMemo(() => {
    const bySource = new Map<string, CosmeticProduct>();
    for (const product of kitProducts) if (isMixable(product)) bySource.set(sourceProductId(product), product);
    for (const entry of CATALOG.entries)
      if (isMixable(entry.product) && !bySource.has(entry.product.id)) bySource.set(entry.product.id, entry.product);
    return [...bySource.values()];
  }, [kitProducts]);

  const [slots, setSlots] = useState<SlotState[]>(() => {
    const first = pool.find(p => p.id.startsWith('lipstick-carmin')) ?? pool[0]!;
    const second =
      pool.find(p => p.id.startsWith('rouge-brun-cacao') || p.id.startsWith('blush-peche')) ?? pool[1] ?? first;
    return [
      { productId: first.id, weight: 70 },
      { productId: second.id, weight: 30 },
    ];
  });
  const [customLabel, setCustomLabel] = useState('');

  const resolved = useMemo(
    () =>
      slots.map(slot => ({
        product: pool.find(p => p.id === slot.productId) ?? pool[0]!,
        weight: slot.weight,
      })),
    [slots, pool],
  );

  const mixed = useMemo(() => {
    try {
      return mixKubelkaMunkProducts(resolved, { label: customLabel || undefined });
    } catch {
      return null;
    }
  }, [resolved, customLabel]);

  const kitFull = kitProducts.length >= 32 && (!mixed || !kitProducts.some(p => p.id === mixed.product.id));
  const meanK = mixed ? (mixed.absorption[0] + mixed.absorption[1] + mixed.absorption[2]) / 3 : 0;
  const meanS = mixed ? (mixed.scattering[0] + mixed.scattering[1] + mixed.scattering[2]) / 3 : 0;

  return (
    <section ref={panel} className="mix-palette-card" aria-labelledby="mix-palette-title">
      <header>
        <h2 id="mix-palette-title">Dos de la main · Mélangeur</h2>
        <button type="button" className="close-button" aria-label="Fermer la palette de mélange" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <p className="microcopy">Mélange Kubelka-Munk de 2 à 3 produits, sauvegardé sans perte en .makeup.</p>

      {mixed && (
        <div className="mix-palette-preview" role="status" aria-live="polite">
          <span
            className={`mix-palette-swatch is-${mixed.finish}`}
            style={{ background: mixed.previewRgb }}
            aria-hidden="true"
          />
          <div className="mix-palette-metrics">
            <strong>{mixed.product.label}</strong>
            <small>
              {FAMILY_LABELS[mixed.product.family]} · {mixed.finishLabel} · Rugosité{' '}
              {Math.round(mixed.product.parameters.roughness * 100)} % · K {meanK.toFixed(2)} / S {meanS.toFixed(2)}
            </small>
          </div>
        </div>
      )}

      {slots.map((slot, index) => {
        const current = resolved[index]!.product;
        const pct = mixed ? Math.round((mixed.proportions[index] ?? 0) * 100) : 0;
        return (
          <div key={index} className="mix-slot">
            <div className="mix-slot-row">
              <span
                className={`tiny-swatch swatch-${current.family}`}
                style={{ background: productSwatch(current) }}
                aria-hidden="true"
              />
              <select
                aria-label={`Produit ${index + 1} du mélange`}
                value={slot.productId}
                onChange={event =>
                  setSlots(prev =>
                    prev.map((entry, i) => (i === index ? { ...entry, productId: event.target.value } : entry)),
                  )
                }
              >
                {pool.map(product => (
                  <option key={product.id} value={product.id}>
                    {product.label}
                  </option>
                ))}
              </select>
              {slots.length > 2 && (
                <button
                  type="button"
                  className="mix-slot-remove"
                  aria-label={`Retirer le produit ${index + 1}`}
                  onClick={() => setSlots(prev => prev.filter((_, i) => i !== index))}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            <label className="mix-slot-ratio">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label={`Proportion du produit ${index + 1}`}
                value={slot.weight}
                onChange={event => {
                  const weight = Number(event.target.value);
                  setSlots(prev => prev.map((entry, i) => (i === index ? { ...entry, weight } : entry)));
                }}
              />
              <output>{pct} %</output>
            </label>
          </div>
        );
      })}

      <label className="mix-palette-label">
        Nom de la teinte (optionnel)
        <input
          type="text"
          maxLength={64}
          placeholder={mixed?.product.label ?? 'Mélange sur mesure'}
          value={customLabel}
          onChange={event => setCustomLabel(event.target.value)}
        />
      </label>

      <div className="mix-palette-actions">
        {slots.length < 3 && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              const third = pool.find(p => p.id.startsWith('highlighter')) ?? pool[2] ?? pool[0]!;
              setSlots(prev => [...prev, { productId: third.id, weight: 20 }]);
            }}
          >
            + 3e teinte
          </button>
        )}
        <button
          type="button"
          className="primary-button"
          disabled={!ready || !canAddProducts || kitFull || !mixed}
          onClick={() => {
            if (!mixed || kitFull) return;
            onAddProduct(mixed.product);
            onClose();
          }}
        >
          Ajouter à la trousse
        </button>
      </div>
      {(!canAddProducts || kitFull) && (
        <p className="microcopy">
          {kitFull
            ? 'Trousse complète (32 produits maximum).'
            : 'Ouvrez une étude récente pour ajouter des produits sur mesure à la trousse.'}
        </p>
      )}
    </section>
  );
}
