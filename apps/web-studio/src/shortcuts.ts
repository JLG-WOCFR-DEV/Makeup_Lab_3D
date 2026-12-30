import type { Tool } from './studio';

export type ShortcutAction =
  | { type: 'tool'; tool: Tool }
  | { type: 'product'; index: number }
  | { type: 'radius'; direction: 1 | -1 }
  | { type: 'focus' }
  | { type: 'mirror' }
  | { type: 'directLight' }
  | { type: 'compare' }
  | { type: 'outlines' }
  | { type: 'symmetry' }
  | { type: 'eyes' }
  | { type: 'swapSetup' }
  | { type: 'help' }
  | { type: 'cycleView' };

/** Réglages du pinceau : permis aussi pendant l'enregistrement du brouillon (`snapshot.adjustable`). */
export const ADJUSTMENTS: ReadonlySet<ShortcutAction['type']> = new Set(['tool', 'radius', 'symmetry']);

export const TOOL_KEYS: Record<Tool, string> = { deposit: 'B', smudge: 'S', erase: 'E', cotton: 'C', orbit: 'R' };

/** Help listing, in display order. Letters follow `event.key`, digits `event.code`: both work in AZERTY and QWERTY. */
export const SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ['⌘/Ctrl', 'K'], label: 'Commandes du studio' },
  { keys: ['Alt', 'molette'], label: 'Diamètre du pinceau' },
  { keys: ['Maj', 'molette'], label: 'Pression du pinceau' },
  { keys: ['B'], label: 'Déposer' },
  { keys: ['S'], label: 'Estomper' },
  { keys: ['E'], label: 'Effacer' },
  { keys: ['C'], label: 'Coton micellaire' },
  { keys: ['R'], label: 'Outil Rotation' },
  { keys: ['Espace'], label: 'Maintenir pour tourner' },
  { keys: ['Alt', 'clic'], label: 'Pipette sur le visage' },
  { keys: ['1', '2', '3'], label: 'Choisir un produit' },
  { keys: ['X'], label: 'Basculer entre les deux derniers réglages' },
  { keys: ['−', '+'], label: 'Diamètre (ou [ et ])' },
  { keys: ['V'], label: 'Vue suivante' },
  { keys: ['A'], label: 'Avant / après' },
  { keys: ['M'], label: 'Symétrie miroir' },
  { keys: ['Z'], label: 'Contours des zones' },
  { keys: ['O'], label: 'Yeux ouverts / fermés' },
  { keys: ['F'], label: 'Plein écran' },
  { keys: ['H'], label: 'Mode Zen · Aperçu pur' },
  { keys: ['Tab'], label: 'Menu radial des outils' },
  { keys: ['L'], label: 'Lumière directe' },
  { keys: ['Clic droit'], label: 'Réglages rapides du pinceau' },
  { keys: ['?'], label: 'Aide' },
  { keys: ['⌘Z'], label: 'Annuler' },
  { keys: ['⇧⌘Z'], label: 'Rétablir' },
];

interface KeyLike {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** Single-key studio shortcuts; modified keys are left to the browser and to undo/redo. */
export function shortcutAction(event: KeyLike): ShortcutAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === '[' || key === '-' || key === '_') return { type: 'radius', direction: -1 };
  if (key === ']' || key === '+' || key === '=') return { type: 'radius', direction: 1 };
  if (key === '?') return { type: 'help' };
  if (key === 'h') return { type: 'mirror' };
  if (key === 'l') return { type: 'directLight' };
  const tool = (Object.entries(TOOL_KEYS) as [Tool, string][]).find(([, letter]) => letter.toLowerCase() === key)?.[0];
  if (tool) return { type: 'tool', tool };
  if (key === 'f') return { type: 'focus' };
  if (key === 'a') return { type: 'compare' };
  if (key === 'm') return { type: 'symmetry' };
  if (key === 'z') return { type: 'outlines' };
  if (key === 'o') return { type: 'eyes' };
  if (key === 'x') return { type: 'swapSetup' };
  if (key === 'v') return { type: 'cycleView' };
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
  if (digit) return { type: 'product', index: Number(digit[1]) - 1 };
  return null;
}

export const RADIUS_RANGE = { min: 0.006, max: 0.09, step: 0.004 } as const;
export function stepRadius(radius: number, direction: 1 | -1) {
  const next = radius + direction * RADIUS_RANGE.step;
  return Math.round(Math.min(RADIUS_RANGE.max, Math.max(RADIUS_RANGE.min, next)) * 1000) / 1000;
}

export const VIEW_CYCLE = ['front', 'right', 'left', 'eyes', 'neck', 'lips'] as const;
export const DETAIL_VIEWS = {
  cheeks: 'Joues',
  'left-ear': 'Oreille gauche',
  'right-ear': 'Oreille droite',
  'under-chin': 'Sous le menton',
} as const;
/** Bouche : trois angles à hauteur des lèvres ; le bouton passe de l'un à l'autre pour atteindre chaque commissure. */
export const MOUTH_VIEWS = {
  'mouth-front': 'Bouche · face',
  'mouth-left': 'Bouche · ¾ gauche',
  'mouth-right': 'Bouche · ¾ droit',
} as const;
export type MouthView = keyof typeof MOUTH_VIEWS;
const MOUTH_ORDER = Object.keys(MOUTH_VIEWS) as MouthView[];
export const isMouthView = (angle: string): angle is MouthView => angle in MOUTH_VIEWS;
export const nextMouthView = (current: string): MouthView =>
  isMouthView(current) ? MOUTH_ORDER[(MOUTH_ORDER.indexOf(current) + 1) % MOUTH_ORDER.length]! : 'mouth-front';
export type ViewAngle = (typeof VIEW_CYCLE)[number] | keyof typeof DETAIL_VIEWS | MouthView;
export function nextView(current: ViewAngle): ViewAngle {
  const index = VIEW_CYCLE.findIndex(angle => angle === current);
  return VIEW_CYCLE[(index + 1) % VIEW_CYCLE.length]!;
}
