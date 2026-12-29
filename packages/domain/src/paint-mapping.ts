import type { MakeupLook } from './types';

/**
 * skin-uv1-repair-v1 (MakeupLook v0.24, lot 6, 1er décembre 2026) : les gestes de l'étude sont enregistrés dans l'UV
 * de peinture corrigé de la peau MetaHuman, sans triangle retourné ni recouvrement (coins des yeux, plis de paupière,
 * ailes du nez, commissures). Le correctif est un fichier hors ligne par visage (`paint-uv-repair.json`), appliqué au
 * seul attribut `lidUV` ; UV0, UV1, géométrie, masques, grilles et solveurs ne changent pas. Une étude peinte garde
 * toujours son mapping : seule une étude vide v0.21 passe en v0.24 (ou une v0.23 sans geste ni nettoyage, qui garde ses
 * remplacements de teinte). Linéarisation du lot 6 : v0.24 = v0.23 (remplacements de teinte `shadeSwaps`, profil mascara
 * inclus) + ce marqueur ; une étude v0.24 accepte donc les remplacements de teinte sans changer de version.
 */
export const PAINT_MAPPING = { model: 'skin-uv1-repair-v1' } as const;
export type PaintMappingModel = typeof PAINT_MAPPING.model;

export const hasPaintMapping = (look: MakeupLook) =>
  (look.schemaVersion === '0.24.0' || look.schemaVersion === '0.26.0' || look.schemaVersion === '0.25.0') &&
  'paintMapping' in look &&
  look.paintMapping?.model === PAINT_MAPPING.model;

/** Étude vide seulement : aucun geste, nettoyage ni calque peint ne peut changer de repère. */
export function paintMappingLook(
  look: MakeupLook,
  mask: 'p1-regions-v8' | 'p1-regions-v9' = 'p1-regions-v8',
): MakeupLook {
  if (
    (look.schemaVersion !== '0.21.0' && look.schemaVersion !== '0.23.0') ||
    look.strokes.length ||
    look.toolCleanEvents.length
  )
    return look;
  const shadeSwaps = look.schemaVersion === '0.23.0' ? look.shadeSwaps : [];
  return {
    ...look,
    atlas: { ...look.atlas, regionMaskVersion: mask },
    schemaVersion: '0.24.0',
    shadeSwaps,
    paintMapping: { model: PAINT_MAPPING.model },
  } as MakeupLook;
}
