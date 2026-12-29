import { MAKEUP_FX, hasMakeupFx } from './makeup-fx';
import type { BrushStroke, MakeupLook } from './types';

// Module séparé : seul `parseLook` (chunk chargé à la demande) l'importe, il reste hors du démarrage.
/** Contrôles de lecture d'une étude v0.25 : ancrages ordonnés, gemmes dans le plan UV, pochoirs seulement en v0.25. */
export function validateMakeupFx(look: MakeupLook) {
  for (const saved of look.strokes) {
    const stroke = saved as BrushStroke;
    if (stroke.contact?.model === 'brush-contact-v3') {
      if (!hasMakeupFx(look) || !stroke.contact.stencil || stroke.mode === 'smudge')
        throw new Error('Pochoir graphique incompatible avec le format.');
    } else if (stroke.contact?.stencil && (stroke.contact.model !== 'brush-contact-v4' || stroke.mode === 'smudge'))
      throw new Error('Pochoir graphique sans contact v3.');
  }
  for (const product of look.products)
    if (product.fx && !hasMakeupFx(look)) throw new Error('Fini FX incompatible avec le format.');
  if (!hasMakeupFx(look)) return;
  const strokeIndex = new Map(look.strokes.map((stroke, index) => [stroke.id, index]));
  const cleanAnchor = look.toolCleanEvents.map(clean =>
    clean.afterStrokeId === null ? -1 : (strokeIndex.get(clean.afterStrokeId) ?? -2),
  );
  const swapAnchor = look.shadeSwaps.map(swap => ({
    stroke: swap.afterStrokeId === null ? -1 : (strokeIndex.get(swap.afterStrokeId) ?? -2),
    clean: swap.cleanCount,
  }));
  const ids = new Set([
    ...look.strokes.map(stroke => stroke.id),
    ...look.toolCleanEvents.map(clean => clean.id),
    ...look.shadeSwaps.map(swap => swap.id),
  ]);
  let previous: [number, number, number] = [-1, 0, 0],
    previousGroup = -Infinity;
  if (look.faceGems.length > MAKEUP_FX.maxGems) throw new Error('Trop de strass dans cette étude.');
  for (const gem of look.faceGems) {
    if (ids.has(gem.id)) throw new Error('Identifiants d’historique dupliqués.');
    ids.add(gem.id);
    const anchor = gem.afterStrokeId === null ? -1 : strokeIndex.get(gem.afterStrokeId);
    if (anchor === undefined) throw new Error('Strass sans ancrage valide.');
    const before = cleanAnchor.filter(at => at < anchor).length,
      upTo = cleanAnchor.filter(at => at <= anchor).length;
    const beforeSwaps = swapAnchor.filter(
      at => at.stroke < anchor || (at.stroke === anchor && at.clean < gem.cleanCount),
    ).length;
    const upToSwaps = swapAnchor.filter(
      at => at.stroke < anchor || (at.stroke === anchor && at.clean <= gem.cleanCount),
    ).length;
    const sameGroupMismatch =
      gem.group === previousGroup &&
      (anchor !== previous[0] || gem.cleanCount !== previous[1] || gem.swapCount !== previous[2]);
    if (
      gem.cleanCount < before ||
      gem.cleanCount > upTo ||
      gem.swapCount < beforeSwaps ||
      gem.swapCount > upToSwaps ||
      anchor < previous[0] ||
      (anchor === previous[0] && gem.cleanCount < previous[1]) ||
      gem.swapCount < previous[2] ||
      gem.group < previousGroup ||
      sameGroupMismatch
    )
      throw new Error('Chronologie des strass invalide.');
    previous = [anchor, gem.cleanCount, gem.swapCount];
    previousGroup = gem.group;
  }
}
