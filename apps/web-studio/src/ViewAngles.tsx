import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { DETAIL_VIEWS, MOUTH_VIEWS, type ViewAngle } from './shortcuts';

interface ViewAnglesProps {
  mobile: boolean;
  ready: boolean;
  viewAngle: ViewAngle;
  hasDetailViews: boolean;
  showView(angle: ViewAngle): void;
  /** Liste de boutons dans un menu déjà ouvert (menu « Plus » mobile) au lieu du menu déroulant « Vue ». */
  inline?: boolean;
}

/** Cadrages principaux, dans l'ordre d'affichage. Les trois angles de la bouche sont des entrées distinctes. */
const MAIN_VIEWS: readonly (readonly [ViewAngle, string])[] = [
  ['front', 'Face'],
  ['right', '¾ droit'],
  ['left', '¾ gauche'],
  ['lips', 'Lèvres'],
  ...(Object.entries(MOUTH_VIEWS) as [ViewAngle, string][]),
  ['eyes', 'Yeux'],
  ['neck', 'Cou'],
];
const DETAIL_ENTRIES = Object.entries(DETAIL_VIEWS) as [ViewAngle, string][];
export function viewLabel(angle: ViewAngle) {
  return [...MAIN_VIEWS, ...DETAIL_ENTRIES].find(([id]) => id === angle)?.[1] ?? 'Face';
}

export function ViewAngles({ mobile, ready, viewAngle, hasDetailViews, showView, inline }: ViewAnglesProps) {
  if (inline)
    return (
      <div className="view-angles is-inline" role="group" aria-label="Vues du visage">
        {[...MAIN_VIEWS, ...(hasDetailViews ? DETAIL_ENTRIES : [])].map(([id, label]) => (
          <button key={id} disabled={!ready} aria-pressed={id === viewAngle} onClick={() => showView(id)}>
            {label.replace('Bouche · ', 'Bouche ')}
          </button>
        ))}
      </div>
    );
  const menu = (
    <ViewMenu
      ready={ready}
      viewAngle={viewAngle}
      hasDetailViews={hasDetailViews}
      showView={showView}
      compact={mobile}
    />
  );
  // Sur le layout mobile classique, le bouton remplace l'ancien `<select>` directement dans `.view-toolbar`.
  return mobile ? menu : <div className="view-angles">{menu}</div>;
}

type Place = { left: number; top?: number; bottom?: number; maxHeight: number };

/**
 * view-menu-v1 : un seul bouton « Vue » ouvre la liste des cadrages, en verre dépoli. Le menu est rendu dans `.app-shell`
 * par portail : un `backdrop-filter` imbriqué dans l'îlot ne flouterait que l'îlot lui-même.
 */
function ViewMenu({
  ready,
  viewAngle,
  hasDetailViews,
  showView,
  compact,
}: Omit<ViewAnglesProps, 'mobile' | 'inline'> & { compact: boolean }) {
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<'checked' | 'first' | 'last'>('checked');
  const id = useId();
  const open = place !== null;
  const label = viewLabel(viewAngle);

  const items = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
  const close = (refocus: boolean) => {
    setPlace(null);
    if (refocus) trigger.current?.focus();
  };
  const openMenu = (focus: 'checked' | 'first' | 'last') => {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const below = innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const upward = below < 320 && above > below;
    const left = Math.max(8, Math.min(rect.left, innerWidth - 228));
    focusOnOpen.current = focus;
    setPlace(
      upward
        ? { left, bottom: innerHeight - rect.top + 6, maxHeight: above - 6 }
        : { left, top: rect.bottom + 6, maxHeight: below - 6 },
    );
  };

  useLayoutEffect(() => {
    if (!open) return;
    const list = items();
    const target =
      focusOnOpen.current === 'first'
        ? list[0]
        : focusOnOpen.current === 'last'
          ? list.at(-1)
          : (list.find(item => item.getAttribute('aria-checked') === 'true') ?? list[0]);
    target?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const node = event.target as Node;
      if (!menu.current?.contains(node) && !trigger.current?.contains(node)) close(false);
    };
    const dismiss = () => close(false);
    document.addEventListener('pointerdown', outside, true);
    addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      removeEventListener('resize', dismiss);
    };
  }, [open]);

  useEffect(() => {
    if (!ready && open) close(false);
  }, [ready, open]);

  const onMenuKey = (event: KeyboardEvent) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const move = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(list.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') close(false);
  };

  const choose = (angle: ViewAngle) => {
    close(true);
    showView(angle);
  };
  const entry = ([angle, text]: readonly [ViewAngle, string]) => (
    <button
      key={angle}
      type="button"
      role="menuitemradio"
      aria-checked={angle === viewAngle}
      tabIndex={-1}
      className="view-menu-item"
      onClick={() => choose(angle)}
    >
      <span>{text}</span>
      {angle === viewAngle && <Check size={15} aria-hidden="true" />}
    </button>
  );
  const host = trigger.current?.closest('.app-shell') ?? document.body;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="view-menu-trigger"
        disabled={!ready}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Vue : ${label}`}
        title="Choisir le cadrage de la caméra"
        onClick={() => (open ? close(false) : openMenu('checked'))}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
          }
        }}
      >
        {!compact && <span className="view-menu-caption">Vue</span>}
        <span className="view-menu-current">{label}</span>
        <ChevronDown size={15} aria-hidden="true" className="view-menu-chevron" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label="Vues du visage"
            className="view-menu"
            style={{ left: place.left, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
            onKeyDown={onMenuKey}
          >
            {MAIN_VIEWS.map(entry)}
            {hasDetailViews && (
              <>
                <div className="view-menu-heading" role="presentation">
                  Détails
                </div>
                {DETAIL_ENTRIES.map(entry)}
              </>
            )}
          </div>,
          host,
        )}
    </>
  );
}
