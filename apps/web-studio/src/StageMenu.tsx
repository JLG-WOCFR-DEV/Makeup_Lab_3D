import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, ChevronDown, GitCompareArrows, Image, Lightbulb, Sparkles } from 'lucide-react';

type Place = { left: number; top?: number; bottom?: number; maxHeight: number };
export type CompareMode = 'after' | 'curtain' | 'before';

const COMPARE: readonly [CompareMode, string][] = [
  ['after', 'Après'],
  ['curtain', 'Rideau avant / après'],
  ['before', 'Avant'],
];

/**
 * stage-menu-v1 : un seul bouton « Aperçu » regroupe l'affichage du maquillage (Après, Rideau, Avant), l'essayage
 * (photo, caméra) et le studio photo (Shooting, Inspire-moi). Même verre que le menu « Vue », rendu par portail dans
 * `.app-shell`, navigation au clavier par flèches.
 */
export function StageMenu({
  ready,
  compare,
  onCompare,
  onVariant,
  onPhoto,
  onCamera,
  shooting,
  onShooting,
  triggerRef,
}: {
  ready: boolean;
  compare: CompareMode;
  onCompare: (mode: CompareMode) => void;
  /** Essayer une variante (OP-08) ; absent : entrée masquée. */
  onVariant?: () => void;
  onPhoto: () => void;
  onCamera: () => void;
  shooting: 'shooting' | 'inspire' | null;
  onShooting: (tab: 'shooting' | 'inspire') => void;
  /** Bouton qui reçoit le focus au retour d'un essayage. */
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<'checked' | 'first' | 'last'>('checked');
  const id = useId();
  const open = place !== null;

  const items = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])];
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
    const left = Math.max(8, Math.min(rect.right - 240, innerWidth - 248));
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

  const run = (action: () => void, refocus = false) => {
    close(refocus);
    action();
  };
  const current = compare === 'before' ? 'Avant' : 'Après';
  const host = trigger.current?.closest('.app-shell') ?? document.body;
  const setRefs = (node: HTMLButtonElement | null) => {
    trigger.current = node;
    if (typeof triggerRef === 'function') triggerRef(node);
    else if (triggerRef) (triggerRef as { current: HTMLButtonElement | null }).current = node;
  };

  return (
    <>
      <button
        ref={setRefs}
        type="button"
        className="compare-button stage-menu-trigger"
        disabled={!ready}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Aperçu : ${current}. Affichage, essayage et studio photo`}
        title="Affichage avant / après, essayer sur une photo ou à la caméra, Shooting, Inspire-moi"
        onClick={() => (open ? close(false) : openMenu('checked'))}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
          }
        }}
      >
        <span>{current}</span>
        <ChevronDown size={14} aria-hidden="true" className="view-menu-chevron" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label="Aperçu, essayage et studio photo"
            className="view-menu stage-menu"
            style={{ left: place.left, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight, width: 240 }}
            onKeyDown={onMenuKey}
          >
            <div className="view-menu-heading" role="presentation">
              Affichage
            </div>
            {COMPARE.map(([mode, text]) => (
              <button
                key={mode}
                type="button"
                role="menuitemradio"
                aria-checked={mode === compare}
                tabIndex={-1}
                className="view-menu-item"
                onClick={() => run(() => onCompare(mode), mode !== 'curtain')}
              >
                <span>{text}</span>
                {mode === compare && <Check size={15} aria-hidden="true" />}
              </button>
            ))}
            <div className="view-menu-heading" role="presentation">
              Essayer
            </div>
            {onVariant && (
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="view-menu-item"
                onClick={() => run(onVariant)}
              >
                <span className="stage-menu-label">
                  <GitCompareArrows size={16} aria-hidden="true" />
                  Une variante du look
                </span>
              </button>
            )}
            <button type="button" role="menuitem" tabIndex={-1} className="view-menu-item" onClick={() => run(onPhoto)}>
              <span className="stage-menu-label">
                <Image size={16} aria-hidden="true" />
                Sur une photo
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="view-menu-item"
              onClick={() => run(onCamera)}
            >
              <span className="stage-menu-label">
                <Camera size={16} aria-hidden="true" />
                À la caméra
              </span>
            </button>
            <div className="view-menu-heading" role="presentation">
              Studio photo
            </div>
            {(
              [
                ['shooting', 'Shooting', Sparkles],
                ['inspire', 'Inspire-moi', Lightbulb],
              ] as const
            ).map(([tab, text, Icon]) => (
              <button
                key={tab}
                type="button"
                role="menuitemcheckbox"
                aria-checked={shooting === tab}
                tabIndex={-1}
                className="view-menu-item"
                onClick={() => run(() => onShooting(tab))}
              >
                <span className="stage-menu-label">
                  <Icon size={16} aria-hidden="true" />
                  {text}
                </span>
                {shooting === tab && <Check size={15} aria-hidden="true" />}
              </button>
            ))}
          </div>,
          host,
        )}
    </>
  );
}
