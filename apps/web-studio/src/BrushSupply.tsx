import { RotateCw } from 'lucide-react';
import type { StudioOptions } from './studio';

interface Props {
  ready: boolean; reserve: number; options: StudioOptions;
  onOptions: (patch: Partial<StudioOptions>) => void; onRefill: () => void;
}
export function BrushSupply({ ready, reserve, options, onOptions, onRefill }: Props) {
  const canDeposit = ready && options.tool === 'deposit';
  return <section className="brush-supply" aria-label="Charge du pinceau">
    <div className="supply-heading"><h3>Réserve du pinceau</h3><output>{Math.ceil(reserve * 100)} %</output></div>
    <progress max={1} value={reserve} aria-label="Réserve du pinceau" />
    <button className="secondary-button refill-button" disabled={!ready} onClick={onRefill}><RotateCw size={15} />Recharger</button>
    <label className="range-label" htmlFor="brush-load"><span>Charge à la recharge</span><output>{Math.round((options.brushLoad ?? .65) * 100)} <small>%</small></output></label>
    <input id="brush-load" aria-label="Charge à la recharge" aria-valuetext={`${Math.round((options.brushLoad ?? .65) * 100)} %`} type="range" min=".05" max="1" step=".05" value={options.brushLoad ?? .65} onChange={e => onOptions({ brushLoad: Number(e.target.value) })} disabled={!ready} />
    <label className="range-label" htmlFor="brush-flow"><span>Débit</span><output>{(options.flow ?? 1).toFixed(1)} <small>×</small></output></label>
    <input id="brush-flow" aria-label="Débit" aria-valuetext={`${(options.flow ?? 1).toFixed(1)} fois`} type="range" min=".1" max="2" step=".1" value={options.flow ?? 1} onChange={e => onOptions({ flow: Number(e.target.value) })} disabled={!canDeposit} />
    <p className="microcopy">{reserve === 0 ? 'Pinceau vide. Rechargez pour déposer.' : 'La réserve diminue avec le dépôt. Un geste lent dépose davantage.'}</p>
  </section>;
}
