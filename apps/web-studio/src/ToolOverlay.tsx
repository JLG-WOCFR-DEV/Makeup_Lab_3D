import { Brush, Focus, Hand, RotateCcw, type LucideIcon } from 'lucide-react';
import type { Tool } from './studio-types';
import { TOOL_KEYS } from './shortcuts';

/** Les quatre gestes, dans l'ordre de la barre flottante ; mêmes icônes que la grille « Le geste ». */
export const TOOL_CHOICES: readonly { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: 'deposit', label: 'Déposer', icon: Brush }, { id: 'smudge', label: 'Estomper', icon: Hand },
  { id: 'orbit', label: 'Rotation', icon: Focus }, { id: 'erase', label: 'Effacer', icon: RotateCcw },
];

/**
 * Barre d'outils posée sur la scène, icônes seules : le nom et le raccourci restent dans le libellé accessible et
 * l'infobulle. Cibles de 44 px. Elle ne change que l'outil, comme la grille du panneau.
 */
export function ToolOverlay({ tool, disabled, onChoose }: { tool: Tool; disabled: boolean; onChoose: (tool: Tool) => void }) {
  return <div className="tool-overlay" role="toolbar" aria-label="Outils" aria-orientation="vertical">
    {TOOL_CHOICES.map(({ id, label, icon: Icon }) => <button key={id} type="button" disabled={disabled} aria-pressed={tool === id}
      aria-label={label} title={`${label} (${TOOL_KEYS[id]})`} aria-keyshortcuts={TOOL_KEYS[id]} onClick={() => onChoose(id)}><Icon size={19} aria-hidden="true" /></button>)}
  </div>;
}
