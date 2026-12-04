import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { RotateCcw, Sun, X } from 'lucide-react';
import { clampDirectLight, DIRECT_LIGHT_LIMITS, type DirectLightAngles } from './liquid-glass';

export interface DirectLightPadProps {
  solidUi: boolean;
  ready: boolean;
  angles: DirectLightAngles;
  hasOverride: boolean;
  presetLabel: string;
  onChange: (angles: DirectLightAngles) => void;
  onReset: () => void;
  onClose: () => void;
}

const toPct = (value: number, min: number, max: number) => ((value - min) / (max - min)) * 100;

/**
 * Pad dôme « Lumière directe » (lot 34) : oriente en direct l'azimut et l'élévation de la keyLight
 * sans modifier le MakeupLook, avec réinitialisation propre au préréglage courant.
 */
export default function DirectLightPad({
  solidUi,
  ready,
  angles,
  hasOverride,
  presetLabel,
  onChange,
  onReset,
  onClose,
}: DirectLightPadProps) {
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
    <section
      className={`lg-surface lg-light-pad${solidUi ? ' solid-ui' : ''}`}
      role="dialog"
      aria-label="Lumière directe"
    >
      <div className="lg-panel-head">
        <h3>
          <Sun size={14} aria-hidden="true" /> Lumière directe
        </h3>
        <button type="button" className="lg-btn" aria-label="Fermer Lumière directe" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div
        ref={domeRef}
        role="slider"
        tabIndex={0}
        aria-label="Orientation de la lumière principale (azimut et élévation)"
        aria-valuemin={DIRECT_LIGHT_LIMITS.azimuth.min}
        aria-valuemax={DIRECT_LIGHT_LIMITS.azimuth.max}
        aria-valuenow={Math.round(angles.azimuth)}
        aria-valuetext={`Azimut ${Math.round(angles.azimuth)}°, élévation ${Math.round(angles.elevation)}°`}
        className="lg-light-dome"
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
        <span className="lg-light-handle" style={{ left: `${lx}%`, top: `${ly}%` }} aria-hidden="true" />
      </div>

      <div className="lg-light-readout">
        <span>Azimut : {Math.round(angles.azimuth)}°</span>
        <span>Hauteur : {Math.round(angles.elevation)}°</span>
      </div>

      <button type="button" className="lg-chip" disabled={!ready || !hasOverride} onClick={onReset}>
        <RotateCcw size={14} aria-hidden="true" /> Rétablir ({presetLabel})
      </button>
    </section>
  );
}
