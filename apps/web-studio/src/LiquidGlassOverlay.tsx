import { useState } from 'react';
import {
  Brush,
  Compass,
  FlipHorizontal2,
  Focus,
  Hand,
  Minimize2,
  Redo2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Undo2,
} from 'lucide-react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import type { StudioOptions, StudioSnapshot, Tool } from './studio';
import { formatBrushDiameter } from './brush-assist';
import { GRAPHICS_LEVELS, isGraphicsLevel, rememberGraphics, type GraphicsLevel } from './graphics-quality';
import { LIGHTING_PRESETS, isLightingPreset, lightingPreset, lightingSettings, rememberLighting } from './lighting';
import { productSwatch, swatchClass } from './kit';
import { RADIUS_RANGE } from './shortcuts';
import { CottonIcon } from './ToolOverlay';
import type { LiquidGlassMode } from './liquid-glass';

const GRAPHICS_LABEL: Record<GraphicsLevel, string> = {
  auto: 'Auto',
  low: 'Éco',
  medium: 'Équilibré',
  high: 'Haute',
};

const DOCK_TOOLS: readonly { id: Tool; label: string; key: string; icon: typeof Brush }[] = [
  { id: 'deposit', label: 'Déposer', key: 'B', icon: Brush },
  { id: 'smudge', label: 'Estomper', key: 'S', icon: Hand },
  { id: 'erase', label: 'Effacer', key: 'E', icon: RotateCcw },
  { id: 'cotton', label: 'Coton micellaire', key: 'C', icon: CottonIcon as typeof Brush },
  { id: 'orbit', label: 'Rotation', key: 'R', icon: Focus },
];

export interface LiquidGlassOverlayProps {
  ready: boolean;
  solidUi: boolean;
  glassMode: LiquidGlassMode;
  onGlassMode: (mode: LiquidGlassMode) => void;
  options: StudioOptions;
  snapshot: StudioSnapshot;
  selectedProduct: CosmeticProduct;
  directLightOpen: boolean;
  onToggleDirectLight: () => void;
  onOpenRadial: () => void;
  onPatchOptions: (patch: Partial<StudioOptions>) => void;
  onChooseTool: (tool: Tool) => void;
  onSymmetry: (enabled: boolean) => void;
  onRecharge: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSalonTalk: (enabled: boolean) => void;
  onHairMotion: (enabled: boolean) => void;
  onExit: () => void;
}

/**
 * Mode « Miroir de loge » (lot 34) : overlays Liquid Glass non bloquants sur la toile plein écran.
 * Chargé à la demande via `React.lazy` pour préserver le budget JS initial.
 */
export default function LiquidGlassOverlay({
  ready,
  solidUi,
  glassMode,
  onGlassMode,
  options,
  snapshot,
  selectedProduct,
  directLightOpen,
  onToggleDirectLight,
  onOpenRadial,
  onPatchOptions,
  onChooseTool,
  onSymmetry,
  onRecharge,
  onUndo,
  onRedo,
  onSalonTalk,
  onHairMotion,
  onExit,
}: LiquidGlassOverlayProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const surface = solidUi ? 'lg-surface solid-ui' : 'lg-surface';
  const currentLight = lightingSettings(options);
  const currentGraphics: GraphicsLevel = options.graphics ?? 'auto';
  const swatch = productSwatch(selectedProduct);

  return (
    <div className={`lg-overlay-root${solidUi ? ' solid-ui' : ''}`} role="region" aria-label="Miroir de loge">
      <button
        type="button"
        className={`${surface} lg-exit-button`}
        aria-keyshortcuts="Escape H"
        title="Quitter le miroir de loge (H ou Échap)"
        onClick={onExit}
      >
        <Minimize2 size={16} aria-hidden="true" />
        Quitter le miroir
      </button>

      <div className="lg-left-stack">
        <div className={`${surface} lg-dock`} role="toolbar" aria-label="Outils pinceau" aria-orientation="vertical">
          <button
            type="button"
            className="lg-btn"
            aria-pressed={drawerOpen}
            aria-expanded={drawerOpen}
            aria-label="Options graphiques et rendu"
            title="Options graphiques et rendu"
            onClick={() => setDrawerOpen(open => !open)}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>

          <div
            className="lg-tool-badge"
            title={`Teinte active : ${selectedProduct.label}`}
            aria-label={`Teinte active : ${selectedProduct.label}`}
          >
            <span
              className={swatchClass('lg-swatch-dot', selectedProduct)}
              style={{ background: swatch }}
              aria-hidden="true"
            />
          </div>

          <span className="lg-dock-sep" aria-hidden="true" />

          {DOCK_TOOLS.map(({ id, label, key, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="lg-btn"
              disabled={!ready}
              aria-pressed={options.tool === id}
              aria-label={label}
              aria-keyshortcuts={key}
              title={`${label} (${key})`}
              onClick={() => onChooseTool(id)}
            >
              <Icon size={18} aria-hidden="true" />
            </button>
          ))}

          <span className="lg-dock-sep" aria-hidden="true" />

          <button
            type="button"
            className="lg-btn"
            disabled={!ready}
            aria-pressed={!!options.brushSymmetry}
            aria-label="Symétrie miroir"
            aria-keyshortcuts="M"
            title="Symétrie miroir (M)"
            onClick={() => onSymmetry(!options.brushSymmetry)}
          >
            <FlipHorizontal2 size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="lg-btn"
            disabled={!ready}
            aria-label="Recharger la réserve du pinceau"
            title="Recharger la réserve"
            onClick={onRecharge}
          >
            <RefreshCw size={17} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="lg-btn"
            disabled={!ready}
            aria-pressed={directLightOpen}
            aria-label="Lumière directe"
            aria-keyshortcuts="L"
            title="Orienter la lumière principale (L)"
            onClick={onToggleDirectLight}
          >
            <Sun size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="lg-btn"
            disabled={!ready}
            aria-label="Menu radial"
            aria-keyshortcuts="Tab"
            title="Menu radial (Tab)"
            onClick={onOpenRadial}
          >
            <Compass size={18} aria-hidden="true" />
          </button>

          <span className="lg-dock-sep" aria-hidden="true" />

          <button
            type="button"
            className="lg-btn"
            disabled={!ready || !snapshot.canUndo}
            aria-label="Annuler"
            title="Annuler (⌘Z)"
            onClick={onUndo}
          >
            <Undo2 size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lg-btn"
            disabled={!ready || !snapshot.canRedo}
            aria-label="Rétablir"
            title="Rétablir (⇧⌘Z)"
            onClick={onRedo}
          >
            <Redo2 size={17} aria-hidden="true" />
          </button>
        </div>

        {drawerOpen && (
          <section className={`${surface} lg-panel`} aria-label="Pinceau et options graphiques">
            <div className="lg-panel-head">
              <h3>Miroir de loge</h3>
              <button
                type="button"
                className="lg-btn"
                aria-pressed={glassMode === 'solid'}
                title={glassMode === 'solid' ? 'Passer en verre liquide' : 'Passer en interface opaque'}
                onClick={() => onGlassMode(glassMode === 'solid' ? 'glass' : 'solid')}
              >
                {glassMode === 'solid' ? 'Opaque' : 'Verre'}
              </button>
            </div>

            <div>
              <p className="lg-section-title">Pinceau · {selectedProduct.label}</p>
              <div className="lg-slider-group">
                <label className="lg-row" htmlFor="lg-radius">
                  <span>Taille</span>
                  <span>{formatBrushDiameter(options.radius)}</span>
                </label>
                <input
                  id="lg-radius"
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
                <label className="lg-row" htmlFor="lg-pressure">
                  <span>Opacité / Pression</span>
                  <span>{Math.round(options.pressure * 100)} %</span>
                </label>
                <input
                  id="lg-pressure"
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={options.pressure}
                  disabled={!ready}
                  onChange={e => onPatchOptions({ pressure: Number(e.target.value) })}
                />
              </div>
            </div>

            <div>
              <p className="lg-section-title">Éclairage</p>
              <label className="sr-only" htmlFor="lg-lighting-preset">
                Ambiance lumineuse
              </label>
              <select
                id="lg-lighting-preset"
                className="lg-select"
                value={currentLight.preset}
                disabled={!ready}
                onChange={e => {
                  if (!isLightingPreset(e.target.value)) return;
                  const next = {
                    ...currentLight,
                    preset: e.target.value,
                    kelvin: lightingPreset(e.target.value).kelvin,
                    exposureEV: 0,
                  };
                  rememberLighting(next);
                  onPatchOptions({
                    lighting: next.preset,
                    kelvin: next.kelvin,
                    exposureEV: next.exposureEV,
                    toneMapping: next.toneMapping,
                    ambientOcclusion: next.ambientOcclusion,
                  });
                }}
              >
                {LIGHTING_PRESETS.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="lg-section-title">Qualité graphique</p>
              <div className="lg-chip-grid" role="group" aria-label="Niveau graphique">
                {GRAPHICS_LEVELS.map(({ id }) => (
                  <button
                    key={id}
                    type="button"
                    className="lg-chip"
                    disabled={!ready}
                    aria-pressed={currentGraphics === id}
                    onClick={() => {
                      if (!isGraphicsLevel(id)) return;
                      rememberGraphics(id);
                      onPatchOptions({ graphics: id });
                    }}
                  >
                    {GRAPHICS_LABEL[id]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="lg-section-title">Peau, cheveux & vie</p>
              <div className="lg-chip-grid">
                <button
                  type="button"
                  className="lg-chip"
                  disabled={!ready}
                  aria-pressed={options.skinDetails !== false}
                  onClick={() => onPatchOptions({ skinDetails: options.skinDetails === false })}
                >
                  Détails peau
                </button>
                <button
                  type="button"
                  className="lg-chip"
                  disabled={!ready}
                  aria-pressed={snapshot.hairMotionEnabled}
                  onClick={() => onHairMotion(!snapshot.hairMotionEnabled)}
                >
                  Mèches animées
                </button>
                <button
                  type="button"
                  className="lg-chip"
                  disabled={!ready}
                  aria-pressed={!!options.faceMotion?.salonTalk}
                  onClick={() => onSalonTalk(!options.faceMotion?.salonTalk)}
                >
                  Salon vivant
                </button>
                <button
                  type="button"
                  className="lg-chip"
                  disabled={!ready}
                  aria-pressed={directLightOpen}
                  onClick={onToggleDirectLight}
                >
                  Lumière directe
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
