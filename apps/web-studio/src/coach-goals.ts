import type { FaceRegion, MakeupLook } from '../../../packages/domain/src';
import type { ViewAngle } from './shortcuts';
import { makeupStepOf, type WorkflowStepId } from './workflow-steps';

/**
 * Coaching guidé (`coach-goals-v1`) : un objectif de geste par étape de maquillage. Guide d'interface, hors look et
 * hors projet. Le coaching cadre la vue et montre les zones en pointillés ; il ne dépose jamais rien lui-même.
 * Un objectif est atteint quand un nouveau geste de l'étude, fait avec un produit de cette étape, tombe dans une de ses
 * régions. Conseils tirés de `knowledge/maquillage/` (teint, yeux, lèvres et sourcils).
 */
export interface CoachGoal { step: WorkflowStepId; title: string; instruction: string; tip: string; view: ViewAngle; regions: readonly FaceRegion[] }
const CHEEKS: FaceRegion[] = ['leftCheek', 'rightCheek'];
export const COACH_GOALS: readonly CoachGoal[] = [
  { step: 'complexion', title: 'Unifier le teint', view: 'front', regions: ['faceSkin', ...CHEEKS],
    instruction: 'Choisissez un fond de teint, puis glissez du centre du visage (joue, nez) vers l’extérieur.',
    tip: 'Une couche fine suffit : le fond de teint couvre dès le premier passage.' },
  { step: 'sculpt', title: 'Poser le blush', view: 'right', regions: CHEEKS,
    instruction: 'Choisissez un blush et posez-le sur le haut de la pommette, en remontant vers la tempe.',
    tip: 'Estompez ensuite le bord avec le même produit : un dépôt s’arrête à la limite de sa zone.' },
  { step: 'brow-makeup', title: 'Dessiner le sourcil', view: 'eyes', regions: ['leftEyebrow', 'rightEyebrow'],
    instruction: 'Au crayon, tracez de petits traits dans le sens des poils, du milieu vers la queue.',
    tip: 'La queue finit au niveau du départ, ou plus haut : plus bas, elle fatigue le regard.' },
  { step: 'eyes', title: 'Fondre un fard sur la paupière', view: 'eyes', regions: ['leftEyelid', 'rightEyelid'],
    instruction: 'Posez le fard au ras des cils, puis remontez vers le creux par petits allers-retours.',
    tip: 'Gardez le coin interne clair, et estompez entre chaque couche.' },
  { step: 'mascara', title: 'Passer le mascara', view: 'eyes', regions: ['leftEyelashes', 'rightEyelashes'],
    instruction: 'Placez le goupillon à la racine des cils, puis tirez vers les pointes.',
    tip: 'Plusieurs couches fines valent mieux qu’une couche épaisse.' },
  { step: 'lips', title: 'Couvrir les lèvres', view: 'lips', regions: ['upperLip', 'lowerLip'],
    instruction: 'Suivez le contour de la lèvre, puis remplissez jusqu’aux commissures.',
    tip: 'Un rouge couvre toute la lèvre, sans peau nue ni débord ; le gloss reste au centre.' },
];
export const coachGoal = (step: WorkflowStepId) => COACH_GOALS.find(goal => goal.step === step) ?? null;

/** Le geste `index` de l'étude remplit-il l'objectif ? */
export function strokeMeetsGoal(look: MakeupLook, index: number, goal: CoachGoal) {
  const stroke = look.strokes[index]; if (!stroke || stroke.mode === 'erase') return false;
  const layer = look.layers.find(entry => entry.id === stroke.layerId);
  const product = look.products.find(entry => entry.id === layer?.productId);
  return !!layer && !!product && goal.regions.includes(layer.region) && makeupStepOf(product) === goal.step;
}
