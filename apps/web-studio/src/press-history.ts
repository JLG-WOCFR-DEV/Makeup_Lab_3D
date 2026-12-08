import {
  hasPickup,
  type BrushStroke,
  type MakeupLook,
  type ShadeSwapEvent,
  type ToolCleanEvent,
} from '../../../packages/domain/src';
import type { FaceGemGroup } from '../../../packages/domain/src/makeup-fx';

/**
 * Regroupement des gestes par appui pour annuler et rétablir, sorti de `Studio` (lot 5.4, suite) sans changement de
 * comportement. `pressOf` associe l'identifiant d'un geste à son numéro d'appui ; un geste absent forme un groupe à lui seul.
 */
export type PressIndex = ReadonlyMap<string, number>;

/** Nombre de gestes en fin de journal issus du même appui que le dernier ; un nettoyage ancré au milieu arrête le groupe. */
export function pressTail(
  pressOf: PressIndex,
  strokes: readonly BrushStroke[],
  cleans: readonly ToolCleanEvent[] = [],
) {
  const press = pressOf.get(strokes.at(-1)?.id ?? '');
  let count = strokes.length ? 1 : 0;
  if (press === undefined) return count;
  while (count < strokes.length) {
    const stroke = strokes[strokes.length - 1 - count]!;
    if (pressOf.get(stroke.id) !== press || cleans.some(clean => clean.afterStrokeId === stroke.id)) break;
    count++;
  }
  return count;
}

/** Gestes à rétablir ensemble, dans l'ordre du journal : le sommet de la pile est le plus ancien du groupe. */
export function redoGroup(
  pressOf: PressIndex,
  redoStack: readonly (BrushStroke | ToolCleanEvent | ShadeSwapEvent | FaceGemGroup)[],
) {
  const top = redoStack.at(-1);
  if (!top || !('samples' in top)) return [];
  const press = pressOf.get(top.id),
    group = [top];
  if (press === undefined) return group;
  for (let i = redoStack.length - 2; i >= 0; i--) {
    const action = redoStack[i]!;
    if (!('samples' in action) || pressOf.get(action.id) !== press) break;
    group.push(action);
  }
  return group;
}

/** Retire le dernier appui du look donné (mutation) et rend sa charge au pinceau ; renvoie les gestes, du plus récent au plus ancien. */
export function popPress(pressOf: PressIndex, look: MakeupLook) {
  const count = pressTail(pressOf, look.strokes, hasPickup(look) ? look.toolCleanEvents : []),
    removed: BrushStroke[] = [];
  for (let i = 0; i < count; i++) {
    const stroke = look.strokes.pop()!;
    removed.push(stroke);
    if ('transfer' in stroke && stroke.transfer && look.schemaVersion !== '0.1.0') {
      const layer = look.layers.find(layer => layer.id === stroke.layerId)!;
      look.brushReserves[layer.productId] = stroke.load;
    }
  }
  return removed;
}

/**
 * Nombre d'appuis du journal, tel que l'utilisateur les compte (bilan UX du 8 décembre) : un glisser que la recharge du
 * pinceau illimité découpe en plusieurs gestes compte une fois, comme Annuler. Un geste sans appui connu (étude ouverte,
 * exemple, rejeu) compte pour un ; le journal et `snapshot.strokes` restent inchangés.
 */
export function countPresses(pressOf: PressIndex, strokes: readonly BrushStroke[]) {
  let count = 0,
    previous: number | undefined;
  for (const stroke of strokes) {
    const press = pressOf.get(stroke.id);
    if (press === undefined || press !== previous) count++;
    previous = press;
  }
  return count;
}
