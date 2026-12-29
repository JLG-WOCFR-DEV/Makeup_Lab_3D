import type { BrushStroke, MakeupLook } from './types';

/**
 * mascara-profile-v1 (MakeupLook v0.22) : profil de dépôt racine → pointe d'un geste de mascara.
 * Le goupillon se charge au ras des racines (zigzag) puis se vide en tirant vers les pointes : la part déposée
 * par empreinte vaut 1 tant que l'empreinte reste à `hold` du départ du geste dans l'îlot UV des cils, puis
 * descend en douceur jusqu'à `tip` à `reach` (longueur typique d'un tiré racine → pointe dans l'îlot, mesurée
 * sur les chemins des recettes draft15 : 0,003 à 0,0074). La matière non déposée reste dans la réserve.
 * C'est un facteur scalaire du budget planifié sur CPU (`FiniteBrushPlan`), partagé tel quel par le GPU.
 * Modifier une valeur exige un nouveau modèle versionné ; un geste sans `profile` garde le transfert historique.
 */
export const MASCARA_PROFILE = {
  model: 'mascara-profile-v1',
  profile: 'mascara-root-tip-v1',
  hold: 0.001,
  reach: 0.006,
  tip: 0.35,
} as const;

export function mascaraProfileWeight(distanceUV: number) {
  const { hold, reach, tip } = MASCARA_PROFILE;
  const t = Math.min(1, Math.max(0, (distanceUV - hold) / (reach - hold)));
  return 1 - (1 - tip) * t * t * (3 - 2 * t);
}

export const hasMascaraProfile = (look: Pick<MakeupLook, 'schemaVersion'>) =>
  look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.22.0';
/** Seule une étude v0.21 (masque v8) passe en v0.22, au premier nouveau geste de mascara : rien d'autre ne change. */
export function mascaraProfileLook(look: MakeupLook): MakeupLook {
  if (look.schemaVersion !== '0.21.0') return look;
  return { ...look, schemaVersion: '0.22.0' } as MakeupLook;
}
export function validateMascaraProfile(look: MakeupLook, stroke: BrushStroke) {
  if (!stroke.transfer?.profile) return;
  const layer = look.layers.find(entry => entry.id === stroke.layerId),
    product = look.products.find(entry => entry.id === layer?.productId);
  if (
    !hasMascaraProfile(look) ||
    stroke.mode !== 'deposit' ||
    stroke.surface ||
    product?.surfaceCosmetic?.kind !== 'mascara'
  )
    throw new Error('Profil de mascara incompatible avec le geste, le produit ou le format.');
}
