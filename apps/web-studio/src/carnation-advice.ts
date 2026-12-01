import { sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';

/**
 * Conseiller carnation (`carnation-advice-v1`) : guide d'interface, hors MakeupLook et hors projet.
 * Copie légère de la table `carnations` de `data/look-templates.json` (71 Ko, chargé à la demande), tenue à jour par
 * `tests/carnation-advice.test.ts`. Les classes viennent de la clarté L* mesurée de la pommette nue au rendu
 * (`knowledge/maquillage/etalonnage.md`) : ce n'est pas une mesure de la vraie peau d'une personne.
 */
export type Carnation = 'claire' | 'moyenne' | 'foncee' | 'tres-foncee';
export const CARNATION_FACES: Readonly<Record<string, Carnation>> = {
  aera: 'claire',
  vivian: 'claire',
  aoi: 'claire',
  tuya: 'moyenne',
  'makeup-neutral': 'moyenne',
  lani: 'moyenne',
  ada: 'foncee',
  asha: 'foncee',
  zuri: 'tres-foncee',
};
const DARK: Readonly<Record<string, string>> = {
  'anticernes-clair': 'anticernes-profond',
  'anticernes-moyen': 'anticernes-profond',
  'contour-creme-froid': 'contour-creme-espresso',
  'bronzer-creme-chaud': 'contour-creme-espresso',
  'highlighter-champagne': 'highlighter-dore',
  'blush-rose': 'blush-prune',
  'blush-creme-rose': 'blush-creme-baie',
  'fard-beige-rose': 'fard-cuivre',
  'fard-caramel': 'fard-chocolat',
  'fard-taupe': 'fard-chocolat',
  'rouge-nude': 'rouge-brun-cacao',
  'crayon-levres-nude': 'crayon-levres-brun',
};
export const CARNATION_SUBSTITUTES: Readonly<Partial<Record<Carnation, Readonly<Record<string, string>>>>> = {
  moyenne: { 'contour-creme-froid': 'contour-creme-espresso' },
  foncee: { 'fond-teint-clair': 'fond-teint-cacao', 'fond-teint-dore': 'fond-teint-cacao', ...DARK },
  'tres-foncee': { 'fond-teint-clair': 'fond-teint-espresso', 'fond-teint-dore': 'fond-teint-espresso', ...DARK },
};
export const CARNATIONS: readonly Carnation[] = ['claire', 'moyenne', 'foncee', 'tres-foncee'];
export const CARNATION_NAMES: Record<Carnation, string> = {
  claire: 'peau claire',
  moyenne: 'peau moyenne',
  foncee: 'peau foncée',
  'tres-foncee': 'peau très foncée',
};
export const faceCarnation = (face: string | undefined): Carnation => CARNATION_FACES[face ?? ''] ?? 'moyenne';

export type ShadeFit = 'adapte' | 'autre' | null;
/**
 * Une teinte est « adaptée » si la table la propose pour cette carnation, ou si elle n'est remplacée que pour d'autres
 * carnations. Elle est « prévue pour une autre carnation » si la table la remplace ici, ou si elle n'est proposée qu'à
 * d'autres. Les teintes absentes de la table restent sans avis.
 */
export function shadeFit(id: string, carnation: Carnation): ShadeFit {
  const here = CARNATION_SUBSTITUTES[carnation] ?? {};
  const sources = new Set(Object.keys(here)),
    targets = new Set(Object.values(here));
  if (targets.has(id)) return 'adapte';
  if (sources.has(id)) return 'autre';
  const others = CARNATIONS.filter(c => c !== carnation).map(c => CARNATION_SUBSTITUTES[c] ?? {});
  if (others.some(table => id in table)) return 'adapte';
  if (others.some(table => Object.values(table).includes(id))) return 'autre';
  return null;
}
/** Teinte suggérée à la place de `id` pour cette carnation (la table, sinon aucune). */
export const suggestedShade = (id: string, carnation: Carnation) => CARNATION_SUBSTITUTES[carnation]?.[id] ?? null;

export interface ShadeAdvice {
  productId: string;
  source: string;
  label: string;
  suggestion: string | null;
}
/** Bilan des teintes de l'étude pour ce visage : seulement les produits prévus pour une autre carnation. */
export function kitAdvice(products: readonly CosmeticProduct[], carnation: Carnation): ShadeAdvice[] {
  return products.flatMap(product => {
    const source = sourceProductId(product);
    return shadeFit(source, carnation) === 'autre'
      ? [{ productId: product.id, source, label: product.label, suggestion: suggestedShade(source, carnation) }]
      : [];
  });
}
