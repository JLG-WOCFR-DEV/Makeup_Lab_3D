import { useRef, useState } from 'react';
import { ChevronRight, Eye, EyeOff, Focus, Layers, Link2, Lock, LockOpen, Trash2 } from 'lucide-react';
import { REGION_LABELS, type CosmeticProduct, type MakeupLayer } from '../../../packages/domain/src';
import { productSwatch, swatchClass } from './kit';
import { shadeAlternatives } from './shade-alternatives';
import { linkedLayers, type LayerLock, type LayerSessionView } from './layer-session';

export interface LayerClearTarget {
  ids: string[];
  label: string;
  scope: 'zone' | 'product';
}
export interface LayerControls {
  painted: ReadonlySet<string> | undefined;
  onOpacity: (id: string, opacity: number) => void;
  /** Fin d'un réglage d'opacité : le suivant s'annulera à part. */
  onOpacityEnd?: () => void;
  onClear: (target: LayerClearTarget) => void;
  /** shade-swap-v1 : remplace la teinte d'un produit posé ; les mêmes gestes sont rejoués. Absent : pas de proposition. */
  onSwapShade?: (productId: string, shade: CosmeticProduct) => void;
  /** layer-session-v1 : isoler, verrouiller, lier et essayer une teinte, le temps de la session. Absent : non proposés. */
  session?: LayerSessionView;
  onIsolate?: (ids: readonly string[] | null, label: string) => void;
  onLock?: (target: LayerLock, locked: boolean) => void;
  onLink?: (linked: boolean) => void;
  onPreviewShade?: (productId: string, shade: CosmeticProduct | null) => void;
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
  /** Menu Calques du bureau : panneau déplié d'emblée (son propre en-tête le nomme). */
  open?: boolean;
}

/**
 * Calques regroupés par produit ; le panneau et chaque produit sont repliés à l'ouverture pour laisser la place aux
 * réglages. Cliquer une zone prend son produit au pinceau ; l'œil à côté affiche ou masque la zone.
 */
export function LayersPanel({ layers, products, ready, onToggle, activeProductId, onSelect, controls, open }: Props) {
  const popup = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<MakeupLayer | null>(null);
  const openActions = (layer: MakeupLayer, anchor: HTMLElement) => {
    setTarget(layer);
    const menu = popup.current;
    if (!menu) return;
    menu.showPopover();
    const box = anchor.getBoundingClientRect();
    menu.style.left = Math.max(0, Math.min(box.left, innerWidth - menu.offsetWidth)) + 'px';
    menu.style.top = Math.max(0, Math.min(box.bottom, innerHeight - menu.offsetHeight)) + 'px';
    requestAnimationFrame(() => menu.querySelector('button')?.focus());
  };
  const groups = new Map<string, MakeupLayer[]>();
  for (const layer of layers) groups.set(layer.productId, [...(groups.get(layer.productId) ?? []), layer]);
  const byId = new Map((products ?? []).map(product => [product.id, product]));
  const shown = layers.filter(layer => layer.visible).length;
  const session = controls?.session;
  const isolatedAre = (entries: readonly MakeupLayer[]) =>
    session?.isolated?.length === entries.length && entries.every(layer => session.isolated!.includes(layer.id));
  const isLocked = (layer: MakeupLayer) =>
    !!session && (session.lockedProducts.includes(layer.productId) || session.lockedRegions.includes(layer.region));
  return (
    <details className="layers-section" open={open}>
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
      {session && layers.length > 0 && (
        <button
          type="button"
          className="layer-link"
          disabled={!ready}
          aria-pressed={session.linked}
          title="L’opacité réglée d’un côté s’applique aussi à l’autre côté du même produit"
          onClick={() => controls.onLink?.(!session.linked)}
        >
          <Link2 size={14} aria-hidden="true" />
          <span>Lier gauche et droite</span>
          <b aria-hidden="true">{session.linked ? 'Oui' : 'Non'}</b>
        </button>
      )}
      {[...groups].map(([productId, entries]) => {
        const name = entries[0]!.label.split(' / ')[0]!,
          visible = entries.filter(layer => layer.visible).length,
          all = visible === entries.length;
        const active = productId === activeProductId,
          product = byId.get(productId);
        const productLocked = !!session?.lockedProducts.includes(productId),
          anyLocked = entries.some(isLocked),
          isolated = isolatedAre(entries);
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
                  className={swatchClass('layer-swatch', product)}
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
                  {productLocked ? ' · verrouillé' : ''}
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
            {session && (
              <div className="layer-tools">
                <button
                  type="button"
                  disabled={!ready}
                  aria-pressed={isolated}
                  aria-label={`Isoler ${name}`}
                  onClick={() => controls.onIsolate?.(isolated ? null : entries.map(layer => layer.id), name)}
                >
                  <Focus size={14} aria-hidden="true" />
                  Isoler
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  aria-pressed={productLocked}
                  aria-label={`Verrouiller ${name} sur toutes ses zones`}
                  onClick={() => controls.onLock?.({ productId }, !productLocked)}
                >
                  {productLocked ? <Lock size={14} aria-hidden="true" /> : <LockOpen size={14} aria-hidden="true" />}
                  {productLocked ? 'Verrouillé' : 'Verrouiller'}
                </button>
              </div>
            )}
            <ul className="layer-list">
              {entries.map(layer => {
                const locked = isLocked(layer),
                  zoneLocked = !!session?.lockedRegions.includes(layer.region),
                  alone = isolatedAre([layer]),
                  twin = session?.linked ? linkedLayers(layers, layer)[1] : undefined,
                  twinLocked = !!twin && isLocked(twin),
                  zone = REGION_LABELS[layer.region];
                return (
                  <li
                    key={layer.id}
                    data-layer={layer.id}
                    className={twin ? 'is-linked' : undefined}
                    onContextMenu={e => {
                      if (ready) {
                        e.preventDefault();
                        openActions(layer, e.currentTarget);
                      }
                    }}
                    onKeyDown={e => {
                      if (ready && e.shiftKey && e.key === 'F10') {
                        e.preventDefault();
                        openActions(layer, e.currentTarget);
                      }
                    }}
                  >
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
                            <span>
                              {zone}
                              {locked && <small>Verrouillé</small>}
                            </span>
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
                          disabled={!ready || locked || !controls.painted?.has(layer.id)}
                          aria-label={`Effacer ${layer.label}…`}
                          title="Effacer cette zone…"
                          onClick={() => controls.onClear({ ids: [layer.id], label: layer.label, scope: 'zone' })}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {controls && (
                      <div className="layer-settings">
                        <label className="layer-opacity">
                          <span aria-hidden="true">
                            Opacité <span>{Math.round(layer.opacity * 100)} %</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(layer.opacity * 100)}
                            disabled={!ready || locked}
                            aria-label={`Opacité de ${layer.label}${twin && !twinLocked ? `, et de ${REGION_LABELS[twin.region]}` : ''}`}
                            aria-valuetext={`${Math.round(layer.opacity * 100)} %`}
                            onChange={event => controls.onOpacity(layer.id, event.currentTarget.valueAsNumber / 100)}
                            onPointerUp={controls.onOpacityEnd}
                            onKeyUp={controls.onOpacityEnd}
                            onBlur={controls.onOpacityEnd}
                          />
                        </label>
                        {session && (
                          <>
                            <button
                              type="button"
                              className="layer-isolate"
                              disabled={!ready}
                              aria-pressed={alone}
                              aria-label={`Isoler ${layer.label}`}
                              title="N’afficher que cette zone, sans rien modifier"
                              onClick={() => controls.onIsolate?.(alone ? null : [layer.id], layer.label)}
                            >
                              <Focus size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="layer-lock"
                              disabled={!ready}
                              aria-pressed={zoneLocked}
                              aria-label={`Verrouiller la zone ${zone} pour tous les produits`}
                              title={`${zoneLocked ? 'Déverrouiller' : 'Verrouiller'} ${zone} pour tous les produits`}
                              onClick={() => controls.onLock?.({ region: layer.region }, !zoneLocked)}
                            >
                              {zoneLocked ? (
                                <Lock size={14} aria-hidden="true" />
                              ) : (
                                <LockOpen size={14} aria-hidden="true" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {twin && (
                      <p className="layer-linked-to">
                        {twinLocked
                          ? `${REGION_LABELS[twin.region]} est verrouillée : elle garde son opacité.`
                          : `S’applique à : ${zone}, ${REGION_LABELS[twin.region]}.`}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {controls?.onSwapShade && product && (
              <ShadeSwap
                product={product}
                study={products ?? []}
                name={name}
                ready={ready}
                zones={entries.map(layer => REGION_LABELS[layer.region])}
                locked={anyLocked}
                tried={session?.shade?.productId === productId ? session.shade.shadeId : null}
                onSwap={controls.onSwapShade}
                onPreview={controls.onPreviewShade}
              />
            )}
            {controls && (
              <button
                type="button"
                className="layer-clear-product"
                disabled={!ready || anyLocked || !entries.some(layer => controls.painted?.has(layer.id))}
                aria-label={`Effacer ${name} sur toutes ses zones…`}
                onClick={() => controls.onClear({ ids: entries.map(layer => layer.id), label: name, scope: 'product' })}
              >
                Effacer le produit…
              </button>
            )}
          </details>
        );
      })}
      <div ref={popup} popover="auto" className="layer-actions" role="group" aria-label="Actions du calque">
        {target && (
          <>
            <strong>{target.label}</strong>
            <button
              disabled={!ready}
              onClick={() => {
                onToggle(target.id);
                popup.current?.hidePopover();
              }}
            >
              {target.visible ? 'Masquer' : 'Afficher'}
            </button>
            {onSelect && (
              <button
                disabled={!ready}
                onClick={() => {
                  onSelect(target);
                  popup.current?.hidePopover();
                }}
              >
                Reprendre au pinceau
              </button>
            )}
            {controls && (
              <button
                disabled={!ready || isLocked(target) || !controls.painted?.has(target.id)}
                onClick={() => {
                  popup.current?.hidePopover();
                  controls.onClear({ ids: [target.id], label: target.label, scope: 'zone' });
                }}
              >
                Effacer la zone…
              </button>
            )}
          </>
        )}
      </div>
    </details>
  );
}

/** Autres teintes de la même sorte ; un clic rejoue les gestes du produit avec la teinte choisie (annulable). */
function ShadeSwap({
  product,
  study,
  name,
  ready,
  zones,
  locked,
  tried,
  onSwap,
  onPreview,
}: {
  product: CosmeticProduct;
  study: readonly CosmeticProduct[];
  name: string;
  ready: boolean;
  zones: string[];
  locked: boolean;
  /** Teinte affichée à l'essai (identifiant du catalogue). */
  tried: string | null;
  onSwap: (productId: string, shade: CosmeticProduct) => void;
  onPreview?: (productId: string, shade: CosmeticProduct | null) => void;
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
        {onPreview && ' « Aperçu » montre la teinte sans rien modifier.'} Zones concernées : {zones.join(', ')}.
        {locked && ' Produit ou zone verrouillé : déverrouillez pour remplacer la teinte.'}
      </p>
      <ul className="shade-swap-list">
        {alternatives.map(({ shade, label, refusal }) => (
          <li key={shade.id}>
            <button
              type="button"
              disabled={!ready || locked || !!refusal}
              aria-label={`Remplacer ${name} par ${label}${refusal ? ` — ${refusal}` : ''}`}
              title={refusal ?? undefined}
              onClick={() => onSwap(product.id, shade)}
            >
              <i
                className={swatchClass('layer-swatch', shade)}
                style={{ background: productSwatch(shade) }}
                aria-hidden="true"
              />
              <span>
                {label}
                {refusal && <small>{refusal}</small>}
              </span>
            </button>
            {onPreview && (
              <button
                type="button"
                className="shade-preview"
                disabled={!ready || !!refusal}
                aria-pressed={tried === shade.id}
                aria-label={`Aperçu de ${label} sur ${name}, sans rien modifier`}
                onClick={() => onPreview(product.id, tried === shade.id ? null : shade)}
              >
                Aperçu
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Rappel d'un aperçu en cours, visible panneau fermé : rien n'est modifié tant que la teinte n'est pas gardée. */
export function LayerPreviewBar({
  session,
  label,
  ready,
  onKeep,
  onLeave,
}: {
  session: LayerSessionView | undefined;
  label: string;
  ready: boolean;
  onKeep: () => void;
  onLeave: () => void;
}) {
  if (!session?.isolated && !session?.shade) return null;
  return (
    <section className="layer-preview" aria-label="Aperçu en cours">
      <p role="status">
        {session.isolated && <span>Vue isolée : {label}.</span>}
        {session.shade && <span>Aperçu : {session.shade.label}.</span>} Rien n’est modifié.
      </p>
      {session.shade && (
        <button
          type="button"
          className="primary-button"
          disabled={!ready || session.lockedProducts.includes(session.shade.productId)}
          onClick={onKeep}
        >
          Garder cette teinte
        </button>
      )}
      <button type="button" className="secondary-button" disabled={!ready} onClick={onLeave}>
        {session.shade ? 'Quitter l’aperçu' : 'Tout réafficher'}
      </button>
    </section>
  );
}
