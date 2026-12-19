import type { Tool } from './studio';

export type ShortcutAction =
  | { type: 'tool'; tool: Tool } | { type: 'product'; index: number } | { type: 'radius'; direction: 1 | -1 }
  | { type: 'focus' } | { type: 'compare' } | { type: 'help' } | { type: 'cycleView' } | { type: 'freeCamera' };

export const TOOL_KEYS: Record<Tool, string> = { deposit: 'B', smudge: 'S', erase: 'E', orbit: 'R' };

/** Help listing, in display order. Letters follow `event.key`, digits `event.code`: both work in AZERTY and QWERTY. */
export const SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ['B'], label: 'Déposer' }, { keys: ['S'], label: 'Estomper' }, { keys: ['E'], label: 'Effacer' }, { keys: ['R'], label: 'Outil Rotation' },
  { keys: ['Espace'], label: 'Maintenir pour tourner' }, { keys: ['1', '2', '3'], label: 'Choisir un produit' },
  { keys: ['−', '+'], label: 'Diamètre (ou [ et ])' }, { keys: ['V'], label: 'Vue suivante' }, { keys: ['C'], label: 'Caméra libre' },
  { keys: ['A'], label: 'Avant / après' }, { keys: ['F'], label: 'Mode focus' }, { keys: ['?'], label: 'Aide' },
  { keys: ['⌘Z'], label: 'Annuler' }, { keys: ['⇧⌘Z'], label: 'Rétablir' },
];

interface KeyLike { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }

/** Single-key studio shortcuts; modified keys are left to the browser and to undo/redo. */
export function shortcutAction(event: KeyLike): ShortcutAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === '[' || key === '-' || key === '_') return { type: 'radius', direction: -1 };
  if (key === ']' || key === '+' || key === '=') return { type: 'radius', direction: 1 };
  if (key === '?' || key === 'h') return { type: 'help' };
  const tool = (Object.entries(TOOL_KEYS) as [Tool, string][]).find(([, letter]) => letter.toLowerCase() === key)?.[0];
  if (tool) return { type: 'tool', tool };
  if (key === 'f') return { type: 'focus' };
  if (key === 'a') return { type: 'compare' };
  if (key === 'v') return { type: 'cycleView' };
  if (key === 'c') return { type: 'freeCamera' };
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
  if (digit) return { type: 'product', index: Number(digit[1]) - 1 };
  return null;
}

export const RADIUS_RANGE = { min: .006, max: .09, step: .004 } as const;
export function stepRadius(radius: number, direction: 1 | -1) {
  const next = radius + direction * RADIUS_RANGE.step;
  return Math.round(Math.min(RADIUS_RANGE.max, Math.max(RADIUS_RANGE.min, next)) * 1000) / 1000;
}

export const VIEW_CYCLE = ['front', 'right', 'left', 'lips'] as const;
export type ViewAngle = typeof VIEW_CYCLE[number];
export function nextView(current: ViewAngle): ViewAngle {
  return VIEW_CYCLE[(VIEW_CYCLE.indexOf(current) + 1) % VIEW_CYCLE.length]!;
}
