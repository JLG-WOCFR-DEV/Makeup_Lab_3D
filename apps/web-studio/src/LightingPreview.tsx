import { lightingPreset, type LightingPreset } from './lighting';
import { LightingIllustration } from './LightingIllustration';

/** Bouton d'aperçu compact dans les réglages Éclairage ; séparé de LightingGuide pour le chargement à la demande. */
export function LightingPreview({ preset, onOpen }: { preset: LightingPreset; onOpen: () => void }) {
  const definition = lightingPreset(preset);
  return (
    <button
      type="button"
      className="lighting-preview"
      onClick={onOpen}
      onKeyDown={event => event.stopPropagation()}
      aria-label={`Comprendre l’éclairage : ${definition.label}`}
    >
      <span aria-hidden="true">
        <LightingIllustration preset={definition} compact />
      </span>
      <span>
        <strong>{definition.label}</strong>
        <small>Voir la scène et ses lumières</small>
      </span>
    </button>
  );
}
