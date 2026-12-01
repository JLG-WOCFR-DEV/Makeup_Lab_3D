import {
  useEffect,
  useId,
  useRef,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { Minus, Plus } from 'lucide-react';
import type { LightingFraming } from './lighting-previews';
import {
  boundZoom,
  fittedPortrait,
  FULL_PORTRAIT,
  MAX_PORTRAIT_ZOOM,
  moveZoom,
  type ZoomFrame,
  pointerGesture,
  type ZoomPoint,
  type ZoomView,
} from './lighting-zoom';

type ChangeView = Dispatch<SetStateAction<ZoomView>>;

export function LightingZoomControls({
  view,
  frame,
  onChange,
  framing,
  helpId,
}: {
  view: ZoomView;
  frame: ZoomFrame;
  onChange: ChangeView;
  framing: LightingFraming;
  helpId: string;
}) {
  const inputId = useId();
  const changeScale = (scale: number) => {
    const center = { x: frame.width / 2, y: frame.height / 2 };
    onChange(previous => moveZoom(previous, frame, center, center, scale));
  };
  const focus = (zone: 'eyes' | 'lips') => {
    const point = framing[zone];
    if (point) onChange(boundZoom({ ...point, scale: zone === 'eyes' ? 2.5 : 3.5 }, frame));
  };
  return (
    <div className="lighting-zoom-controls">
      <div className="lighting-zoom-range">
        <label htmlFor={inputId}>Zoom synchronisé</label>
        <button
          type="button"
          className="icon-button"
          aria-label="Réduire les deux aperçus"
          disabled={view.scale <= 1}
          onClick={() => changeScale(view.scale - 0.25)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <input
          id={inputId}
          type="range"
          min="100"
          max="400"
          step="1"
          value={Math.round(view.scale * 100)}
          onChange={event => changeScale(Number(event.target.value) / 100)}
          aria-valuetext={`${Math.round(view.scale * 100)} %`}
        />
        <button
          type="button"
          className="icon-button"
          aria-label="Agrandir les deux aperçus"
          disabled={view.scale >= MAX_PORTRAIT_ZOOM}
          onClick={() => changeScale(view.scale + 0.25)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <output htmlFor={inputId} aria-live="off">
          {Math.round(view.scale * 100)} %
        </output>
      </div>
      <div className="lighting-zoom-targets" role="group" aria-label="Cadrage des deux aperçus">
        <button type="button" className="secondary-button" onClick={() => onChange(FULL_PORTRAIT)}>
          Vue entière
        </button>
        <button type="button" className="secondary-button" disabled={!framing.eyes} onClick={() => focus('eyes')}>
          Yeux
        </button>
        <button type="button" className="secondary-button" disabled={!framing.lips} onClick={() => focus('lips')}>
          Lèvres
        </button>
      </div>
      <p id={helpId}>
        Molette ou pincement pour zoomer, glisser pour déplacer les deux images. Au clavier : + / −, flèches et Début.
      </p>
    </div>
  );
}

/** One shared image-space view, independent of lighting and of the Studio camera. */
export function LightingZoomViewport({
  view,
  frame,
  onFrame,
  onChange,
  label,
  helpId,
  busy,
  children,
}: {
  view: ZoomView;
  frame: ZoomFrame;
  onFrame: Dispatch<SetStateAction<ZoomFrame>>;
  onChange: ChangeView;
  label: string;
  helpId: string;
  busy: boolean;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null),
    pointers = useRef(new Map<number, ZoomPoint>());
  useEffect(() => {
    const element = viewport.current!;
    const observer = new ResizeObserver(() =>
      onFrame(previous =>
        previous.width === element.clientWidth && previous.height === element.clientHeight
          ? previous
          : { width: element.clientWidth, height: element.clientHeight },
      ),
    );
    observer.observe(element);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect(),
        size = { width: element.clientWidth, height: element.clientHeight };
      const point = {
        x: event.clientX - box.left - element.clientLeft,
        y: event.clientY - box.top - element.clientTop,
      };
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1);
      onChange(previous =>
        moveZoom(previous, size, point, point, previous.scale * Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.002))),
      );
    };
    const cancel = () => {
      for (const id of pointers.current.keys()) if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
      pointers.current.clear();
    };
    element.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('blur', cancel);
    return () => {
      observer.disconnect();
      element.removeEventListener('wheel', wheel);
      window.removeEventListener('blur', cancel);
      cancel();
    };
  }, [onChange, onFrame]);
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - box.left - event.currentTarget.clientLeft,
      y: event.clientY - box.top - event.currentTarget.clientTop,
    };
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    event.currentTarget.focus({ preventScroll: true });
    pointers.current.set(event.pointerId, point(event));
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const before = pointerGesture([...pointers.current.values()])!;
    pointers.current.set(event.pointerId, point(event));
    const after = pointerGesture([...pointers.current.values()])!;
    onChange(previous =>
      moveZoom(
        previous,
        frame,
        before.center,
        after.center,
        before.distance > 0 && after.distance > 0
          ? (previous.scale * after.distance) / before.distance
          : previous.scale,
      ),
    );
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const keyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    const delta = event.shiftKey ? 60 : 24,
      center = { x: frame.width / 2, y: frame.height / 2 };
    const directions: Record<string, ZoomPoint> = {
      ArrowLeft: { x: delta, y: 0 },
      ArrowRight: { x: -delta, y: 0 },
      ArrowUp: { x: 0, y: delta },
      ArrowDown: { x: 0, y: -delta },
    };
    if (event.key === 'Home') onChange(FULL_PORTRAIT);
    else if (['+', '=', '-', '_'].includes(event.key))
      onChange(previous =>
        moveZoom(
          previous,
          frame,
          center,
          center,
          previous.scale + (event.key === '+' || event.key === '=' ? 0.25 : -0.25),
        ),
      );
    else if (directions[event.key]) {
      const offset = directions[event.key]!;
      onChange(previous => moveZoom(previous, frame, center, { x: center.x + offset.x, y: center.y + offset.y }));
    } else return;
    event.preventDefault();
  };
  const visible = boundZoom(view, frame),
    image = fittedPortrait(frame);
  return (
    <div
      ref={viewport}
      className="lighting-comparison-portrait lighting-zoom-viewport"
      role="group"
      tabIndex={0}
      aria-label={`Aperçu agrandissable : ${label}`}
      aria-describedby={helpId}
      aria-busy={busy}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={event => pointers.current.delete(event.pointerId)}
      onKeyDown={keyboard}
    >
      <div
        className="lighting-zoom-image"
        style={{
          width: image.width,
          height: image.height,
          transform: `scale(${visible.scale}) translate(${-visible.x * 100}%, ${-visible.y * 100}%)`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
