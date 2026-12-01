import { readPreference, writePreference } from './preference-store';
import type { CosmeticProduct } from '../../../packages/domain/src';
import { shelfCellOf } from './shelf-categories';

/** Parcours du studio : d'abord le personnage, puis le maquillage dans l'ordre d'une maquilleuse. Préférence d'interface, hors look et hors projet. */
interface WorkflowStep {
  id: string;
  label: string;
  title: string;
  hint: string;
  /** Groupes de réglages DialKit montrés à droite. */
  dials: readonly string[];
  /** Étape de maquillage : collections de produits proposées ; `null` pour toutes. Absent : étape sans peinture. */
  collections?: readonly string[] | null;
  /** Hors du rail : ouverte par `?step=` seulement. */
  hidden?: boolean;
}
export const WORKFLOW_STEPS = [
  {
    id: 'face',
    label: 'Visage',
    title: 'Le visage',
    hint: 'Choisissez un personnage, puis ajustez ses traits.',
    dials: ['Yeux', 'Peau', 'Taches de rousseur', 'Vitiligo', 'Visage vivant'],
  },
  {
    id: 'hair',
    label: 'Cheveux',
    title: 'Les cheveux',
    hint: 'Choisissez une coupe, puis sa couleur.',
    dials: ['Cheveux'],
  },
  {
    id: 'lashes',
    label: 'Cils',
    title: 'Les cils',
    hint: 'Style, proportions et couleur, en haut et en bas.',
    dials: ['Cils'],
  },
  { id: 'brows', label: 'Sourcils', title: 'Les sourcils', hint: 'Forme et teinte des sourcils.', dials: ['Sourcils'] },
  {
    id: 'jewelry',
    label: 'Bijoux',
    title: 'Bijoux et piercings',
    hint: 'Oreilles, nez, arcades et lèvres : ouvrez un emplacement, puis choisissez un modèle.',
    dials: ['Bijoux'],
  },
  {
    id: 'styles',
    label: 'Styles',
    title: 'Les styles',
    hint: 'Essayez un visage déjà maquillé ou composez votre trousse.',
    dials: [],
  },
  {
    id: 'complexion',
    label: 'Teint',
    title: 'Le teint',
    hint: 'Base, correction, fond de teint et anticernes.',
    dials: ['Zones'],
    collections: ['complexion'],
  },
  {
    id: 'sculpt',
    label: 'Sculpter',
    title: 'Sculpter et colorer',
    hint: 'Bronzer, contouring, blush, poudres et highlighter.',
    dials: ['Zones'],
    collections: ['powders', 'blush'],
  },
  {
    id: 'brow-makeup',
    label: 'Crayon & gel',
    title: 'Les sourcils maquillés',
    hint: 'Crayon pour dessiner, gel au goupillon pour coiffer.',
    dials: ['Zones'],
    collections: ['brows'],
  },
  {
    id: 'eyes',
    label: 'Yeux',
    title: 'Les yeux',
    hint: 'Base, fards, eyeliner et khôl.',
    dials: ['Zones'],
    collections: ['eyes'],
  },
  {
    id: 'mascara',
    label: 'Mascara',
    title: 'Mascara et faux cils',
    hint: 'Mascara au goupillon, ou faux cils.',
    dials: ['Zones'],
    collections: ['mascara', 'lashes'],
  },
  {
    id: 'lips',
    label: 'Lèvres',
    title: 'Les lèvres',
    hint: 'Contour, rouge, encre, baume et gloss.',
    dials: ['Zones'],
    collections: ['lipstick', 'gloss'],
  },
  // Tout le maquillage sur un seul écran, comme avant le parcours : réservé aux bancs de preuve (`?step=makeup`).
  {
    id: 'makeup',
    label: 'Maquillage',
    title: 'Le maquillage',
    hint: 'Tous les produits de l’étude.',
    dials: ['Zones'],
    collections: null,
    hidden: true,
  },
  {
    id: 'render',
    label: 'Rendu',
    title: 'Le rendu',
    hint: 'Niveau graphique, lumière et vues techniques.',
    dials: ['Graphismes', 'Zones', 'Éclairage', 'Pigments'],
  },
] as const satisfies readonly WorkflowStep[];
export type WorkflowStepId = (typeof WORKFLOW_STEPS)[number]['id'];
/** Les étapes du parcours guidé ; le rendu reste accessible à part, en bas du rail. */
export const GUIDED_STEPS = WORKFLOW_STEPS.filter(step => step.id !== 'render' && !('hidden' in step));
export const isWorkflowStep = (value: unknown): value is WorkflowStepId =>
  WORKFLOW_STEPS.some(step => step.id === value);
export const workflowStep = (id: WorkflowStepId): WorkflowStep => WORKFLOW_STEPS.find(step => step.id === id)!;
/** L'étape peint : produits, pinceaux et gestes sont proposés. */
export const paintsAt = (id: WorkflowStepId) => workflowStep(id).collections !== undefined;

/** Étape de maquillage d'un produit : par sa collection, sinon par ce qu'il sait maquiller (produits historiques). */
export function makeupStepOf(product: CosmeticProduct): WorkflowStepId {
  const collection = shelfCellOf(product);
  const step =
    collection &&
    WORKFLOW_STEPS.find(entry => 'collections' in entry && entry.collections?.some(id => id === collection));
  if (step) return step.id;
  if (product.browCosmetic) return 'brow-makeup';
  if (product.surfaceCosmetic?.kind === 'mascara') return 'mascara';
  if (product.family === 'gloss' || product.allowedRegions.some(region => region.endsWith('Lip'))) return 'lips';
  if (product.allowedRegions.every(region => region.endsWith('Eyelid'))) return 'eyes';
  return 'sculpt';
}
/** Produits de l'étude proposés à cette étape. */
export const stepProducts = (products: readonly CosmeticProduct[], id: WorkflowStepId) =>
  id === 'makeup' ? [...products] : paintsAt(id) ? products.filter(product => makeupStepOf(product) === id) : [];

const KEY = 'makeup-lab.step.v1';
/** `?step=` l'emporte (bancs de preuve), puis le dernier choix sur cet appareil, puis le début du parcours. */
export function initialWorkflowStep(search = globalThis.location?.search ?? ''): WorkflowStepId {
  const asked = new URLSearchParams(search).get('step');
  if (isWorkflowStep(asked)) return asked;
  const saved = readPreference(KEY);
  return isWorkflowStep(saved) && !workflowStep(saved).hidden ? saved : 'face';
}
export function rememberWorkflowStep(id: WorkflowStepId) {
  if (workflowStep(id).hidden) return;
  writePreference(KEY, id);
}
/** Étape voisine du parcours guidé ; null au bout. */
export function neighbourStep(id: WorkflowStepId, offset: -1 | 1): WorkflowStepId | null {
  const index = GUIDED_STEPS.findIndex(step => step.id === id);
  return index < 0 ? null : (GUIDED_STEPS[index + offset]?.id ?? null);
}
