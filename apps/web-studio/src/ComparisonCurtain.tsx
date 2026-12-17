import { useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

export function ComparisonCurtain({
  children,
  slider,
  hidden = false,
  position,
  labels = ['Avant', 'Après'],
}: {
  children: ReactNode;
  slider?: RefObject<HTMLInputElement | null>;
  hidden?: boolean;
  position?: { value: number; onChange: (value: number) => void };
  /** Libellés des deux côtés (gauche, droite). */
  labels?: readonly [string, string];
}) {
  const [localSplit, setLocalSplit] = useState(50);
  const split = position?.value ?? localSplit;
  const atEdge = split === 0 || split === 100;
  const handle = `calc(${split}% - ${split * 0.44}px + 22px)`;
  return (
    <div
      className="comparison-overlay"
      hidden={hidden}
      style={{ '--handle': handle, '--split': atEdge ? `${split}%` : handle } as CSSProperties}
    >
      {children}
      <div className="comparison-labels" aria-hidden="true">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
      {!atEdge && <div className="comparison-divider" aria-hidden="true" />}
      <input
        ref={slider}
        className="comparison-slider"
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label="Position du rideau"
        aria-valuetext={`${split} % ${labels[0].toLowerCase()}, ${100 - split} % ${labels[1].toLowerCase()}`}
        onChange={event => (position?.onChange ?? setLocalSplit)(event.currentTarget.valueAsNumber)}
      />
      <ChevronsLeftRight className="comparison-handle-mark" size={20} aria-hidden="true" />
    </div>
  );
}
