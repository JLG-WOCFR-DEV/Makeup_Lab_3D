import { useEffect, useRef } from 'react';
import { Brush, Focus, Hand, Maximize2, RotateCcw, Sun, SwatchBook } from 'lucide-react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import type { StudioOptions, Tool } from './studio';
import { clampPopoverPosition } from './liquid-glass';
import { CottonIcon } from './ToolOverlay';

export interface RadialBrushMenuProps {
  x: number;
  y: number;
  solidUi: boolean;
  ready: boolean;
  zenMode: boolean;
  directLightOpen: boolean;
  options: StudioOptions;
  products: readonly CosmeticProduct[];
  /** Ignoré depuis le 10 décembre : le produit courant est déjà dans la capsule et le menu Outils. */
  selectedProduct?: CosmeticProduct;
  onChooseTool: (tool: Tool) => void;
  /** Ignoré depuis le 10 décembre : la symétrie est déjà dans la barre d'outils. */
  onSymmetry?: (enabled: boolean) => void;
  onToggleDirectLight: () => void;
  onToggleZen: () => void;
  onNextProduct: () => void;
  onHoverAction?: (run: (() => void) | null) => void;
  onClose: () => void;
}

const WHEEL_SIZE = 272;
const RADIUS = 98;

/**
 * Menu radial `Tab` (lot 34) en verre liquide : bascule rapide d'outil, lumière ou teinte. Symétrie et produit
 * courant n'y figurent plus (10 décembre) : ils sont déjà dans la barre d'outils.
 */
export default function RadialBrushMenu({
  x,
  y,
  solidUi,
  ready,
  zenMode,
  directLightOpen,
  options,
  products,
  onChooseTool,
  onToggleDirectLight,
  onToggleZen,
  onNextProduct,
  onHoverAction,
  onClose,
}: RadialBrushMenuProps) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const pos = clampPopoverPosition(
    x - WHEEL_SIZE / 2,
    y - WHEEL_SIZE / 2,
    WHEEL_SIZE,
    WHEEL_SIZE,
    viewportW,
    viewportH,
    12,
  );

  useEffect(() => {
    wheelRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => () => onHoverAction?.(null), [onHoverAction]);

  const slices = [
    {
      id: 'deposit',
      label: 'Déposer',
      active: options.tool === 'deposit',
      icon: Brush,
      run: () => onChooseTool('deposit'),
    },
    {
      id: 'smudge',
      label: 'Estomper',
      active: options.tool === 'smudge',
      icon: Hand,
      run: () => onChooseTool('smudge'),
    },
    {
      id: 'erase',
      label: 'Effacer',
      active: options.tool === 'erase',
      icon: RotateCcw,
      run: () => onChooseTool('erase'),
    },
    {
      id: 'cotton',
      label: 'Coton',
      active: options.tool === 'cotton',
      icon: CottonIcon as typeof Brush,
      run: () => onChooseTool('cotton'),
    },
    {
      id: 'orbit',
      label: 'Tourner',
      active: options.tool === 'orbit',
      icon: Focus,
      run: () => onChooseTool('orbit'),
    },
    {
      id: 'light',
      label: 'Lumière',
      active: directLightOpen,
      icon: Sun,
      run: onToggleDirectLight,
    },
    products.length > 1
      ? {
          id: 'shade',
          label: 'Teinte +',
          active: false,
          icon: SwatchBook,
          run: onNextProduct,
        }
      : {
          id: 'zen',
          label: 'Mode Zen',
          active: zenMode,
          icon: Maximize2,
          run: onToggleZen,
        },
  ];

  return (
    <div className={solidUi ? 'solid-ui' : undefined}>
      <div
        className="lg-radial-backdrop"
        aria-hidden="true"
        onPointerDown={e => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={wheelRef}
        tabIndex={-1}
        role="menu"
        aria-label="Menu radial des outils"
        className={`lg-surface lg-radial-wheel${solidUi ? ' solid-ui' : ''}`}
        style={{ left: pos.left, top: pos.top }}
        onPointerLeave={() => onHoverAction?.(null)}
        onKeyDown={e => {
          const step =
            e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
          if (!step) return;
          const items = Array.from(wheelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
          if (!items.length) return;
          e.preventDefault();
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = current < 0 ? (step > 0 ? 0 : items.length - 1) : (current + step + items.length) % items.length;
          items[next]?.focus();
        }}
      >
        {slices.map((slice, index) => {
          const angle = -Math.PI / 2 + (index / slices.length) * Math.PI * 2;
          const cx = WHEEL_SIZE / 2 + Math.cos(angle) * RADIUS;
          const cy = WHEEL_SIZE / 2 + Math.sin(angle) * RADIUS;
          const Icon = slice.icon;
          return (
            <button
              key={slice.id}
              type="button"
              role="menuitem"
              disabled={!ready}
              className="lg-radial-item"
              aria-pressed={slice.active}
              style={{ left: cx, top: cy }}
              onPointerEnter={() => onHoverAction?.(slice.run)}
              onClick={() => {
                slice.run();
                onClose();
              }}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{slice.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
