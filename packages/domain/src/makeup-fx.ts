import { hasPaintMapping } from './paint-mapping';
import { hasShadeSwaps } from './shade-swap';
import type { CosmeticProduct, FaceGem, FaceGemKind, FaceGemSize, MakeupLook } from './types';
import type { CanonicalUV } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';

/**
 * Atelier FX (lot 30, MakeupLook v0.25) : trois ajouts facultatifs et indépendants des solveurs.
 *
 * - makeup-fx-v1 : finis optiques d'un produit (duochrome, paillettes micro-facettes glitter-brdf-v2, fluorescence
 *   sous lumière noire). Seul le rendu les lit, par une surimpression enfant de la peau.
 * - face-gems-v1 : strass et perles posés sur le visage, ancrés par coordonnées de peinture, résolus en coordonnées
 *   barycentriques sur le triangle de peau affiché : ils suivent la morphologie et le visage vivant.
 * - brush-contact-v3 : pochoirs graphiques (brush-stencil-v1) d'un nouveau geste.
 *
 * Seule une étude v0.21 à v0.24 (masque v8 ou v9) passe en v0.25, au premier usage d'un de ces ajouts. Les gestes,
 * champs, masques, remplacements de teinte et le marqueur `paintMapping` d'une v0.24 sont conservés tels quels.
 * Modifier ces règles exige un nouveau modèle versionné.
 */
export const MAKEUP_FX = { model: 'makeup-fx-v1', maxGems: 400 } as const;
export const FACE_GEMS = {
  model: 'face-gems-v1',
  kinds: ['crystal', 'pearl', 'star', 'heart'] as const satisfies readonly FaceGemKind[],
  sizes: ['S', 'M', 'L'] as const satisfies readonly FaceGemSize[],
  /** Diamètre d’une gemme, en mètres ; `FaceGems` le convertit dans les unités locales de la peau (centimètres MetaHuman). */
  diameter: { S: 0.0018, M: 0.0028, L: 0.0042 } as const satisfies Record<FaceGemSize, number>,
} as const;
export type FxLook = Extract<MakeupLook, { schemaVersion: '0.25.0' | '0.26.0' }>;
/** Action d'historique : une pose de gemmes (et son éventuel miroir), comme un geste pour Annuler/Rétablir. */
export interface FaceGemGroup {
  model: 'face-gems-v1';
  /** Identifiant de la première gemme du groupe. */
  id: string;
  gems: FaceGem[];
}

export const hasMakeupFx = (look: Pick<MakeupLook, 'schemaVersion'>): look is FxLook =>
  look.schemaVersion === '0.26.0' || look.schemaVersion === '0.25.0';
/** Études qui peuvent recevoir l'Atelier FX : masque v8/v9, v0.21 et suivantes. */
export const canUseMakeupFx = (look: Pick<MakeupLook, 'schemaVersion'>) =>
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.22.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0';
export const productHasFx = (product: CosmeticProduct) => !!product.fx;

/** Promotion additive au premier usage : rien d'autre ne change que la version et les deux journaux vides. */
export function makeupFxLook(look: MakeupLook): FxLook {
  if (hasMakeupFx(look)) return look;
  if (!canUseMakeupFx(look))
    throw new Error('L’Atelier FX exige une étude récente : ouvrez une nouvelle étude pour l’utiliser.');
  const next = {
    ...look,
    schemaVersion: '0.25.0',
    shadeSwaps: hasShadeSwaps(look) ? look.shadeSwaps : [],
    faceGems: [],
  } as unknown as FxLook & { paintMapping?: unknown };
  if (!hasPaintMapping(look)) delete next.paintMapping;
  return next as FxLook;
}

/** Une étude a-t-elle besoin du rendu FX (surimpression) ? Faux pour toute étude antérieure. */
export function lookFxProfile(look: MakeupLook) {
  const products = hasMakeupFx(look) ? look.products.filter(productHasFx) : [];
  const used = new Set(look.layers.map(layer => layer.productId));
  const active = products.filter(product => used.has(product.id));
  return {
    duochrome: active.some(product => !!product.fx?.duochrome),
    glitter: active.some(product => !!product.fx?.glitter),
    fluorescence: active.some(product => !!product.fx?.fluorescence),
  };
}

/** Nouvelle gemme, ancrée après le dernier geste et les nettoyages déjà faits. */
export function faceGem(
  look: MakeupLook,
  kind: FaceGemKind,
  size: FaceGemSize,
  uv: CanonicalUV,
  twist: number,
  group: number,
  id: string = crypto.randomUUID(),
): FaceGem {
  return {
    model: FACE_GEMS.model,
    id,
    kind,
    size,
    uv: { u: uv.u, v: uv.v },
    twist,
    group,
    afterStrokeId: look.strokes.at(-1)?.id ?? null,
    cleanCount: 'toolCleanEvents' in look ? look.toolCleanEvents.length : 0,
    swapCount: hasShadeSwaps(look) ? look.shadeSwaps.length : 0,
  };
}
export function addFaceGems(source: MakeupLook, gems: FaceGem[]): FxLook {
  const look = makeupFxLook(source);
  if (look.faceGems.length + gems.length > MAKEUP_FX.maxGems)
    throw new Error(`Limite de ${MAKEUP_FX.maxGems} strass atteinte.`);
  return { ...look, faceGems: [...look.faceGems, ...structuredClone(gems)] };
}
/** La dernière action de l'historique est-elle une pose de strass ? (même ancrage, aucun nettoyage ni remplacement depuis) */
export function lastActionIsFaceGem(look: MakeupLook) {
  if (!hasMakeupFx(look)) return false;
  const gem = look.faceGems.at(-1);
  return (
    !!gem &&
    gem.afterStrokeId === (look.strokes.at(-1)?.id ?? null) &&
    gem.cleanCount === look.toolCleanEvents.length &&
    gem.swapCount === look.shadeSwaps.length
  );
}
/** Retire le dernier groupe de gemmes (une pose et son éventuel miroir). */
export function popFaceGemGroup(look: FxLook): { look: FxLook; gems: FaceGem[] } {
  const last = look.faceGems.at(-1);
  if (!last) return { look, gems: [] };
  let start = look.faceGems.length - 1;
  while (start > 0 && look.faceGems[start - 1]!.group === last.group) start--;
  return {
    look: { ...look, faceGems: look.faceGems.slice(0, start) },
    gems: look.faceGems.slice(start),
  };
}
/** Gemmes d'un préfixe de `count` gestes : ancrées au plus sur le dernier geste gardé. */
export function faceGemsUpTo(look: MakeupLook, count: number): FaceGem[] {
  if (!hasMakeupFx(look)) return [];
  const kept = new Set(look.strokes.slice(0, count).map(stroke => stroke.id));
  return look.faceGems.filter(gem => gem.afterStrokeId === null || kept.has(gem.afterStrokeId));
}
