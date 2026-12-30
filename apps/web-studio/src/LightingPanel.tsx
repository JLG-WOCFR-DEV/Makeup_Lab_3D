import { lazy, Suspense, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { Contrast, Palette, RotateCcw, Sun, SunDim } from 'lucide-react';
import type { FxMoodTarget } from './fx-mood';
import type { LightTouch } from './lighting';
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
  /** light-touch-v1 : taille de la source et lumière renvoyée en face d'elle. */
  touch: LightTouch;
  onTouch: (touch: LightTouch) => void;
  /** face-shadow-v1 : ombres du visage sur lui-même. */
  faceShadow: boolean;
  onFaceShadow: (on: boolean) => void;
  /** fx-mood-v2 : ambiance de soirée (contre-jour teinté, décor sombre) ; absente, la carte n'est pas montrée. */
  onFxMood?: FxMoodTarget['setFxMood'];
  /** Vue en noir et blanc : juge les valeurs, sans rien changer au look ni aux exports. */
  greyValues: boolean;
  onGreyValues: (on: boolean) => void;
}

const softnessText = (value: number) =>
    Math.abs(value) < 0.04
      ? 'D’origine'
      : value > 0
        ? `Plus douce, ${Math.round(value * 100)} %`
        : `Plus dure, ${Math.round(-value * 100)} %`,
  fillText = (value: number) =>
    Math.abs(value) < 0.04
      ? 'Aucun'
      : value > 0
        ? `Réflecteur, ${Math.round(value * 100)} %`
        : `Panneau noir, ${Math.round(-value * 100)} %`;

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
  touch,
  onTouch,
  faceShadow,
  onFaceShadow,
  onFxMood,
  greyValues,
  onGreyValues,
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
      <section className="lighting-direction-card" aria-label="Ombres">
        <div className="lighting-direction-head">
          <h3>
            <SunDim size={15} aria-hidden="true" /> Ombres
          </h3>
        </div>
        <button
          type="button"
          className="secondary-button lighting-direction-reset lighting-values-toggle"
          aria-pressed={faceShadow}
          disabled={!ready}
          onClick={() => onFaceShadow(!faceShadow)}
        >
          Ombres du visage
        </button>
        <p className="lighting-values-hint">Sous le nez, sous la lèvre et sous le menton.</p>
        {(
          [
            ['softness', 'Douceur', softnessText, 'Dure', 'Douce'],
            ['fill', 'Débouchage', fillText, 'Noir', 'Réflecteur'],
          ] as const
        ).map(([key, label, text, low, high]) => (
          <label key={key} className="lighting-touch">
            <span>
              {label} <output>{text(touch[key])}</output>
            </span>
            <input
              type="range"
              aria-label={label}
              min={-1}
              max={1}
              step={0.05}
              value={touch[key]}
              disabled={!ready}
              aria-valuetext={text(touch[key])}
              onChange={e => {
                const value = Number(e.target.value);
                onTouch({ ...touch, [key]: Math.abs(value) < 0.04 ? 0 : value });
              }}
            />
            <span className="lighting-touch-ends" aria-hidden="true">
              <span>{low}</span>
              <span>{high}</span>
            </span>
          </label>
        ))}
      </section>
      <section className="lighting-direction-card" aria-label="Vue en noir et blanc">
        <button
          type="button"
          className="secondary-button lighting-direction-reset lighting-values-toggle"
          aria-pressed={greyValues}
          disabled={!ready}
          onClick={() => onGreyValues(!greyValues)}
        >
          <Contrast size={14} aria-hidden="true" /> Voir en noir et blanc
        </button>
        <p className="lighting-values-hint">
          Pour juger les ombres et les contrastes. Les images exportées restent en couleurs.
        </p>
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
