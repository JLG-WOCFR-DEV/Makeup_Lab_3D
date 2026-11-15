import { ChevronRight, Eye, EyeOff, Layers } from 'lucide-react';
import { REGION_LABELS, type MakeupLayer } from '../../../packages/domain/src';

interface Props { layers: MakeupLayer[]; ready: boolean; onToggle: (id: string) => void }

/** Calques regroupés par produit ; le panneau et chaque produit sont repliés à l'ouverture pour laisser la place aux réglages. */
export function LayersPanel({ layers, ready, onToggle }: Props) {
  const groups = new Map<string, MakeupLayer[]>();
  for (const layer of layers) groups.set(layer.productId, [...groups.get(layer.productId) ?? [], layer]);
  const shown = layers.filter(layer => layer.visible).length;
  return <details className="layers-section">
    <summary className="section-heading"><h3><ChevronRight size={14} className="fold-mark" aria-hidden="true" /><Layers size={14} />Calques</h3><span>{shown === layers.length ? layers.length : `${shown} / ${layers.length}`}</span></summary>
    {[...groups].map(([productId, entries]) => {
      const name = entries[0]!.label.split(' / ')[0]!, visible = entries.filter(layer => layer.visible).length, all = visible === entries.length;
      // Le bouton du produit aligne toutes ses zones : tout afficher, ou tout masquer s'il l'est déjà.
      const toggleAll = () => { for (const layer of entries) if (layer.visible === all) onToggle(layer.id); };
      return <details key={productId} className="layer-group">
        <summary><ChevronRight size={13} className="fold-mark" aria-hidden="true" /><span>{name}<small>{entries.length} zone{entries.length > 1 ? 's' : ''}{visible < entries.length ? ` · ${visible} visible${visible > 1 ? 's' : ''}` : ''}</small></span>
          <button disabled={!ready} aria-label={`${all ? 'Masquer' : 'Afficher'} ${name} sur toutes ses zones`} aria-pressed={all} onClick={event => { event.preventDefault(); toggleAll(); }}>{visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
        </summary>
        <ul className="layer-list">{entries.map(layer => <li key={layer.id}><button disabled={!ready} aria-label={`${layer.visible ? 'Masquer' : 'Afficher'} ${layer.label}`} aria-pressed={layer.visible} onClick={() => onToggle(layer.id)}>{layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}<span>{REGION_LABELS[layer.region]}</span></button></li>)}</ul>
      </details>;
    })}
  </details>;
}
