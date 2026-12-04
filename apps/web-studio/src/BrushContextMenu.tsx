import { useEffect, useRef } from 'react';
import { Brush, FlipHorizontal2, Hand, RefreshCw, RotateCcw, Undo2, X } from 'lucide-react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import type { StudioOptions, Tool } from './studio';
import { formatBrushDiameter } from './brush-assist';
import { clampPopoverPosition } from './liquid-glass';
import { RADIUS_RANGE } from './shortcuts';
import { CottonIcon } from './ToolOverlay';

const CONTEXT_TOOLS: readonly { id: Tool; label: string; icon: typeof Brush }[] = [
  { id: 'deposit', label: 'Déposer', icon: Brush },
  { id: 'smudge', label: 'Estomper', icon: Hand },
  { id: 'erase', label: 'Effacer', icon: RotateCcw },
  { id: 'cotton', label: 'Coton', icon: CottonIcon as typeof Brush },
];

export interface BrushContextMenuProps {
  x: number;
  y: number;
  solidUi: boolean;
  ready: boolean;
  canUndo: boolean;
  options: StudioOptions;
  selectedProduct: CosmeticProduct;
  onPatchOptions: (patch: Partial<StudioOptions>) => void;
  onChooseTool: (tool: Tool) => void;
  onSymmetry: (enabled: boolean) => void;
  onRecharge: () => void;
  onUndo: () => void;
  onClose: () => void;
}

const MENU_WIDTH = 288;
const MENU_HEIGHT = 410;

/**
 * Menu contextuel clic droit pinceau façon Photoshop (lot 34), ancré au curseur et recadré dans le viewport.
 */
export default function BrushContextMenu({
  x,
  y,
  solidUi,
  ready,
  canUndo,
  options,
  selectedProduct,
  onPatchOptions,
  onChooseTool,
  onSymmetry,
  onRecharge,
  onUndo,
  onClose,
}: BrushContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const pos = clampPopoverPosition(x, y, MENU_WIDTH, MENU_HEIGHT, viewportW, viewportH, 12);
  const angleDeg = Math.round(((options.brushAngle ?? 0) * 180) / Math.PI);
  const flow = options.flow ?? 0.65;

  useEffect(() => {
    menuRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={solidUi ? 'solid-ui' : undefined}>
      <div
        className="lg-context-backdrop"
        aria-hidden="true"
        onPointerDown={e => {
          e.preventDefault();
          onClose();
        }}
        onContextMenu={e => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={menuRef}
        tabIndex={-1}
        role="dialog"
        aria-label="Réglages rapides du pinceau"
        className={`lg-surface lg-context-menu${solidUi ? ' solid-ui' : ''}`}
        style={{ left: pos.left, top: pos.top }}
        onContextMenu={e => e.preventDefault()}
      >
        <div className="lg-panel-head">
          <h3>Pinceau · {selectedProduct.label}</h3>
          <button type="button" className="lg-btn" aria-label="Fermer le menu pinceau" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="lg-context-tools" role="group" aria-label="Outil de pinceau">
          {CONTEXT_TOOLS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="lg-btn"
              disabled={!ready}
              aria-pressed={options.tool === id}
              aria-label={label}
              title={label}
              onClick={() => onChooseTool(id)}
            >
              <Icon size={17} aria-hidden="true" />
            </button>
          ))}
        </div>

        <div className="lg-slider-group">
          <label className="lg-row" htmlFor="lg-ctx-radius">
            <span>Taille</span>
            <span>{formatBrushDiameter(options.radius)}</span>
          </label>
          <input
            id="lg-ctx-radius"
            type="range"
            min={RADIUS_RANGE.min}
            max={RADIUS_RANGE.max}
            step={0.002}
            value={options.radius}
            disabled={!ready}
            onChange={e => onPatchOptions({ radius: Number(e.target.value) })}
          />
        </div>

        <div className="lg-slider-group">
          <label className="lg-row" htmlFor="lg-ctx-pressure">
            <span>Intensité / Opacité</span>
            <span>{Math.round(options.pressure * 100)} %</span>
          </label>
          <input
            id="lg-ctx-pressure"
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={options.pressure}
            disabled={!ready}
            onChange={e => onPatchOptions({ pressure: Number(e.target.value) })}
          />
        </div>

        <div className="lg-slider-group">
          <label className="lg-row" htmlFor="lg-ctx-flow">
            <span>Dureté / Débit</span>
            <span>{Math.round(flow * 100)} %</span>
          </label>
          <input
            id="lg-ctx-flow"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={flow}
            disabled={!ready}
            onChange={e => onPatchOptions({ flow: Number(e.target.value) })}
          />
        </div>

        <div className="lg-slider-group">
          <label className="lg-row" htmlFor="lg-ctx-angle">
            <span>Angle</span>
            <span>{angleDeg}°</span>
          </label>
          <input
            id="lg-ctx-angle"
            type="range"
            min={0}
            max={180}
            step={5}
            value={angleDeg}
            disabled={!ready}
            onChange={e => onPatchOptions({ brushAngle: (Number(e.target.value) * Math.PI) / 180 })}
          />
        </div>

        <div className="lg-context-actions">
          <button
            type="button"
            className="lg-chip"
            disabled={!ready}
            aria-pressed={!!options.brushSymmetry}
            onClick={() => onSymmetry(!options.brushSymmetry)}
          >
            <FlipHorizontal2 size={14} aria-hidden="true" /> Symétrie
          </button>
          <button
            type="button"
            className="lg-chip"
            disabled={!ready}
            onClick={() => {
              onRecharge();
              onClose();
            }}
          >
            <RefreshCw size={14} aria-hidden="true" /> Recharger
          </button>
          <button
            type="button"
            className="lg-chip"
            disabled={!ready || !canUndo}
            onClick={() => {
              onUndo();
              onClose();
            }}
          >
            <Undo2 size={14} aria-hidden="true" /> Annuler
          </button>
          <button type="button" className="lg-chip" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
