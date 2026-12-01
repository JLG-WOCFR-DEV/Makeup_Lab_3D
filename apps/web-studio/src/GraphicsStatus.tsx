import { GRAPHICS_LEVELS, type GraphicsLevel } from './graphics-quality';

/** Indication compacte ; les réglages restent dans le panneau Rendu. */
export function GraphicsStatus({
  level = 'high',
  autoQuality = 5,
  fps,
  ready,
  onOpen,
}: {
  level?: GraphicsLevel;
  autoQuality?: number;
  fps: number;
  ready: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const bars =
    level === 'auto' ? Math.max(1, Math.min(5, autoQuality)) : level === 'high' ? 5 : level === 'medium' ? 3 : 1;
  const label =
    level === 'auto' ? `Auto · niveau ${bars}/5` : (GRAPHICS_LEVELS.find(item => item.id === level)?.label ?? 'Élevé');
  return (
    <button
      className="graphics-status"
      onClick={event => onOpen(event.currentTarget)}
      aria-label={`Graphismes : ${label}. Ouvrir les réglages de rendu.`}
      title={`Graphismes : ${label} · ouvrir les réglages de rendu`}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        {[4, 7, 10, 13, 16].map((height, i) => (
          <rect
            key={height}
            x={1 + i * 4}
            y={18 - height}
            width="2"
            height={height}
            rx="1"
            fill="currentColor"
            opacity={i < bars ? 1 : 0.2}
          />
        ))}
      </svg>
      <span
        className="frame-rate"
        aria-label={ready && fps > 0 ? `${Math.round(fps)} images par seconde` : 'Cadence en attente'}
        title="Cadence médiane mesurée sur les dernières images"
      >
        {ready && fps > 0 ? Math.round(fps) : '—'} <small>FPS</small>
      </span>
    </button>
  );
}
