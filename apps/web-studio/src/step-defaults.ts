import { catalogEntry, type CosmeticProduct } from '../../../packages/domain/src';
import type { Carnation } from './carnation-advice';
import type { Tool } from './studio-types';
import { makeupStepOf, paintsAt, type WorkflowStepId } from './workflow-steps';

export type PaintTool = Exclude<Tool, 'orbit'>;

const PAINT_TOOLS = new Set<Tool>(['deposit', 'smudge', 'erase', 'cotton']);

export interface StepDefaultRule {
  /** Outil de peinture par défaut lorsque l'utilisateur entre dans cette étape. */
  readonly tool: PaintTool;
  /** Identifiant catalogue par défaut selon la carnation du visage ouvert. */
  readonly productId: (carnation: Carnation) => string;
}

const COMPLEXION_BY_CARNATION: Record<Carnation, string> = {
  claire: 'fond-teint-clair',
  moyenne: 'fond-teint-dore',
  foncee: 'fond-teint-cacao',
  'tres-foncee': 'fond-teint-espresso',
};

const SCULPT_BY_CARNATION: Record<Carnation, string> = {
  claire: 'blush-rose',
  moyenne: 'blush-rose',
  foncee: 'blush-prune',
  'tres-foncee': 'blush-prune',
};

/**
 * Lot 41c : outil et produit catalogue par défaut pour chaque catégorie de maquillage.
 * Empêche de retomber sur `orbit` (Rotation seule) lorsqu'une catégorie n'a pas encore de produit dans la trousse.
 */
export const STEP_DEFAULTS: Partial<Record<WorkflowStepId, StepDefaultRule>> = {
  complexion: { tool: 'deposit', productId: carnation => COMPLEXION_BY_CARNATION[carnation] },
  sculpt: { tool: 'deposit', productId: carnation => SCULPT_BY_CARNATION[carnation] },
  'brow-makeup': { tool: 'deposit', productId: () => 'crayon-sourcils-brun-fonce' },
  // Sur peau très foncée, le chocolat ne s'assombrit plus : le premier trait n'y ferait rien voir.
  eyes: { tool: 'deposit', productId: carnation => (carnation === 'tres-foncee' ? 'fard-espresso' : 'fard-chocolat') },
  mascara: { tool: 'deposit', productId: () => 'mascara-noir' },
  lips: { tool: 'deposit', productId: () => 'lipstick-carmin' },
};

/** Outil actif garanti à l'entrée d'une étape : `orbit` hors maquillage, jamais `orbit` lorsqu'un produit est équipé. */
export function defaultToolForStep(step: WorkflowStepId, memoryTool?: Tool | null, lastPaintTool?: Tool | null): Tool {
  if (!paintsAt(step)) return 'orbit';
  if (memoryTool && PAINT_TOOLS.has(memoryTool)) return memoryTool as PaintTool;
  if (lastPaintTool && PAINT_TOOLS.has(lastPaintTool)) return lastPaintTool as PaintTool;
  return STEP_DEFAULTS[step]?.tool ?? 'deposit';
}

/**
 * Identifiant catalogue à ajouter automatiquement lorsqu'une étape de maquillage n'a aucun produit dans la trousse.
 * Si l'étape mémorisait un produit catalogue valide appartenant encore à cette étape, il est repris en priorité.
 */
export function defaultProductIdForStep(
  step: WorkflowStepId,
  carnation: Carnation,
  rememberedProductId?: string | null,
): string | null {
  if (!paintsAt(step) || step === 'makeup') return null;
  if (rememberedProductId) {
    const remembered = catalogEntry(rememberedProductId);
    if (remembered && makeupStepOf(remembered.product) === step) return remembered.product.id;
  }
  const id = STEP_DEFAULTS[step]?.productId(carnation) ?? null;
  return id && catalogEntry(id) ? id : null;
}

/** Produit catalogue par défaut prêt à passer à `skinApplicationProduct()`. */
export function defaultProductForStep(
  step: WorkflowStepId,
  carnation: Carnation,
  rememberedProductId?: string | null,
): CosmeticProduct | null {
  const id = defaultProductIdForStep(step, carnation, rememberedProductId);
  return id ? (catalogEntry(id)?.product ?? null) : null;
}
