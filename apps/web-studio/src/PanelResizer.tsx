import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { applyPanelWidth, clampPanelWidth, panelBounds, rememberPanelWidth, type PanelId } from './panel-widths';

const STEP = 16,
  LARGE_STEP = 64;
const available = () => document.documentElement.clientWidth;
// Un second doigt sur la poignée ne doit pas redimensionner la scène sous le pinceau.
const painting = () => !!document.querySelector('.stage:active');

interface Props {
  panel: PanelId;
  label: string;
  /** Sélecteur du panneau mesuré. */ target: string;
  /** 1 si un glissement vers la droite élargit le panneau, -1 sinon. */ direction: 1 | -1;
}
export function PanelResizer({ panel, label, target, direction }: Props) {
  const [width, setWidth] = useState(0),
    [dragging, setDragging] = useState(false);
  const drag = useRef<{ pointer: number; x: number; width: number; current: number } | null>(null);
  const measured = () => Math.round(document.querySelector(target)?.getBoundingClientRect().width ?? 0);
  useEffect(() => {
    const element = document.querySelector(target);
    if (!element) return;
    setWidth(measured());
    const observer = new ResizeObserver(() => setWidth(measured()));
    observer.observe(element);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `measured` ne dépend que de `target`.
  }, [target]);
  const release = () => {
    document.documentElement.classList.remove('is-resizing-panel');
    setDragging(false);
  };
  useEffect(() => () => document.documentElement.classList.remove('is-resizing-panel'), []);

  const [min, max] = panelBounds(panel, available());
  const place = (next: number) => {
    const value = clampPanelWidth(next, panelBounds(panel, available()));
    applyPanelWidth(panel, value);
    return value;
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || painting()) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const current = measured();
    drag.current = { pointer: event.pointerId, x: event.clientX, width: current, current };
    document.documentElement.classList.add('is-resizing-panel');
    setDragging(true);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (active?.pointer === event.pointerId)
      active.current = place(active.width + direction * (event.clientX - active.x));
  };
  const end = () => {
    if (!drag.current) return;
    if (drag.current.current !== drag.current.width) rememberPanelWidth(panel, drag.current.current);
    drag.current = null;
    release();
  };
  const reset = () => {
    applyPanelWidth(panel);
    rememberPanelWidth(panel);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (painting()) return;
    const step = event.shiftKey ? LARGE_STEP : STEP;
    const next =
      event.key === 'ArrowRight'
        ? measured() + direction * step
        : event.key === 'ArrowLeft'
          ? measured() - direction * step
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? Number.MAX_SAFE_INTEGER
              : undefined;
    if (event.key === 'Enter') reset();
    else if (next === undefined) return;
    else rememberPanelWidth(panel, place(next));
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      className={`panel-resizer is-${panel}${dragging ? ' is-dragging' : ''}`}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.min(max, Math.max(min, width))}
      aria-valuetext={`${width} pixels`}
      title="Glisser pour choisir la largeur · double-clic pour revenir à la largeur d’origine"
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={end}
      onDoubleClick={reset}
      onKeyDown={key}
    />
  );
}
