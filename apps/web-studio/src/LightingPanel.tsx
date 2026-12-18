import { lazy, Suspense, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { Palette, RotateCcw, Sun } from 'lucide-react';
import type { FxMoodTarget } from './fx-mood';
import { clampDirectLight, DIRECT_LIGHT_LIMITS, type DirectLightAngles } from './liquid-glass';
import './lighting-panel.css';

const FxMoodControls = lazy(() => import('./FxMoodControls'));

export interface LightingPanelProps {
  ready: boolean;
  angles: DirectLightAngles;
  hasOverride: boolean;
  presetLabel: string;
  onChange: (angles: DirectLightAngles) => void;
  onReset: () => void;
  /** fx-mood-v2 : ambiance de soirée (contre-jour teinté, décor sombre) ; absente, la carte n'est pas montrée. */
  onFxMood?: FxMoodTarget['setFxMood'];
}

const toPct = (value: number, min: number, max: number) => ((value - min) / (max - min)) * 100;

/**
 * Contrôle interactif intégré à l'étape Éclairage (lot 41c) : oriente en direct la lumière principale
 * (azimut / élévation) sans passer par le raccourci L, tout en partageant l'état exact de DirectLightPad.
 */
export default function LightingPanel({
  ready,
  angles,
  hasOverride,
  presetLabel,
  onChange,
  onReset,
  onFxMood,
}: LightingPanelProps) {
  const domeRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = domeRef.current?.getBoundingClientRect();
    if (!rect || !ready) return;
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const azimuth =
      DIRECT_LIGHT_LIMITS.azimuth.min + nx * (DIRECT_LIGHT_LIMITS.azimuth.max - DIRECT_LIGHT_LIMITS.azimuth.min);
    const elevation =
      DIRECT_LIGHT_LIMITS.elevation.max - ny * (DIRECT_LIGHT_LIMITS.elevation.max - DIRECT_LIGHT_LIMITS.elevation.min);
    onChange(clampDirectLight({ azimuth, elevation }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!ready) return;
    const step = event.shiftKey ? 15 : 5;
    if (event.key === 'ArrowLeft') onChange(clampDirectLight({ ...angles, azimuth: angles.azimuth - step }));
    else if (event.key === 'ArrowRight') onChange(clampDirectLight({ ...angles, azimuth: angles.azimuth + step }));
    else if (event.key === 'ArrowUp') onChange(clampDirectLight({ ...angles, elevation: angles.elevation + step }));
    else if (event.key === 'ArrowDown') onChange(clampDirectLight({ ...angles, elevation: angles.elevation - step }));
    else return;
    event.preventDefault();
  };

  const lx = toPct(angles.azimuth, DIRECT_LIGHT_LIMITS.azimuth.min, DIRECT_LIGHT_LIMITS.azimuth.max);
  const ly = 100 - toPct(angles.elevation, DIRECT_LIGHT_LIMITS.elevation.min, DIRECT_LIGHT_LIMITS.elevation.max);

  return (
    <>
      <section className="lighting-direction-card" aria-label="Direction de la lumière principale">
        <div className="lighting-direction-head">
          <h3>
            <Sun size={15} aria-hidden="true" /> Direction de la lumière
          </h3>
          <span className="lighting-direction-shortcut" title="Raccourci partout dans le studio">
            <kbd>L</kbd>
          </span>
        </div>
        <div
          ref={domeRef}
          role="slider"
          tabIndex={ready ? 0 : -1}
          aria-label="Orientation de la lumière principale (azimut et élévation)"
          aria-valuemin={DIRECT_LIGHT_LIMITS.azimuth.min}
          aria-valuemax={DIRECT_LIGHT_LIMITS.azimuth.max}
          aria-valuenow={Math.round(angles.azimuth)}
          aria-valuetext={`Azimut ${Math.round(angles.azimuth)}°, hauteur ${Math.round(angles.elevation)}°`}
          aria-disabled={!ready || undefined}
          className="lighting-direction-dome"
          style={{ '--lx': `${lx}%`, '--ly': `${ly}%` } as Record<string, string>}
          onPointerDown={e => {
            if (!ready || e.button !== 0) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromPointer(e);
          }}
          onPointerMove={e => {
            if (dragging.current) updateFromPointer(e);
          }}
          onPointerUp={e => {
            dragging.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
          onKeyDown={onKeyDown}
        >
          <span className="lighting-direction-handle" style={{ left: `${lx}%`, top: `${ly}%` }} aria-hidden="true" />
        </div>
        <div className="lighting-direction-readout">
          <span>Azimut : {Math.round(angles.azimuth)}°</span>
          <span>Hauteur : {Math.round(angles.elevation)}°</span>
        </div>
        <button
          type="button"
          className="secondary-button lighting-direction-reset"
          disabled={!ready || !hasOverride}
          onClick={onReset}
        >
          <RotateCcw size={14} aria-hidden="true" /> Rétablir ({presetLabel})
        </button>
      </section>
      {onFxMood && (
        <section className="lighting-direction-card" aria-label="Ambiance de soirée">
          <div className="lighting-direction-head">
            <h3>
              <Palette size={15} aria-hidden="true" /> Ambiance de soirée
            </h3>
          </div>
          <p className="lighting-mood-hint">
            Contre-jour teinté, paillettes accordées et décor sombre. Remplace l’éclairage {presetLabel} tant qu’elle
            est posée.
          </p>
          <Suspense fallback={null}>
            <FxMoodControls ready={ready} onFxMood={onFxMood} />
          </Suspense>
        </section>
      )}
    </>
  );
}
