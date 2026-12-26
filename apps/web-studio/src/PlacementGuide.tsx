import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { choiceLabel, type BeautyAdvice } from './beauty-profile';
import { PlacementOverlay } from './placement-overlay';
import type { Studio } from './studio';
import './guidance.css';
import './beauty-profile.css';

/** Emplacement d'un conseil, en pointillé sur la peau. Affichage seul : les gestes passent au travers, on peint dessus. */
export default function PlacementGuide({
  studio,
  advice,
  onClose,
}: {
  studio: Studio;
  advice: BeautyAdvice;
  onClose: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null),
    overlay = useMemo(() => new PlacementOverlay(studio, advice), [studio, advice]);
  useLayoutEffect(
    () =>
      overlay.follow(() => {
        const rect = layer.current?.getBoundingClientRect(),
          groups = layer.current?.querySelectorAll('g');
        if (!rect || !groups) return;
        overlay.paths(rect.left, rect.top).forEach((path, i) => {
          for (const element of groups[i]?.children ?? []) element.setAttribute('d', path);
        });
      }),
    [overlay],
  );
  // Écran étroit : le gros plan coupe les bandes externes. Reculer une fois, quand la vue s'est posée, jamais pendant un geste.
  useEffect(() => {
    const timer = setTimeout(() => {
        const factor = overlay.recede(20);
        if (factor > 1.01) studio.stepBack(factor);
      }, 700),
      stop = () => clearTimeout(timer);
    window.addEventListener('pointerdown', stop, { capture: true, once: true });
    return () => {
      stop();
      window.removeEventListener('pointerdown', stop, { capture: true });
    };
  }, [studio, overlay]);
  return (
    <>
      <div ref={layer} className="placement-layer" aria-hidden="true">
        <svg>
          {overlay.shapes.map(({ closed }, i) => (
            <g key={`${advice.id}.${i}`} data-blend={!closed || undefined}>
              <path className="placement-halo" />
              <path className="placement-line" />
            </g>
          ))}
        </svg>
      </div>
      <aside className="guidance-card placement-card" aria-label="Emplacement montré sur le visage">
        <p role="status">
          <strong>
            {advice.title} · {choiceLabel(advice.question, advice.choice).toLowerCase()}
          </strong>{' '}
          {advice.where}
        </p>
        <button type="button" aria-label="Masquer l’emplacement" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </aside>
    </>
  );
}
