import { hasPickup, hasShadeSwaps, type BrushStroke, type MakeupLook } from '../../../packages/domain/src';
import { hasMakeupFx } from '../../../packages/domain/src/makeup-fx';

export function paintedLayerIds(look: MakeupLook): Set<string> {
  const ids = new Set<string>();
  for (const saved of look.strokes) {
    if (saved.mode === 'erase') continue;
    const stroke: BrushStroke = saved;
    for (const id of stroke.surface?.layerIds ?? [stroke.layerId]) ids.add(id);
  }
  return ids;
}

/** Retire les calques ciblés du journal, sans retirer leurs emplacements de la trousse. */
export function withoutLayerPaint(look: MakeupLook, ids: ReadonlySet<string>): MakeupLook | null {
  const strokes: BrushStroke[] = [],
    anchors = new Map<string, string | null>();
  let changed = false;
  for (const saved of look.strokes) {
    const stroke: BrushStroke = saved;
    const participants = stroke.surface?.layerIds ?? [stroke.layerId];
    const remaining = participants.filter(id => !ids.has(id));
    changed ||= remaining.length !== participants.length;
    if (remaining.length === participants.length) strokes.push(stroke);
    else if (remaining.length && stroke.surface) {
      strokes.push({
        ...stroke,
        layerId: ids.has(stroke.layerId) ? remaining[0]! : stroke.layerId,
        surface: { ...stroke.surface, layerIds: remaining },
      });
    }
    anchors.set(stroke.id, strokes.at(-1)?.id ?? null);
  }
  if (!changed) return null;
  if (!hasPickup(look)) return { ...look, strokes };
  const anchor = (id: string | null) => (id === null ? null : (anchors.get(id) ?? null));
  return {
    ...look,
    strokes,
    toolCleanEvents: look.toolCleanEvents.map(clean => ({ ...clean, afterStrokeId: anchor(clean.afterStrokeId) })),
    // shade-swap-v1 : un changement de teinte suit les nettoyages, au même rang ; le nombre de nettoyages ne change pas.
    ...(hasShadeSwaps(look) && {
      shadeSwaps: look.shadeSwaps.map(swap => ({ ...swap, afterStrokeId: anchor(swap.afterStrokeId) })),
    }),
    // face-gems-v1 : réancrer les strass si leur geste de référence a disparu avec le calque effacé.
    ...(hasMakeupFx(look) && {
      faceGems: look.faceGems.map(gem => ({ ...gem, afterStrokeId: anchor(gem.afterStrokeId) })),
    }),
  };
}
