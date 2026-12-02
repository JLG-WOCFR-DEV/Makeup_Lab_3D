import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import './novice-help.css';

/** Délai du survol : une traversée de la souris vers un bouton n’ouvre rien. */
const HOVER_DELAY = 450,
  GAP = 8,
  MARGIN = 12;
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Place l’aide à côté de son origine, sans jamais la recouvrir tant qu’un côté offre la place. */
export function placeTooltip(
  origin: Box,
  size: { width: number; height: number },
  view: { width: number; height: number },
  beside = false,
) {
  const clamp = (value: number, length: number, limit: number) =>
    Math.max(MARGIN, Math.min(value, limit - length - MARGIN));
  const right = origin.right + GAP,
    below = origin.bottom + GAP,
    above = origin.top - GAP - size.height;
  if (beside && right + size.width + MARGIN <= view.width)
    return { left: right, top: clamp(origin.top, size.height, view.height) };
  const left = clamp(origin.left, size.width, view.width);
  if (below + size.height + MARGIN <= view.height) return { left, top: below };
  if (above >= MARGIN) return { left, top: above };
  return { left, top: clamp(below, size.height, view.height) };
}

/** Aide sans action métier : survol bref, focus au clavier ou bouton. Elle n’intercepte aucun clic tant qu’on ne l’a pas ouverte par son bouton. */
export function HelpTooltip({
  label,
  text,
  beside = false,
  children,
}: {
  label: string;
  text: string;
  /** À droite de l’origine, pour un rail vertical. */ beside?: boolean;
  children?: (descriptionId: string) => ReactNode;
}) {
  const id = useId(),
    anchor = useRef<HTMLSpanElement>(null),
    tip = useRef<HTMLDivElement>(null);
  const pinned = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const cancel = () => clearTimeout(timer.current);
  const hide = () => {
    cancel();
    pinned.current = false;
    tip.current?.hidePopover();
  };
  const show = () => {
    if (anchor.current?.closest('[data-guide="false"]')) return;
    cancel();
    const node = tip.current,
      origin = anchor.current;
    if (!node || !origin) return;
    node.toggleAttribute('data-pinned', pinned.current);
    if (!node.matches(':popover-open')) node.showPopover();
    const place = placeTooltip(
      origin.getBoundingClientRect(),
      node.getBoundingClientRect(),
      { width: innerWidth, height: innerHeight },
      beside && innerWidth > 800,
    );
    node.style.left = `${place.left}px`;
    node.style.top = `${place.top}px`;
  };
  const leave = () => {
    cancel();
    if (!pinned.current && !anchor.current?.querySelector(':focus-visible')) hide();
  };
  // Toujours branché : l’événement toggle arrive après l’ouverture, un Échap immédiat lui échapperait.
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && tip.current?.matches(':popover-open')) {
        event.preventDefault();
        event.stopPropagation();
        pinned.current = false;
        tip.current?.hidePopover();
      }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span
      className={children ? 'help-anchor help-anchor-action' : 'help-anchor'}
      ref={anchor}
      onPointerEnter={event => {
        if (event.pointerType !== 'touch') {
          cancel();
          timer.current = setTimeout(show, HOVER_DELAY);
        }
      }}
      onPointerLeave={leave}
      onPointerDown={() => {
        if (children) hide();
      }}
      onClick={() => {
        if (children) hide();
      }}
      onFocus={event => {
        if ((event.target as HTMLElement).matches(':focus-visible')) show();
      }}
      onBlur={() => {
        if (!pinned.current) hide();
      }}
    >
      {children ? (
        children(id)
      ) : (
        <button
          type="button"
          className="novice-help"
          aria-label={`À quoi sert ${label} ?`}
          aria-describedby={id}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            if (pinned.current) hide();
            else {
              pinned.current = true;
              show();
            }
          }}
        >
          <CircleHelp size={17} aria-hidden="true" />
        </button>
      )}
      <div
        ref={tip}
        id={id}
        className="novice-tooltip"
        popover="auto"
        role="tooltip"
        onToggle={event => {
          const visible = event.newState === 'open';
          setOpen(visible);
          if (!visible) pinned.current = false;
        }}
      >
        <strong>{label}</strong>
        <p>{text}</p>
      </div>
    </span>
  );
}
