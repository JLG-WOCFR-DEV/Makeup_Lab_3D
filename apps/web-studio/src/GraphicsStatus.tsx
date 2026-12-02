import { useStudioReading, type StudioReadings } from './studio-readings';
import { GRAPHICS_LEVELS, type GraphicsLevel } from './graphics-quality';

/** Indication compacte ; les réglages restent dans le panneau Rendu. */
export function GraphicsStatus({
  level = 'high',
  autoQuality = 5,
  readings,
  ready,
  onOpen,
}: {
  level?: GraphicsLevel;
  autoQuality?: number;
  readings: StudioReadings;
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
      <FrameRate readings={readings} ready={ready} />
    </button>
  );
}

function FrameRate({ readings, ready }: { readings: StudioReadings; ready: boolean }) {
  const rate = useStudioReading(readings, value => (value.renderIdle ? 'Repos' : Math.round(value.fps)));
  if (rate === 'Repos')
    return (
      <span className="frame-rate" title="Rendu au repos">
        Repos
      </span>
    );
  const measured = ready && rate > 0;
  return (
    <span
      className="frame-rate"
      aria-label={measured ? `${rate} images par seconde` : 'Cadence en attente'}
      title="Cadence médiane mesurée sur les dernières images"
    >
      {measured ? rate : '—'} <small>FPS</small>
    </span>
  );
}
