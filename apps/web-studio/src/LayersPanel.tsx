import { ChevronRight, Eye, EyeOff, Layers, Trash2 } from 'lucide-react';
import { REGION_LABELS, type CosmeticProduct, type MakeupLayer } from '../../../packages/domain/src';
import { productSwatch } from './kit';
import { shadeAlternatives } from './shade-alternatives';

export interface LayerClearTarget {
  ids: string[];
  label: string;
  scope: 'zone' | 'product';
}
export interface LayerControls {
  painted: ReadonlySet<string> | undefined;
  onOpacity: (id: string, opacity: number) => void;
  onClear: (target: LayerClearTarget) => void;
  /** shade-swap-v1 : remplace la teinte d'un produit posé ; les mêmes gestes sont rejoués. Absent : pas de proposition. */
  onSwapShade?: (productId: string, shade: CosmeticProduct) => void;
}
interface Props {
  layers: MakeupLayer[];
  ready: boolean;
  onToggle: (id: string) => void;
  /** Produits de l'étude : permet d'afficher la pastille de couleur à côté de chaque groupe. */
  products?: readonly CosmeticProduct[];
  /** Produit tenu par le pinceau : son groupe est signalé. */
  activeProductId?: string;
  /** Prendre le produit d'un calque au pinceau, avec son applicateur (pinceau, rouge, crayon…). */
  onSelect?: (layer: MakeupLayer) => void;
  controls?: LayerControls;
}

/**
 * Calques regroupés par produit ; le panneau et chaque produit sont repliés à l'ouverture pour laisser la place aux
 * réglages. Cliquer une zone prend son produit au pinceau ; l'œil à côté affiche ou masque la zone.
 */
export function LayersPanel({ layers, products, ready, onToggle, activeProductId, onSelect, controls }: Props) {
  const groups = new Map<string, MakeupLayer[]>();
  for (const layer of layers) groups.set(layer.productId, [...(groups.get(layer.productId) ?? []), layer]);
  const byId = new Map((products ?? []).map(product => [product.id, product]));
  const shown = layers.filter(layer => layer.visible).length;
  return (
    <details className="layers-section">
      <summary className="section-heading">
        <h3>
          <ChevronRight size={14} className="fold-mark" aria-hidden="true" />
          <Layers size={14} />
          Calques
        </h3>
        <span>{shown === layers.length ? layers.length : `${shown} / ${layers.length}`}</span>
      </summary>
      {onSelect && layers.length > 0 && (
        <p className="microcopy layers-hint">Touchez une zone pour reprendre son produit au pinceau.</p>
      )}
      {[...groups].map(([productId, entries]) => {
        const name = entries[0]!.label.split(' / ')[0]!,
          visible = entries.filter(layer => layer.visible).length,
          all = visible === entries.length;
        const active = productId === activeProductId,
          product = byId.get(productId);
        // Le bouton du produit aligne toutes ses zones : tout afficher, ou tout masquer s'il l'est déjà.
        const toggleAll = () => {
          for (const layer of entries) if (layer.visible === all) onToggle(layer.id);
        };
        return (
          <details key={productId} className={`layer-group ${active ? 'is-active' : ''}`}>
            <summary>
              <ChevronRight size={13} className="fold-mark" aria-hidden="true" />
              {product && (
                <i
                  className={`layer-swatch swatch-${product.family}`}
                  style={{ background: productSwatch(product) }}
                  aria-hidden="true"
                />
              )}
              <span>
                {name}
                <small>
                  {active ? 'Au pinceau · ' : ''}
                  {entries.length} zone{entries.length > 1 ? 's' : ''}
                  {visible < entries.length ? ` · ${visible} visible${visible > 1 ? 's' : ''}` : ''}
                </small>
              </span>
              <button
                disabled={!ready}
                aria-label={`${all ? 'Masquer' : 'Afficher'} ${name} sur toutes ses zones`}
                aria-pressed={all}
                onClick={event => {
                  event.preventDefault();
                  toggleAll();
                }}
              >
                {visible ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </summary>
            <ul className="layer-list">
              {entries.map(layer => (
                <li key={layer.id}>
                  <div className="layer-row">
                    {onSelect ? (
                      <>
                        <button
                          className="layer-select"
                          disabled={!ready}
                          aria-current={active ? 'true' : undefined}
                          aria-label={`Reprendre ${name} au pinceau (${REGION_LABELS[layer.region]})`}
                          onClick={() => onSelect(layer)}
                        >
                          <span>{REGION_LABELS[layer.region]}</span>
                        </button>
                        <button
                          className="layer-eye"
                          disabled={!ready}
                          aria-label={`${layer.visible ? 'Masquer' : 'Afficher'} ${layer.label}`}
                          aria-pressed={layer.visible}
                          onClick={() => onToggle(layer.id)}
                        >
                          {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                        </button>
                      </>
                    ) : (
                      <button
                        disabled={!ready}
                        aria-label={`${layer.visible ? 'Masquer' : 'Afficher'} ${layer.label}`}
                        aria-pressed={layer.visible}
                        onClick={() => onToggle(layer.id)}
                      >
                        {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                        <span>{REGION_LABELS[layer.region]}</span>
                      </button>
                    )}
                    {controls && (
                      <button
                        type="button"
                        className="layer-eye layer-erase"
                        disabled={!ready || !controls.painted?.has(layer.id)}
                        aria-label={`Effacer ${layer.label}…`}
                        title="Effacer cette zone…"
                        onClick={() => controls.onClear({ ids: [layer.id], label: layer.label, scope: 'zone' })}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {controls && (
                    <label className="layer-opacity">
                      <span aria-hidden="true">
                        Opacité <span>{Math.round(layer.opacity * 100)} %</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(layer.opacity * 100)}
                        disabled={!ready}
                        aria-label={`Opacité de ${layer.label}`}
                        aria-valuetext={`${Math.round(layer.opacity * 100)} %`}
                        onChange={event => controls.onOpacity(layer.id, event.currentTarget.valueAsNumber / 100)}
                      />
                    </label>
                  )}
                </li>
              ))}
            </ul>
            {controls?.onSwapShade && product && (
              <ShadeSwap
                product={product}
                study={products ?? []}
                name={name}
                ready={ready}
                onSwap={controls.onSwapShade}
              />
            )}
            {controls && (
              <button
                type="button"
                className="layer-clear-product"
                disabled={!ready || !entries.some(layer => controls.painted?.has(layer.id))}
                aria-label={`Effacer ${name} sur toutes ses zones…`}
                onClick={() => controls.onClear({ ids: entries.map(layer => layer.id), label: name, scope: 'product' })}
              >
                Effacer le produit…
              </button>
            )}
          </details>
        );
      })}
    </details>
  );
}

/** Autres teintes de la même sorte ; un clic rejoue les gestes du produit avec la teinte choisie (annulable). */
function ShadeSwap({
  product,
  study,
  name,
  ready,
  onSwap,
}: {
  product: CosmeticProduct;
  study: readonly CosmeticProduct[];
  name: string;
  ready: boolean;
  onSwap: (productId: string, shade: CosmeticProduct) => void;
}) {
  const alternatives = shadeAlternatives(product, study);
  if (!alternatives.length) return null;
  return (
    <details className="shade-swap">
      <summary>
        <ChevronRight size={13} className="fold-mark" aria-hidden="true" />
        Changer de teinte
      </summary>
      <p className="microcopy">
        Les gestes de {name} sont rejoués avec la teinte choisie. Annuler revient à la précédente.
      </p>
      <ul className="shade-swap-list">
        {alternatives.map(({ shade, label, refusal }) => (
          <li key={shade.id}>
            <button
              type="button"
              disabled={!ready || !!refusal}
              aria-label={`Remplacer ${name} par ${label}${refusal ? ` — ${refusal}` : ''}`}
              title={refusal ?? undefined}
              onClick={() => onSwap(product.id, shade)}
            >
              <i
                className={`layer-swatch swatch-${shade.family}`}
                style={{ background: productSwatch(shade) }}
                aria-hidden="true"
              />
              <span>
                {label}
                {refusal && <small>{refusal}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
