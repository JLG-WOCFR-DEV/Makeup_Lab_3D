import {
  applyShadeSwap,
  hasPickup,
  hasShadeSwaps,
  revertShadeSwap,
  type BrushStroke,
  type MakeupLook,
  type ShadeSwapEvent,
  type ToolCleanEvent,
} from '../../../packages/domain/src';
import { addFaceGems, hasMakeupFx, popFaceGemGroup, type FaceGemGroup } from '../../../packages/domain/src/makeup-fx';

/**
 * Historique visuel (lot 6) : ordre chronologique des actions du journal et retour groupé à un point précis.
 * Aucun format ni solveur ne change ; revenir à un point équivaut aux annulations successives des actions qui le suivent.
 */
export type HistoryAction = BrushStroke | ToolCleanEvent | ShadeSwapEvent | FaceGemGroup;
/** face-gems-v1 (lot 30) : une pose de gemmes, ancrée comme un remplacement de teinte. */
export const isFaceGemGroup = (action: HistoryAction): action is FaceGemGroup =>
  'model' in action && action.model === 'face-gems-v1';
export const isShadeSwap = (action: HistoryAction): action is ShadeSwapEvent =>
  'model' in action && action.model === 'shade-swap-v1';
export const isStroke = (action: HistoryAction): action is BrushStroke => 'samples' in action;

/** Gestes, nettoyages et changements de teinte, du plus ancien au plus récent, avec le nombre de gestes qui les précèdent. */
export function journalActions(look: MakeupLook): { action: HistoryAction; strokesBefore: number }[] {
  const cleans = hasPickup(look) ? look.toolCleanEvents : [],
    swaps = hasShadeSwaps(look) ? look.shadeSwaps : [],
    gems = hasMakeupFx(look) ? look.faceGems : [];
  const result: { action: HistoryAction; strokesBefore: number }[] = [];
  let clean = 0,
    swap = 0,
    gem = 0;
  const anchored = (id: string | null, strokesBefore: number) => {
    for (;;) {
      const next = gems[gem];
      if (next?.afterStrokeId === id && next.cleanCount === clean && next.swapCount === swap) {
        const group: FaceGemGroup = { model: 'face-gems-v1', id: next.id, gems: [] };
        while (gems[gem]?.group === next.group) group.gems.push(gems[gem++]!);
        result.push({ action: group, strokesBefore });
      } else if (swaps[swap]?.afterStrokeId === id && swaps[swap]!.cleanCount === clean)
        result.push({ action: swaps[swap++]!, strokesBefore });
      else if (cleans[clean]?.afterStrokeId === id) result.push({ action: cleans[clean++]!, strokesBefore });
      else break;
    }
  };
  anchored(null, 0);
  look.strokes.forEach((stroke, index) => {
    result.push({ action: stroke, strokesBefore: index });
    anchored(stroke.id, index + 1);
  });
  if (clean !== cleans.length || swap !== swaps.length || gem !== gems.length)
    throw new Error('Historique incohérent : action sans ancrage.');
  return result;
}

/**
 * État après les `count` premiers gestes et les actions ancrées juste après eux. `undone` liste les actions retirées du
 * plus récent au plus ancien, dans l'ordre où des annulations successives les empileraient pour Rétablir.
 */
export function rewindJournal(look: MakeupLook, count: number): { look: MakeupLook; undone: HistoryAction[] } {
  if (!Number.isInteger(count) || count < 0 || count > look.strokes.length)
    throw new Error('Point d’historique invalide.');
  const actions = journalActions(look),
    keep = actions.findIndex(entry => isStroke(entry.action) && entry.strokesBefore >= count);
  const removed =
    keep < 0
      ? []
      : actions
          .slice(keep)
          .map(entry => entry.action)
          .reverse();
  let next = structuredClone(look);
  // Les actions retirées sont prises dans l'état où Annuler les trouverait : un geste retiré après l'annulation d'un
  // changement de teinte porte déjà les identifiants de la teinte d'avant.
  const undone: HistoryAction[] = [];
  for (const action of removed) {
    if (isShadeSwap(action)) {
      if (!hasShadeSwaps(next)) throw new Error('Historique incohérent : teinte sans format v0.23.');
      const reverted = revertShadeSwap(next);
      next = reverted.look;
      undone.push(reverted.event);
    } else if (isFaceGemGroup(action)) {
      if (!hasMakeupFx(next)) throw new Error('Historique incohérent : strass sans format v0.25.');
      const popped = popFaceGemGroup(next);
      next = popped.look;
      undone.push({ model: 'face-gems-v1', id: popped.gems[0]!.id, gems: popped.gems });
    } else if (isStroke(action)) {
      const stroke = next.strokes.pop()!;
      undone.push(stroke);
      // Comme Annuler : le pinceau retrouve la charge qu'il avait au début du geste retiré.
      if ('transfer' in stroke && stroke.transfer && next.schemaVersion !== '0.1.0') {
        const layer = next.layers.find(entry => entry.id === stroke.layerId)!;
        next.brushReserves[layer.productId] = stroke.load;
      }
    } else if (hasPickup(next)) undone.push(next.toolCleanEvents.pop()!);
  }
  return { look: next, undone };
}

/** Réapplique un groupe retiré par `rewindJournal`, du plus ancien au plus récent ; `reserves` rend les réserves d'avant le retour. */
export function replayGroup(look: MakeupLook, actions: readonly HistoryAction[], reserves?: Record<string, number>) {
  let next = structuredClone(look);
  for (const action of actions) {
    if (isShadeSwap(action)) next = applyShadeSwap(next, action);
    else if (isFaceGemGroup(action)) next = addFaceGems(next, action.gems);
    else if (isStroke(action)) next.strokes.push(action);
    else if (hasPickup(next)) next.toolCleanEvents.push(action);
    else throw new Error('Action d’historique incompatible.');
  }
  if (reserves && next.schemaVersion !== '0.1.0') next.brushReserves = structuredClone(reserves);
  return next;
}
