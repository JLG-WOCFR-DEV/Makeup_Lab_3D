import { useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

export function ComparisonCurtain({
  children,
  slider,
  hidden = false,
}: {
  children: ReactNode;
  slider?: RefObject<HTMLInputElement | null>;
  hidden?: boolean;
}) {
  const [split, setSplit] = useState(50);
  const atEdge = split === 0 || split === 100;
  const position = `calc(${split}% - ${split * 0.44}px + 22px)`;
  return (
    <div
      className="comparison-overlay"
      hidden={hidden}
      style={{ '--handle': position, '--split': atEdge ? `${split}%` : position } as CSSProperties}
    >
      {children}
      <div className="comparison-labels" aria-hidden="true">
        <span>Avant</span>
        <span>Après</span>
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
        aria-valuetext={`${split} % avant, ${100 - split} % après`}
        onChange={event => setSplit(event.currentTarget.valueAsNumber)}
      />
      <ChevronsLeftRight className="comparison-handle-mark" size={20} aria-hidden="true" />
    </div>
  );
}
