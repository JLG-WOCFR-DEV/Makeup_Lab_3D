import { readChoice, writePreference } from './preference-store';

/**
 * render-detail-v1 (lot 6) : niveau d'affichage des réglages de rendu. « Simple » (défaut) masque les modèles de
 * comparaison et les réglages experts ; « Avancé » montre tout, comme avant. Le masquage suit le mécanisme des groupes
 * de `RenderDials` : un réglage masqué n'a ni contrôle ni synchronisation, et le studio garde sa valeur. Préférence
 * d'interface, hors look et hors projet.
 */
export const RENDER_DETAIL_KEY = 'makeup-lab.render-detail.v1';
export const RENDER_DETAILS = ['simple', 'advanced'] as const;
export type RenderDetail = (typeof RENDER_DETAILS)[number];
export const isRenderDetail = (value: unknown): value is RenderDetail => RENDER_DETAILS.includes(value as RenderDetail);
export const preferredRenderDetail = (): RenderDetail => readChoice(RENDER_DETAIL_KEY, isRenderDetail, 'simple');
export const rememberRenderDetail = (detail: RenderDetail) => writePreference(RENDER_DETAIL_KEY, detail);

/**
 * Réglages DialKit réservés au mode Avancé, par chemin complet (« Groupe.Libellé ») ; une entrée qui finit par un point
 * couvre tout le groupe. Les chemins des cils incluent leur rangée (« Cils.Cils du haut.Épaisseur · % »).
 */
export const ADVANCED_DIALS: readonly string[] = [
  // Modèles de rendu et comparaisons historiques des cheveux (v1 à v15, cartes Epic, lisière précédente).
  'Cheveux.Qualité',
  'Cheveux.Répartition des fibres',
  'Cheveux.Quantité de fibres · %',
  'Cheveux.Douceur des reflets',
  'Cheveux.Racines · fondu en mm',
  'Cheveux.Variation de couleur · %',
  'Cheveux.Variation des reflets · %',
  'Cheveux.Courant d’air',
  'Cheveux.Creux entre les mèches',
  // Rendu des couleurs et occlusion : réglages de pipeline.
  'Éclairage.Rendu des couleurs',
  'Éclairage.Ombres de contact',
  // Modèles de peau et d'œil : activation ou retour aux versions précédentes.
  'Peau.',
  'Yeux.Cornée et larmes',
  'Yeux.Caustiques de la cornée',
  'Yeux.Pupilles sensibles à la lumière',
  'Peau.Oreilles à contre-jour',
  'Peau.Émail des dents',
  'Yeux.Ménisque lacrymal',
  'Yeux.Ombre douce des cils',
  // Modèle de composition des pigments (Kubelka-Munk ou alpha historique).
  'Pigments.Composition',
  'Vitiligo.Douceur des bords · %',
  'Vitiligo.Symétrie · %',
  'Cils.Cils du haut.Épaisseur · %',
  'Cils.Cils du haut.Densité · %',
  'Cils.Cils du bas.Épaisseur · %',
  'Cils.Cils du bas.Densité · %',
  'Visage vivant.Intensité · %',
  'Visage vivant.Moue après les lèvres',
  'Visage vivant.Faire la moue',
];
export const isAdvancedDial = (path: string) =>
  ADVANCED_DIALS.some(entry => (entry.endsWith('.') ? path.startsWith(entry) : path === entry));

type Config = Record<string, unknown>;
const isGroup = (value: unknown): value is Config =>
  !!value && typeof value === 'object' && !Array.isArray(value) && !('type' in value);
/** Retire d'une configuration DialKit les réglages réservés au mode Avancé ; un groupe vidé disparaît. */
export function simpleDialConfig<T extends Config>(config: T, prefix = ''): T {
  const result: Config = {};
  for (const [key, value] of Object.entries(config)) {
    if (key.startsWith('_')) {
      result[key] = value;
      continue;
    }
    const path = prefix + key;
    if (isAdvancedDial(path)) continue;
    // Un sous-groupe est un objet sans `type` (les contrôles DialKit sont des tableaux ou des objets typés).
    if (isGroup(value)) {
      const child = simpleDialConfig(value, `${path}.`);
      if (Object.keys(child).some(name => !name.startsWith('_'))) result[key] = child;
      continue;
    }
    result[key] = value;
  }
  return result as T;
}
/** Nombre de réglages d'une configuration DialKit réservés au mode Avancé (contrôles et actions). */
export function advancedDialCount(config: Config, prefix = ''): number {
  let count = 0;
  for (const [key, value] of Object.entries(config)) {
    if (key.startsWith('_')) continue;
    const path = prefix + key;
    if (isGroup(value)) count += advancedDialCount(value, `${path}.`);
    else if (isAdvancedDial(path)) count++;
  }
  return count;
}
