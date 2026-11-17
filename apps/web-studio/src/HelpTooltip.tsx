import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import './novice-help.css';

/** Aide sans action métier : survol, focus ou bouton tactile ; fermeture native hors clic. */
export function HelpTooltip({ label, text, children }: { label: string; text: string; children?: (descriptionId: string) => ReactNode }) {
  const id = useId(), anchor = useRef<HTMLSpanElement>(null), tip = useRef<HTMLDivElement>(null);
  const pinned = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const cancel = () => clearTimeout(timer.current);
  const hide = () => { cancel(); pinned.current = false; tip.current?.hidePopover(); };
  const show = () => {
    cancel(); const node = tip.current, origin = anchor.current; if (!node || !origin) return;
    node.showPopover();
    const box = origin.getBoundingClientRect(), rect = node.getBoundingClientRect();
    node.style.left = `${Math.max(12, Math.min(box.left, innerWidth - rect.width - 12))}px`;
    node.style.top = `${Math.max(12, Math.min(box.bottom + 6, innerHeight - rect.height - 12))}px`;
  };
  const leave = () => { cancel(); timer.current = setTimeout(() => { if (!pinned.current && !anchor.current?.contains(document.activeElement)) hide(); }, 120); };
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); pinned.current = false; tip.current?.hidePopover(); } };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <span className={children ? 'help-anchor help-anchor-action' : 'help-anchor'} ref={anchor}
    onPointerEnter={event => { if (event.pointerType !== 'touch') show(); }} onPointerLeave={leave}
    onFocus={show} onBlur={leave}>
    {children ? children(id) : <button type="button" className="novice-help" aria-label={`À quoi sert ${label} ?`} aria-describedby={id} aria-expanded={open} aria-controls={id}
      onClick={() => { if (pinned.current) hide(); else { pinned.current = true; show(); } }}><CircleHelp size={17} aria-hidden="true" /></button>}
    <div ref={tip} id={id} className="novice-tooltip" popover="auto" role="tooltip" onPointerEnter={cancel} onPointerLeave={leave}
      onToggle={event => { const visible = event.newState === 'open'; setOpen(visible); if (!visible) pinned.current = false; }}><strong>{label}</strong><p>{text}</p></div>
  </span>;
}
