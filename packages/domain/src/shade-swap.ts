import { validateBrowProduct } from './brow-cosmetics';
import { validateSkinApplication } from './skin-application';
import { validateSurfaceProduct } from './surface-cosmetics';
import type { BrushStroke, CosmeticProduct, MakeupLook, ShadeSwapEvent } from './types';

/**
 * shade-swap-v1 (MakeupLook v0.23) : remplacer la teinte d'un produit déjà posé.
 *
 * Le remplacement est rétroactif : la nouvelle définition prend la place de l'ancienne dans `look.products`, à la même
 * position, et le journal se rejoue tel quel avec elle. Les références au produit sont renommées (calques, gestes,
 * réserves, nettoyages) pour garder l'identifiant `<source>-free` de skin-application-v1. Aucun geste ne change de
 * modèle de transfert, de contact ou de prélèvement : seules les teintes de la même famille de solveur, sur la même
 * surface et les mêmes zones, sont acceptées. L'événement garde les deux définitions : annuler, rétablir, l'archive et
 * le rechargement restituent exactement la trousse de chaque instant. Les clés du cache de rejeu hachent déjà la
 * définition complète de chaque produit atteint (`boundaryKeys`) : un préfixe qui n'atteint pas le produit garde ses
 * checkpoints, les autres sont recalculés.
 *
 * Seule une étude v0.21 ou v0.22 (masque v8) passe en v0.23, au premier remplacement. Une étude v0.24
 * (skin-uv1-repair-v1 = v0.23 + `paintMapping`, linéarisation du lot 6) porte déjà `shadeSwaps` et garde sa version :
 * un remplacement ne change jamais le mapping de peinture. Modifier ces règles exige un nouveau modèle versionné.
 */
export const SHADE_SWAP = { model: 'shade-swap-v1', maxEvents: 200 } as const;
type SwapLook = Extract<MakeupLook, { schemaVersion: '0.23.0' | '0.24.0' | '0.25.0' | '0.26.0' }>;

/** Études qui portent un journal `shadeSwaps` (v0.23, et v0.24 qui le contient toujours, éventuellement vide). */
export const hasShadeSwaps = (look: Pick<MakeupLook, 'schemaVersion'>): look is SwapLook =>
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0';
/** Études qui peuvent recevoir un remplacement de teinte (masque v8, v0.21 et suivantes). */
export const canSwapShade = (look: Pick<MakeupLook, 'schemaVersion'>) =>
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.22.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0';

/** Promotion au premier remplacement seulement ; les gestes, les champs et le masque restent ceux de v0.21/v0.22. v0.24 reste v0.24. */
export function shadeSwapLook(look: MakeupLook): SwapLook {
  if (hasShadeSwaps(look)) return look;
  if (!canSwapShade(look))
    throw new Error('Cette étude ancienne garde ses teintes : ouvrez une nouvelle étude pour changer de teinte.');
  return { ...look, schemaVersion: '0.23.0', shadeSwaps: [] } as SwapLook;
}

const FAMILIES: Record<CosmeticProduct['family'], string> = { powder: 'poudre', cream: 'crème', gloss: 'gloss' };
/** Raison du refus, ou null si `to` peut remplacer `from` sans changer le solveur d'aucun geste. */
export function shadeSwapRefusal(from: CosmeticProduct, to: CosmeticProduct): string | null {
  if (from.id === to.id) return 'Cette teinte est déjà posée.';
  if (from.family !== to.family)
    return `« ${to.label} » est un produit ${FAMILIES[to.family]}, « ${from.label} » un produit ${FAMILIES[from.family]} : les gestes posés ne peuvent pas être rejoués avec une autre famille de produit.`;
  if (
    canonical(from.browCosmetic ?? null) !== canonical(to.browCosmetic ?? null) ||
    canonical(from.surfaceCosmetic ?? null) !== canonical(to.surfaceCosmetic ?? null)
  )
    return `« ${to.label} » ne s'applique pas sur la même surface (peau, sourcils, cils ou duvet) que « ${from.label} ».`;
  if (
    (from.application?.zone ?? null) !== (to.application?.zone ?? null) ||
    canonical([...from.allowedRegions].sort()) !== canonical([...to.allowedRegions].sort())
  )
    return `« ${to.label} » ne couvre pas les mêmes zones que « ${from.label} ».`;
  return null;
}

/** Événement du remplacement de `productId` par `to`, ancré après le dernier geste et les nettoyages déjà faits. */
export function shadeSwapEvent(
  look: MakeupLook,
  productId: string,
  to: CosmeticProduct,
  id: string = crypto.randomUUID(),
): ShadeSwapEvent {
  const from = look.products.find(product => product.id === productId);
  if (!from) throw new Error('Ce produit n’est pas dans l’étude.');
  return {
    model: SHADE_SWAP.model,
    id,
    afterStrokeId: look.strokes.at(-1)?.id ?? null,
    cleanCount: 'toolCleanEvents' in look ? look.toolCleanEvents.length : 0,
    from: structuredClone(from),
    to: structuredClone(to),
  };
}

/** Applique un remplacement (nouveau ou rétabli). Lève une erreur lisible si la trousse ou l'étude ne s'y prête pas. */
export function applyShadeSwap(source: MakeupLook, event: ShadeSwapEvent): SwapLook {
  const look = shadeSwapLook(source);
  const refusal = shadeSwapRefusal(event.from, event.to);
  if (refusal) throw new Error(refusal);
  const current = look.products.find(product => product.id === event.from.id);
  if (!current || canonical(current) !== canonical(event.from))
    throw new Error('La teinte remplacée ne correspond plus à l’étude.');
  if (look.products.some(product => product.id === event.to.id))
    throw new Error(`« ${event.to.label} » est déjà dans l’étude.`);
  if (look.shadeSwaps.length >= SHADE_SWAP.maxEvents)
    throw new Error(`Limite de ${SHADE_SWAP.maxEvents} changements de teinte atteinte.`);
  if (
    event.afterStrokeId !== (look.strokes.at(-1)?.id ?? null) ||
    event.cleanCount !== ('toolCleanEvents' in look ? look.toolCleanEvents.length : 0)
  )
    throw new Error('Changement de teinte hors de l’ordre de l’historique.');
  const next = renameProduct(look, event.from, event.to) as SwapLook;
  if (next.layers.some((layer, index) => next.layers.findIndex(other => other.id === layer.id) !== index))
    throw new Error('Identifiants de calques en conflit.');
  next.shadeSwaps = [...next.shadeSwaps, structuredClone(event)];
  // Garde-fou : l'annulation doit rendre l'étude au caractère près.
  if (canonical(revertShadeSwap(next).look) !== canonical(look))
    throw new Error('Ce changement de teinte ne serait pas réversible.');
  return next;
}

/** Retire le dernier remplacement et rend la définition précédente ; renvoie l'événement retiré pour rétablir. */
export function revertShadeSwap(look: SwapLook): { look: SwapLook; event: ShadeSwapEvent } {
  const event = look.shadeSwaps.at(-1);
  if (!event) throw new Error('Aucun changement de teinte à annuler.');
  const current = look.products.find(product => product.id === event.to.id);
  if (!current || canonical(current) !== canonical(event.to))
    throw new Error('La teinte posée ne correspond plus à l’historique.');
  const next = renameProduct(look, event.to, event.from) as SwapLook;
  next.shadeSwaps = look.shadeSwaps.slice(0, -1);
  return { look: next, event };
}

/** Le dernier événement de l'historique est-il ce remplacement ? (même ancrage, aucun nettoyage depuis) */
export function lastActionIsShadeSwap(look: MakeupLook) {
  if (!hasShadeSwaps(look)) return false;
  const event = look.shadeSwaps.at(-1);
  return (
    !!event &&
    event.afterStrokeId === (look.strokes.at(-1)?.id ?? null) &&
    event.cleanCount === look.toolCleanEvents.length
  );
}

/** Contrôles de lecture d'une étude v0.23 ou v0.24 : ancrages ordonnés et chaîne de définitions cohérente jusqu'à la trousse courante. */
export function validateShadeSwaps(look: MakeupLook) {
  if (!hasShadeSwaps(look)) return;
  const strokeIndex = new Map(look.strokes.map((stroke, index) => [stroke.id, index]));
  const cleanAnchor = look.toolCleanEvents.map(clean =>
    clean.afterStrokeId === null ? -1 : (strokeIndex.get(clean.afterStrokeId) ?? -2),
  );
  const ids = new Set([...look.strokes.map(stroke => stroke.id), ...look.toolCleanEvents.map(clean => clean.id)]);
  let previous: [number, number] = [-1, 0];
  for (const event of look.shadeSwaps) {
    if (ids.has(event.id)) throw new Error('Identifiants d’historique dupliqués.');
    ids.add(event.id);
    const anchor = event.afterStrokeId === null ? -1 : strokeIndex.get(event.afterStrokeId);
    if (anchor === undefined) throw new Error('Changement de teinte sans ancrage valide.');
    const before = cleanAnchor.filter(at => at < anchor).length,
      upTo = cleanAnchor.filter(at => at <= anchor).length;
    if (
      event.cleanCount < before ||
      event.cleanCount > upTo ||
      anchor < previous[0] ||
      (anchor === previous[0] && event.cleanCount < previous[1])
    )
      throw new Error('Chronologie des changements de teinte invalide.');
    previous = [anchor, event.cleanCount];
  }
  const products = look.products.map(product => structuredClone(product));
  for (const event of [...look.shadeSwaps].reverse()) {
    const index = products.findIndex(product => product.id === event.to.id);
    if (index < 0 || canonical(products[index]) !== canonical(event.to))
      throw new Error('Changement de teinte incohérent avec la trousse.');
    const refusal = shadeSwapRefusal(event.from, event.to);
    if (refusal) throw new Error(`Changement de teinte invalide : ${refusal}`);
    if (products.some((product, at) => at !== index && product.id === event.from.id))
      throw new Error('Changement de teinte en conflit avec un autre produit.');
    validateSkinApplication(event.from);
    validateBrowProduct(event.from);
    validateSurfaceProduct(event.from);
    products[index] = structuredClone(event.from);
  }
}

/** Renomme toutes les références d'un produit ; les identifiants et libellés qui ne suivent pas la convention restent. */
function renameProduct(look: MakeupLook, from: CosmeticProduct, to: CosmeticProduct): MakeupLook {
  const next = structuredClone(look);
  const layerIds = new Map<string, string>();
  next.products = next.products.map(product => (product.id === from.id ? structuredClone(to) : product));
  next.layers = next.layers.map(layer => {
    if (layer.productId !== from.id) return layer;
    const id = layer.id === `${from.id}-${layer.region}` ? `${to.id}-${layer.region}` : layer.id;
    if (id !== layer.id) layerIds.set(layer.id, id);
    const label = layer.label.startsWith(`${from.label} / `)
      ? `${to.label} / ${layer.label.slice(from.label.length + 3)}`
      : layer.label;
    return { ...layer, id, productId: to.id, label };
  });
  next.strokes = next.strokes.map(saved => {
    const stroke: BrushStroke = saved;
    const layerId = layerIds.get(stroke.layerId) ?? stroke.layerId;
    const surface = stroke.surface && {
      ...stroke.surface,
      layerIds: stroke.surface.layerIds.map(id => layerIds.get(id) ?? id),
    };
    return layerId === stroke.layerId &&
      (!surface || surface.layerIds.every((id, i) => id === stroke.surface!.layerIds[i]))
      ? saved
      : ({ ...stroke, layerId, ...(surface && { surface }) } as typeof saved);
  });
  if ('brushReserves' in next)
    next.brushReserves = Object.fromEntries(
      Object.entries(next.brushReserves).map(([id, value]) => [id === from.id ? to.id : id, value]),
    );
  if ('toolCleanEvents' in next)
    next.toolCleanEvents = next.toolCleanEvents.map(clean =>
      clean.productId === from.id ? { ...clean, productId: to.id } : clean,
    );
  return next;
}

/** JSON aux clés triées : deux définitions égales quelle que soit l'origine de l'objet. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : entry,
  );
}
