import { Brush, FlipHorizontal2, Focus, Hand, RotateCcw, SquareDashed, type LucideIcon } from 'lucide-react';
import type { Tool } from './studio-types';
import { TOOL_KEYS } from './shortcuts';
import type { ZoneOutlineMode } from './zone-outlines';

/** Les quatre gestes, dans l'ordre de la barre flottante ; mêmes icônes que la grille « Le geste ». */
export const TOOL_CHOICES: readonly { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: 'deposit', label: 'Déposer', icon: Brush }, { id: 'smudge', label: 'Estomper', icon: Hand },
  { id: 'orbit', label: 'Rotation', icon: Focus }, { id: 'erase', label: 'Effacer', icon: RotateCcw },
];

/**
 * Barre d'outils posée sur la scène, icônes seules : le nom et le raccourci restent dans le libellé accessible et
 * l'infobulle. Cibles de 44 px. Elle ne change que l'outil, comme la grille du panneau.
 */
export function ToolOverlay({ tool, disabled, onChoose, outlines, onOutlines, symmetry, onSymmetry }: { tool: Tool; disabled: boolean; onChoose: (tool: Tool) => void;
  /** zone-outlines-v1 : bouton rapide, même préférence que le réglage « Zones » ; absent sans `onOutlines`. */
  outlines?: ZoneOutlineMode; onOutlines?: (mode: ZoneOutlineMode) => void;
  /** Symétrie miroir gauche ↔ droite ; absent sans `onSymmetry`. */
  symmetry?: boolean; onSymmetry?: (enabled: boolean) => void }) {
  const shown = (outlines ?? 'off') !== 'off';
  return <div className="tool-overlay" role="toolbar" aria-label="Outils" aria-orientation="vertical">
    {TOOL_CHOICES.map(({ id, label, icon: Icon }) => <button key={id} type="button" disabled={disabled} aria-pressed={tool === id}
      aria-label={label} title={`${label} (${TOOL_KEYS[id]})`} aria-keyshortcuts={TOOL_KEYS[id]} onClick={() => onChoose(id)}><Icon size={19} aria-hidden="true" /></button>)}
    {(onSymmetry || onOutlines) && <span className="tool-overlay-separator" aria-hidden="true" />}
    {onSymmetry && <button type="button" className="tool-overlay-symmetry" disabled={disabled} aria-pressed={!!symmetry} aria-label="Symétrie miroir" aria-keyshortcuts="M"
      title={symmetry ? 'Désactiver la symétrie miroir (M)' : 'Activer la symétrie miroir gauche ↔ droite (M)'}
      onClick={() => onSymmetry(!symmetry)}><FlipHorizontal2 size={19} aria-hidden="true" /></button>}
    {onOutlines && <button type="button" className="tool-overlay-outlines" aria-pressed={shown} aria-label="Zones du produit en pointillés" aria-keyshortcuts="Z"
      title={shown ? 'Masquer les contours des zones (Z)' : 'Montrer en pointillés où ce produit peut se déposer (Z)'}
      onClick={() => onOutlines(shown ? 'off' : 'product')}><SquareDashed size={19} aria-hidden="true" /></button>}
  </div>;
}
