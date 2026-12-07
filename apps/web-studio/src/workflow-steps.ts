import { readPreference, writePreference } from './preference-store';
import type { CosmeticProduct, FaceRegion } from '../../../packages/domain/src';
import { shelfCellOf } from './shelf-categories';

/** Parcours du studio : d'abord le personnage, puis le maquillage, puis l'ambiance et le rendu. Préférence d'interface, hors look et hors projet. */
export type WorkflowStepGroup = 'avatar' | 'makeup' | 'studio';
export const WORKFLOW_STEP_GROUPS: Readonly<
  Record<WorkflowStepGroup, { id: WorkflowStepGroup; label: string; shortLabel: string }>
> = {
  avatar: { id: 'avatar', label: 'Personnage', shortLabel: 'Visage' },
  makeup: { id: 'makeup', label: 'Maquillage', shortLabel: 'Maquillage' },
  studio: { id: 'studio', label: 'Ambiance & Rendu', shortLabel: 'Studio' },
};

interface WorkflowStep {
  id: string;
  label: string;
  title: string;
  hint: string;
  /** Famille visuelle dans le rail et le sélecteur d'étapes. */
  group: WorkflowStepGroup;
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
    group: 'avatar',
    dials: ['Yeux', 'Peau', 'Taches de rousseur', 'Vitiligo', 'Visage vivant'],
  },
  {
    id: 'hair',
    label: 'Cheveux',
    title: 'Les cheveux',
    hint: 'Choisissez une coupe, puis sa couleur.',
    group: 'avatar',
    dials: ['Cheveux'],
  },
  {
    id: 'lashes',
    label: 'Cils',
    title: 'Les cils',
    hint: 'Style, proportions et couleur, en haut et en bas.',
    group: 'avatar',
    dials: ['Cils'],
  },
  {
    id: 'brows',
    label: 'Sourcils',
    title: 'Les sourcils',
    hint: 'Forme et teinte des sourcils.',
    group: 'avatar',
    dials: ['Sourcils'],
  },
  {
    id: 'jewelry',
    label: 'Bijoux',
    title: 'Bijoux et piercings',
    hint: 'Oreilles, nez, arcades et lèvres : ouvrez un emplacement, puis choisissez un modèle.',
    group: 'avatar',
    dials: ['Bijoux'],
  },
  {
    id: 'complexion',
    label: 'Teint',
    title: 'Le teint',
    hint: 'Base, correction, fond de teint et anticernes.',
    group: 'makeup',
    dials: ['Zones'],
    collections: ['complexion'],
  },
  {
    id: 'sculpt',
    label: 'Sculpter',
    title: 'Sculpter et colorer',
    hint: 'Bronzer, contouring, blush, poudres et highlighter.',
    group: 'makeup',
    dials: ['Zones'],
    collections: ['powders', 'blush'],
  },
  {
    id: 'brow-makeup',
    label: 'Crayon & gel',
    title: 'Les sourcils maquillés',
    hint: 'Crayon pour dessiner, gel au goupillon pour coiffer.',
    group: 'makeup',
    dials: ['Zones'],
    collections: ['brows'],
  },
  {
    id: 'eyes',
    label: 'Yeux',
    title: 'Les yeux',
    hint: 'Base, fards, eyeliner et khôl.',
    group: 'makeup',
    dials: ['Zones'],
    collections: ['eyes'],
  },
  {
    id: 'mascara',
    label: 'Mascara',
    title: 'Mascara et faux cils',
    hint: 'Mascara au goupillon, ou faux cils.',
    group: 'makeup',
    dials: ['Zones'],
    collections: ['mascara', 'lashes'],
  },
  {
    id: 'lips',
    label: 'Lèvres',
    title: 'Les lèvres',
    hint: 'Contour, rouge, encre, baume et gloss.',
    group: 'makeup',
    dials: ['Zones'],
    collections: ['lipstick', 'gloss'],
  },
  // Tout le maquillage sur un seul écran, comme avant le parcours : réservé aux bancs de preuve (`?step=makeup`).
  {
    id: 'makeup',
    label: 'Maquillage',
    title: 'Le maquillage',
    hint: 'Tous les produits de l’étude.',
    group: 'makeup',
    dials: ['Zones'],
    collections: null,
    hidden: true,
  },
  {
    id: 'styles',
    label: 'Styles',
    title: 'Les styles',
    hint: 'Essayez un visage déjà maquillé ou composez votre trousse.',
    group: 'studio',
    dials: [],
  },
  {
    id: 'lighting',
    label: 'Éclairage',
    title: 'L’éclairage',
    hint: 'Ambiance, direction de la lumière, température et exposition.',
    group: 'studio',
    dials: ['Éclairage'],
  },
  {
    id: 'render',
    label: 'Rendu',
    title: 'Le rendu',
    hint: 'Niveau graphique, zones, pigments et vues techniques.',
    group: 'studio',
    dials: ['Graphismes', 'Zones', 'Pigments'],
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
/** Étapes suggérées au tap sur une région du visage en mode Rotation (sans ambiguïté forcée). */
export function suggestedStepsForRegion(region: FaceRegion): readonly WorkflowStepId[] {
  if (region === 'upperLip' || region === 'lowerLip') return ['lips'];
  if (region === 'leftEyelid' || region === 'rightEyelid') return ['eyes', 'mascara'];
  if (region === 'leftEyelashes' || region === 'rightEyelashes') return ['mascara', 'lashes'];
  if (region === 'leftEyebrow' || region === 'rightEyebrow') return ['brow-makeup', 'brows'];
  if (region === 'leftCheek' || region === 'rightCheek') return ['sculpt', 'complexion'];
  return ['complexion', 'sculpt'];
}
