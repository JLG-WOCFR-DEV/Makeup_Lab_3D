import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { CosmeticProduct } from '../../../packages/domain/src';

/** Survol ou focus clavier ; un appui tactile prolongé essaie, un toucher bref sélectionne. */
export function useShadePreview(onPreview?: (product: CosmeticProduct | null) => void) {
  const active = useRef(false),
    hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);
  const stop = () => {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
    if (active.current) onPreview?.(null);
    active.current = false;
  };
  useEffect(
    () => () => {
      if (hold.current !== null) clearTimeout(hold.current);
      if (active.current) onPreview?.(null);
      active.current = false;
    },
    [onPreview],
  );
  return (product: CosmeticProduct | undefined, ready: boolean) => {
    const start = () => {
      if (!ready || !product) return;
      active.current = true;
      onPreview?.(product);
    };
    return {
      onPointerEnter: (e: PointerEvent) => {
        if (e.pointerType !== 'touch' && !e.buttons) start();
      },
      onPointerLeave: stop,
      onFocus: (e: FocusEvent) => {
        if (e.currentTarget.matches(':focus-visible')) start();
      },
      onBlur: stop,
      onPointerDown: (e: PointerEvent) => {
        stop();
        suppressClick.current = false;
        if (e.pointerType === 'touch' && product && ready)
          hold.current = setTimeout(() => {
            start();
            suppressClick.current = true;
          }, 400);
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onContextMenu: (e: MouseEvent) => {
        if (hold.current !== null || suppressClick.current) e.preventDefault();
      },
      onClickCapture: (e: MouseEvent) => {
        stop();
        if (suppressClick.current && e.detail !== 0) {
          e.preventDefault();
          e.stopPropagation();
        }
        suppressClick.current = false;
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === 'Escape' && active.current) {
          stop();
          e.stopPropagation();
        }
      },
    };
  };
}
