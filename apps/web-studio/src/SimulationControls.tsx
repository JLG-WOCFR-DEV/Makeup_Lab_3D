import { useStudioReading, type StudioReadings } from './studio-readings';
import { Play, Pause, FastForward } from 'lucide-react';
import type { StudioSnapshot } from './studio';
import { FILM_HZ } from '../../../packages/paint-engine/src/film';
interface Props {
  ready: boolean;
  snapshot: StudioSnapshot;
  readings?: StudioReadings;
  onToggle: () => void;
  onAdvance: () => void;
  onFlow: (enabled: boolean) => void;
}
export function SimulationControls({ ready, snapshot, readings, onToggle, onAdvance, onFlow }: Props) {
  const time = useStudioReading(readings, value => (value.simulationTick / FILM_HZ).toFixed(1), snapshot);
  return (
    <section className="simulation-controls" aria-label="Évolution de la matière">
      <div className="supply-heading">
        <h3>Temps de matière</h3>
        <output aria-label="Temps de simulation">{time} s</output>
      </div>
      <div className="simulation-actions">
        <button
          className="secondary-button"
          disabled={!ready}
          onClick={onToggle}
          aria-pressed={snapshot.simulationPlaying}
        >
          {snapshot.simulationPlaying ? <Pause size={14} /> : <Play size={14} />}
          {snapshot.simulationPlaying ? 'Pause' : 'Lire'}
        </button>
        <button
          className="secondary-button"
          disabled={!ready}
          onClick={onAdvance}
          aria-label="Faire évoluer la matière de 30 secondes"
        >
          <FastForward size={14} />
          +30 s
        </button>
      </div>
      <label className="flow-toggle">
        <input
          type="checkbox"
          checked={snapshot.surfaceFlowEnabled}
          disabled={!ready}
          onChange={e => onFlow(e.target.checked)}
        />
        <span>Étalement des films</span>
      </label>
      <p className="microcopy">
        Les films humides peuvent s’étaler. Le séchage conserve le pigment ; la poudre reste en place.
      </p>
    </section>
  );
}
