import { readChoice, readJSONPreference, writeJSONPreference, writePreference } from './preference-store';
import type { Tool } from './studio-types';

/**
 * Lot 40 · interface plein écran (`immersive-layout-v1`). Préférences d'interface, hors MakeupLook et hors projet.
 *
 * - Mise en page : `immersive` (plein écran à îlots, défaut) ou `classic` (Atelier classique, gardé pendant la
 *   transition). `?layout=classic|immersive` l'emporte ; sans lui, `?step=` (bancs de preuve historiques) garde
 *   l'Atelier classique, comme il passe déjà l'accueil.
 * - Mémoire par étape : dernier outil et dernier produit (identifiant source du catalogue) de chaque étape.
 * - Plein écran réel : choix mémorisé ; l'API Fullscreen exige un geste, il ne revient donc qu'au premier appui.
 */
export const LAYOUT_KEY = 'makeup-lab.layout.v1';
export const LAYOUT_MODES = ['immersive', 'classic'] as const;
export type LayoutMode = (typeof LAYOUT_MODES)[number];
export const isLayoutMode = (value: unknown): value is LayoutMode => LAYOUT_MODES.includes(value as LayoutMode);
export const preferredLayout = (): LayoutMode => readChoice(LAYOUT_KEY, isLayoutMode, 'immersive');
export const rememberLayout = (mode: LayoutMode) => writePreference(LAYOUT_KEY, mode);

/** `?layout=` explicite, sinon Atelier classique pour les bancs `?step=`, sinon la préférence (défaut plein écran). */
export function initialLayout(search = globalThis.location?.search ?? ''): LayoutMode {
  const params = new URLSearchParams(search),
    asked = params.get('layout');
  if (asked === 'classic' || asked === 'classique') return 'classic';
  if (asked === 'immersive' || asked === 'plein-ecran') return 'immersive';
  if (params.has('step')) return 'classic';
  return preferredLayout();
}

export const STEP_MEMORY_KEY = 'makeup-lab.step-memory.v1';
export interface StepChoice {
  tool?: Exclude<Tool, 'orbit'>;
  /** Identifiant source du catalogue (`sourceProductId`) : il survit d'une étude à l'autre. */
  product?: string;
}
export type StepMemory = Record<string, StepChoice>;
const PAINT_TOOLS = new Set<Tool>(['deposit', 'smudge', 'erase', 'cotton']);
function normalizeMemory(value: unknown): StepMemory {
  const memory: StepMemory = {};
  if (!value || typeof value !== 'object') return memory;
  for (const [step, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const { tool, product } = raw as Record<string, unknown>;
    const choice: StepChoice = {};
    if (PAINT_TOOLS.has(tool as Tool)) choice.tool = tool as StepChoice['tool'];
    if (typeof product === 'string' && product.length < 200) choice.product = product;
    if (choice.tool || choice.product) memory[step] = choice;
  }
  return memory;
}
export const readStepMemory = (): StepMemory => readJSONPreference(STEP_MEMORY_KEY, normalizeMemory, () => ({}));
/** Retient l'outil (jamais Rotation) et le produit d'une étape ; rend la mémoire inchangée si rien ne change. */
export function rememberStepChoice(memory: StepMemory, step: string, tool: Tool, product: string | undefined) {
  const previous = memory[step] ?? {};
  const next: StepChoice = {
    ...(PAINT_TOOLS.has(tool) ? { tool: tool as StepChoice['tool'] } : previous.tool && { tool: previous.tool }),
    ...(product ? { product } : previous.product && { product: previous.product }),
  };
  if (next.tool === previous.tool && next.product === previous.product) return memory;
  const updated = { ...memory, [step]: next };
  writeJSONPreference(STEP_MEMORY_KEY, updated);
  return updated;
}

export const FULLSCREEN_KEY = 'makeup-lab.fullscreen.v1';
export const preferredFullscreen = () => readChoice(FULLSCREEN_KEY, v => v === 'on' || v === 'off', 'off') === 'on';
export const rememberFullscreen = (on: boolean) => writePreference(FULLSCREEN_KEY, on ? 'on' : 'off');
export const fullscreenAvailable = () =>
  typeof document !== 'undefined' && !!document.documentElement.requestFullscreen && document.fullscreenEnabled;
/** Entre ou sort du plein écran réel ; rend l'état voulu, ou `null` si le navigateur refuse (iPhone, iframe). */
export async function toggleFullscreen(): Promise<boolean | null> {
  if (!fullscreenAvailable()) return null;
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    return null;
  }
}
