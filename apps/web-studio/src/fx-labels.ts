import type { FaceGemKind, FaceGemSize } from '../../../packages/domain/src/types';
import type { StencilShape } from '../../../packages/domain/src/brush-stencil';

/** Libellés de l'Atelier FX, partagés par son panneau et la capsule d'outil (chargés à la demande avec eux). */
export const FACE_GEM_LABELS: Record<FaceGemKind, string> = {
  crystal: 'Strass cristal',
  pearl: 'Perle',
  star: 'Étoile dorée',
  heart: 'Cœur',
};
export const STENCIL_LABELS: Record<StencilShape, string> = {
  star: 'Étoile',
  heart: 'Cœur',
  crescent: 'Croissant',
  constellation: 'Constellation de taches',
  wing: 'Aile d’eyeliner',
  drop: 'Goutte',
};
export const GEM_SIZE_LABELS: Record<FaceGemSize, string> = { S: 'Petit', M: 'Moyen', L: 'Grand' };
