import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { applyFxMood, FX_MOOD, fxMood, fxMoodAt, subscribeFxMood, type FxMoodTarget } from './fx-mood';
import './fx-mood-controls.css';

export interface FxMoodControlsProps {
  ready: boolean;
  /** Pose ou retire l'ambiance sur le studio (`Studio.setFxMood`). */
  onFxMood: FxMoodTarget['setFxMood'];
}

const LAST = FX_MOOD.stops[FX_MOOD.stops.length - 1]!.label.toLowerCase();

/**
 * Ambiance de soirée (fx-mood-v2) : arrêts nommés, curseur continu et retrait. Partagée par l'Atelier FX et l'étape
 * Éclairage ; l'état vit dans le module `fx-mood` (session), le curseur redessine le décor au plus une fois par image.
 */
export default function FxMoodControls({ ready, onFxMood }: FxMoodControlsProps) {
  const applied = useSyncExternalStore(subscribeFxMood, fxMood, fxMood);
  // Valeur affichée tout de suite, appliquée à l'image suivante.
  const [pending, setPending] = useState<number | null | undefined>(undefined);
  const mood = pending === undefined ? applied : pending;
  const frame = useRef(0);
  const onFxMoodRef = useRef(onFxMood);
  useEffect(() => {
    onFxMoodRef.current = onFxMood;
  }, [onFxMood]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const choose = (t: number | null) => {
    setPending(t);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      applyFxMood({ setFxMood: onFxMoodRef.current }, t);
      setPending(undefined);
    });
  };
  return (
    <div className="fx-mood-controls">
      <div className="fx-mood-stops" role="group" aria-label="Ambiance de soirée">
        {FX_MOOD.stops.map((stop, i) => {
          const t = i / (FX_MOOD.stops.length - 1);
          return (
            <button
              key={stop.label}
              type="button"
              aria-pressed={mood === t}
              disabled={!ready}
              onClick={() => choose(t)}
            >
              <span className="fx-mood-dot" style={{ background: stop.bokeh[1] }} aria-hidden="true" />
              {stop.label}
            </button>
          );
        })}
      </div>
      <input
        type="range"
        className="fx-mood-range"
        min={0}
        max={100}
        step={1}
        value={Math.round((mood ?? 0.5) * 100)}
        disabled={!ready}
        aria-label={`Ambiance, d’argent à ${LAST}`}
        aria-valuetext={mood === null ? 'Sans ambiance' : `${fxMoodAt(mood).label} · ${Math.round(mood * 100)} %`}
        onChange={event => choose(Number(event.currentTarget.value) / 100)}
      />
      <button type="button" className="fx-mood-off" disabled={!ready || mood === null} onClick={() => choose(null)}>
        Retirer l’ambiance
      </button>
    </div>
  );
}
