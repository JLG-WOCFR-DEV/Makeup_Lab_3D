import type { ComponentType, ReactNode, RefObject } from 'react';
import { Palette, Brush, FlipHorizontal2, Focus, Hand, RotateCcw, Sparkles, SquareDashed } from 'lucide-react';
import type { Tool } from './studio-types';
import { TOOL_KEYS } from './shortcuts';
import type { ZoneOutlineMode } from './zone-outlines';

type ToolIcon = ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;

const svgProps = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
});

export const CottonIcon: ToolIcon = ({ size = 19 }) => (
  <svg {...svgProps(size)}>
    <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
  </svg>
);

const MixIcon: ToolIcon = ({ size = 19 }) => (
  <svg {...svgProps(size)}>
    <circle cx="9" cy="9" r="7" />
    <circle cx="15" cy="15" r="7" />
  </svg>
);

const AudioIcon = ({ on, size = 19 }: { on: boolean; size?: number }) => (
  <svg {...svgProps(size)}>
    <path d="M11 5L6 9H2v6h4l5 4V5z" />
    {on ? <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /> : <path d="M22 9l-6 6M16 9l6 6" />}
  </svg>
);

/** Les gestes, dans l'ordre de la barre flottante. */
export const TOOL_CHOICES: readonly { id: Tool; label: string; icon: ToolIcon }[] = [
  { id: 'deposit', label: 'Déposer', icon: Brush },
  { id: 'smudge', label: 'Estomper', icon: Hand },
  { id: 'cotton', label: 'Coton micellaire', icon: CottonIcon },
  { id: 'orbit', label: 'Rotation', icon: Focus },
  { id: 'erase', label: 'Effacer', icon: RotateCcw },
];

/**
 * Barre d'outils posée sur la scène, icônes seules : le nom et le raccourci restent dans le libellé accessible et
 * l'infobulle. Cibles de 44 px.
 */
export function ToolOverlay({
  menuRef,
  menuOpen,
  onMenu,
  swatch,
  productLabel,
  hasProduct,
  tools = true,
  tool,
  disabled,
  onChoose,
  outlines,
  onOutlines,
  symmetry,
  onSymmetry,
  fx,
  onFx,
  mix,
  onMix,
  audio,
  onAudio,
  layers,
}: {
  menuRef: RefObject<HTMLButtonElement | null>;
  menuOpen: boolean;
  onMenu?: () => void;
  swatch?: string;
  /** Nom de la teinte au pinceau : la pastille seule ne nomme pas la couleur. */ productLabel?: string;
  hasProduct: boolean;
  /** Lot 40 : en plein écran, la capsule porte les outils et la symétrie ; la barre garde les accessoires. */
  tools?: boolean;
  tool: Tool;
  disabled: boolean;
  onChoose: (tool: Tool) => void;
  /** zone-outlines-v1 : bouton rapide, même préférence que le réglage « Zones » ; absent sans `onOutlines`. */
  outlines?: ZoneOutlineMode;
  onOutlines?: (mode: ZoneOutlineMode) => void;
  /** Symétrie miroir gauche ↔ droite ; absent sans `onSymmetry`. */
  symmetry?: boolean;
  onSymmetry?: (enabled: boolean) => void;
  /** Atelier FX (lot 30) : panneau ouvert ou strass / pochoir actif ; absent sans `onFx`. */
  fx?: boolean;
  onFx?: () => void;
  /** Palette « Dos de la main » (lot 31) : mélange Kubelka-Munk ; absent sans `onMix`. */
  mix?: boolean;
  onMix?: () => void;
  /** Audio ASMR synthétique optionnel (lot 31) ; absent sans `onAudio`. */
  audio?: boolean;
  onAudio?: () => void;
  /** Bouton du menu Calques (bilan UX du 8 décembre), en tête des accessoires ; absent : calques dans le tiroir. */
  layers?: ReactNode;
}) {
  const shown = (outlines ?? 'off') !== 'off';
  return (
    <div className="tool-overlay" role="toolbar" aria-label="Outils" aria-orientation="vertical">
      {onMenu && (
        <button
          type="button"
          className="canvas-kit-button"
          ref={menuRef}
          aria-expanded={menuOpen}
          aria-controls="studio-tools"
          aria-label={productLabel ? `Produits et pinceau · ${productLabel}` : 'Produits et pinceau'}
          title={productLabel ? `Produits et pinceau · ${productLabel}` : 'Produits et pinceau'}
          onClick={onMenu}
        >
          <Palette size={20} aria-hidden="true" />
          {swatch && <span style={{ background: swatch }} aria-hidden="true" />}
        </button>
      )}
      {hasProduct && (
        <>
          {onMenu && tools && <span className="tool-overlay-separator" aria-hidden="true" />}
          {tools &&
            TOOL_CHOICES.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                disabled={disabled}
                aria-pressed={tool === id}
                aria-label={label}
                title={`${label} (${TOOL_KEYS[id]})`}
                aria-keyshortcuts={TOOL_KEYS[id]}
                onClick={() => onChoose(id)}
              >
                <Icon size={19} aria-hidden="true" />
              </button>
            ))}
          {tools && (onSymmetry || onOutlines || onFx || onMix || onAudio) && (
            <span className="tool-overlay-separator" aria-hidden="true" />
          )}
          {tools && onSymmetry && (
            <button
              type="button"
              className="tool-overlay-symmetry"
              disabled={disabled}
              aria-pressed={!!symmetry}
              aria-label="Symétrie miroir"
              aria-keyshortcuts="M"
              title={symmetry ? 'Désactiver la symétrie miroir (M)' : 'Activer la symétrie miroir gauche ↔ droite (M)'}
              onClick={() => onSymmetry(!symmetry)}
            >
              <FlipHorizontal2 size={19} aria-hidden="true" />
            </button>
          )}
          {layers}
          {onOutlines && (
            <button
              type="button"
              className="tool-overlay-outlines"
              aria-pressed={shown}
              aria-label="Zones du produit en pointillés"
              aria-keyshortcuts="Z"
              title={
                shown ? 'Masquer les contours des zones (Z)' : 'Montrer en pointillés où ce produit peut se déposer (Z)'
              }
              onClick={() => onOutlines(shown ? 'off' : 'product')}
            >
              <SquareDashed size={19} aria-hidden="true" />
            </button>
          )}
          {onFx && (
            <button
              type="button"
              className="tool-overlay-fx"
              aria-pressed={!!fx}
              aria-label="Atelier FX : strass, pochoirs et finis créatifs"
              title="Atelier FX : strass, pochoirs, duochromes, paillettes et Club UV"
              onClick={onFx}
            >
              <Sparkles size={19} aria-hidden="true" />
            </button>
          )}
          {onMix && (
            <button
              type="button"
              className="tool-overlay-mix"
              disabled={disabled}
              aria-pressed={!!mix}
              aria-label="Palette Dos de la main : mélanger des teintes"
              title="Palette Dos de la main · mélangeur Kubelka-Munk"
              onClick={onMix}
            >
              <MixIcon size={19} />
            </button>
          )}
          {onAudio && (
            <button
              type="button"
              className="tool-overlay-audio"
              aria-pressed={!!audio}
              aria-label="Sons ASMR du studio"
              title={
                audio ? 'Couper les sons ASMR synthétiques' : 'Activer les sons ASMR synthétiques (pinceau, coton)'
              }
              onClick={onAudio}
            >
              <AudioIcon on={!!audio} size={19} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
