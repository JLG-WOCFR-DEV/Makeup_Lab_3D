import { sourceProductId } from '../../domain/src/skin-application';
import type { CosmeticProduct } from '../../domain/src';

/**
 * makeup-sparkle-v1 — paillettes et micro-nacres directionnelles (28 novembre 2026).
 *
 * Réglage de rendu, hors look et hors projet : les produits et leurs paramètres ne changent pas. Une table attribue à
 * quelques produits satinés ou brillants du catalogue une part de paillettes (grosses particules, reflets ponctuels) et
 * une part de micro-nacre (particules fines, reflet satiné continu à distance). La composition de ces deux poids suit
 * la couverture matérielle de `cosmetic-surface-v1` : un film posé dessus les recouvre. Modifier une valeur exige un
 * nouveau modèle versionné.
 */
export const MAKEUP_SPARKLE = {
  model: 'makeup-sparkle-v1',
  /** Particules par unité d'UV canonique (≈ 0,45 mm et 0,15 mm sur le visage neutre). */
  glitterCells: 420,
  pearlCells: 1300,
  /** Part des cellules occupées par une particule. */
  glitterDensity: 0.32,
  pearlDensity: 0.55,
  /** Rayon du disque d'une particule, en fraction de cellule. */
  glitterRadius: 0.22,
  pearlRadius: 0.3,
  /** Inclinaison maximale de la facette par rapport à la peau, en radians. */
  glitterTilt: 0.5,
  pearlTilt: 0.3,
  /** Exposant du lobe de reflet de chaque facette. */
  glitterSharpness: 280,
  pearlSharpness: 110,
  /** Gain appliqué à la lumière clé, pour un reflet plein. */
  glitterGain: 7,
  pearlGain: 3,
  /** Part de la teinte composée dans la couleur du reflet (le reste est blanc). */
  tint: 0.65,
} as const;
export type SparkleModel = 'off' | typeof MAKEUP_SPARKLE.model;

export interface SparkleProfile {
  glitter: number;
  pearl: number;
}
/** Produits du catalogue porteurs de particules, par identifiant source (les copies `-free` héritent). */
export const SPARKLE_PRODUCTS: Readonly<Record<string, SparkleProfile>> = {
  'fard-cuivre': { glitter: 0.9, pearl: 0.35 },
  'fard-or-rose': { glitter: 0.25, pearl: 0.7 },
  'fard-bronze': { glitter: 0.1, pearl: 0.5 },
  'fard-ivoire': { glitter: 0, pearl: 0.55 },
  'highlighter-champagne': { glitter: 0.05, pearl: 0.85 },
  'highlighter-dore': { glitter: 0.12, pearl: 0.85 },
};
const NONE: SparkleProfile = { glitter: 0, pearl: 0 };
export function sparkleProfile(product: CosmeticProduct): SparkleProfile {
  return SPARKLE_PRODUCTS[sourceProductId(product)] ?? NONE;
}
