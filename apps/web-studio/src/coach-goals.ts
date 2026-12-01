import { followsDepositEdge } from './coach-edge';
import type { FaceRegion, MakeupLook } from '../../../packages/domain/src';
import type { ViewAngle } from './shortcuts';
import { makeupStepOf, type WorkflowStepId } from './workflow-steps';

/**
 * Coaching guidé (`coach-goals-v1`) : un objectif de geste par étape de maquillage. Guide d'interface, hors look et
 * hors projet. Le coaching cadre la vue et montre les zones en pointillés ; il ne dépose jamais rien lui-même.
 * Un objectif est atteint quand un nouveau geste de l'étude, fait avec un produit de cette étape, tombe dans une de ses
 * régions. Conseils tirés de `knowledge/maquillage/` (teint, yeux, lèvres et sourcils).
 */
export interface CoachGoal {
  step: WorkflowStepId;
  title: string;
  instruction: string;
  tip: string;
  view: ViewAngle;
  regions: readonly FaceRegion[];
}
const CHEEKS: FaceRegion[] = ['leftCheek', 'rightCheek'];
export const COACH_GOALS: readonly CoachGoal[] = [
  {
    step: 'complexion',
    title: 'Unifier le teint',
    view: 'front',
    regions: ['faceSkin', ...CHEEKS],
    instruction: 'Choisissez un fond de teint, puis glissez du centre du visage (joue, nez) vers l’extérieur.',
    tip: 'Une couche fine suffit : le fond de teint couvre dès le premier passage.',
  },
  {
    step: 'sculpt',
    title: 'Poser le blush',
    view: 'right',
    regions: CHEEKS,
    instruction: 'Choisissez un blush et posez-le sur le haut de la pommette, en remontant vers la tempe.',
    tip: 'Estompez ensuite le bord avec le même produit : un dépôt s’arrête à la limite de sa zone.',
  },
  {
    step: 'brow-makeup',
    title: 'Dessiner le sourcil',
    view: 'eyes',
    regions: ['leftEyebrow', 'rightEyebrow'],
    instruction: 'Au crayon, tracez de petits traits dans le sens des poils, du milieu vers la queue.',
    tip: 'La queue finit au niveau du départ, ou plus haut : plus bas, elle fatigue le regard.',
  },
  {
    step: 'eyes',
    title: 'Fondre un fard sur la paupière',
    view: 'eyes',
    regions: ['leftEyelid', 'rightEyelid'],
    instruction: 'Posez le fard au ras des cils, puis remontez vers le creux par petits allers-retours.',
    tip: 'Gardez le coin interne clair, et estompez entre chaque couche.',
  },
  {
    step: 'mascara',
    title: 'Passer le mascara',
    view: 'eyes',
    regions: ['leftEyelashes', 'rightEyelashes'],
    instruction: 'Placez le goupillon à la racine des cils, puis tirez vers les pointes.',
    tip: 'Plusieurs couches fines valent mieux qu’une couche épaisse.',
  },
  {
    step: 'lips',
    title: 'Couvrir les lèvres',
    view: 'lips',
    regions: ['upperLip', 'lowerLip'],
    instruction: 'Suivez le contour de la lèvre, puis remplissez jusqu’aux commissures.',
    tip: 'Un rouge couvre toute la lèvre, sans peau nue ni débord ; le gloss reste au centre.',
  },
];
export const coachGoal = (step: WorkflowStepId) => COACH_GOALS.find(goal => goal.step === step) ?? null;

/**
 * `coach-goals-v2` : plusieurs objectifs ordonnés par étape (poser puis estomper, contour puis remplissage…), avec un
 * contrôle facultatif de la manière : mode du geste, sens (vers l'extérieur, vers le haut), zigzag latéral, ou
 * couverture de plusieurs régions par des gestes distincts. Les conseils viennent de `knowledge/maquillage/`.
 * Guide d'interface : ni look, ni projet, ni préférence. Le v1 reste exporté pour les bancs du lot 5.1.
 */
export type CoachMotion = 'outward' | 'upward' | 'zigzag';
export interface CoachObjective {
  title: string;
  instruction: string;
  regions: readonly FaceRegion[];
  mode?: 'deposit' | 'smudge';
  alongEdge?: boolean;
  motion?: CoachMotion;
  /** Chaque région doit recevoir au moins un geste depuis le début de l'objectif. */ everyRegion?: boolean;
}
export interface CoachPlan {
  step: WorkflowStepId;
  title: string;
  tip: string;
  view: ViewAngle;
  objectives: readonly CoachObjective[];
}
const LIDS: FaceRegion[] = ['leftEyelid', 'rightEyelid'],
  LASHES: FaceRegion[] = ['leftEyelashes', 'rightEyelashes'],
  LIPS: FaceRegion[] = ['upperLip', 'lowerLip'];
export const COACH_PLANS: readonly CoachPlan[] = [
  {
    step: 'complexion',
    title: 'Unifier le teint',
    view: 'front',
    tip: 'Une couche fine suffit : le fond de teint couvre dès le premier passage.',
    objectives: [
      {
        title: 'Du centre vers l’extérieur',
        regions: ['faceSkin', ...CHEEKS],
        mode: 'deposit',
        motion: 'outward',
        instruction: 'Posez le fond de teint près du nez, puis glissez vers la tempe ou la mâchoire.',
      },
      {
        title: 'Fondre les bords',
        alongEdge: true,
        regions: ['faceSkin', ...CHEEKS],
        mode: 'smudge',
        instruction: 'À l’estompeur, passez sur la limite du teint pour qu’aucune démarcation ne reste.',
      },
    ],
  },
  {
    step: 'sculpt',
    title: 'Poser le blush',
    view: 'right',
    tip: 'Un dépôt s’arrête à la limite de sa zone : estompez avec le même produit.',
    objectives: [
      {
        title: 'Remonter sur la pommette',
        regions: CHEEKS,
        mode: 'deposit',
        motion: 'upward',
        instruction: 'Posez le blush sur le haut de la pommette, en remontant vers la tempe.',
      },
      {
        title: 'Estomper le bord',
        alongEdge: true,
        regions: CHEEKS,
        mode: 'smudge',
        instruction: 'Estompez le contour du blush, sans repasser sur son cœur.',
      },
    ],
  },
  {
    step: 'brow-makeup',
    title: 'Dessiner le sourcil',
    view: 'eyes',
    tip: 'La queue finit au niveau du départ, ou plus haut.',
    objectives: [
      {
        title: 'Traits vers la queue',
        regions: ['leftEyebrow', 'rightEyebrow'],
        mode: 'deposit',
        motion: 'outward',
        instruction: 'Au crayon, tracez de petits traits dans le sens des poils, du milieu vers la queue.',
      },
      {
        title: 'Les deux sourcils',
        regions: ['leftEyebrow', 'rightEyebrow'],
        mode: 'deposit',
        everyRegion: true,
        instruction: 'Reprenez l’autre sourcil pour qu’ils restent symétriques.',
      },
    ],
  },
  {
    step: 'eyes',
    title: 'Fondre un fard sur la paupière',
    view: 'eyes',
    tip: 'Gardez le coin interne clair ; estompez entre chaque couche.',
    objectives: [
      {
        title: 'Au ras des cils',
        regions: LIDS,
        mode: 'deposit',
        instruction: 'Posez le fard au ras des cils, sur la paupière mobile.',
      },
      {
        title: 'Estomper vers le creux',
        regions: LIDS,
        mode: 'smudge',
        motion: 'upward',
        instruction: 'Estompez en remontant vers le creux, par petits allers-retours.',
      },
    ],
  },
  {
    step: 'mascara',
    title: 'Passer le mascara',
    view: 'eyes',
    tip: 'Plusieurs couches fines valent mieux qu’une couche épaisse.',
    objectives: [
      {
        title: 'Zigzag à la racine',
        regions: LASHES,
        mode: 'deposit',
        motion: 'zigzag',
        instruction:
          'Placez le goupillon à la racine et faites de petits allers-retours latéraux, puis tirez vers les pointes.',
      },
      {
        title: 'Les deux yeux',
        regions: LASHES,
        mode: 'deposit',
        everyRegion: true,
        instruction: 'Passez une couche fine sur les cils de chaque œil.',
      },
    ],
  },
  {
    step: 'lips',
    title: 'Couvrir les lèvres',
    view: 'lips',
    tip: 'Le gloss reste au centre ; un rouge couvre toute la lèvre.',
    objectives: [
      {
        title: 'Les deux lèvres',
        regions: LIPS,
        mode: 'deposit',
        everyRegion: true,
        instruction: 'Suivez le contour de chaque lèvre, puis remplissez jusqu’aux commissures.',
      },
    ],
  },
];
export const coachPlan = (step: WorkflowStepId) => COACH_PLANS.find(plan => plan.step === step) ?? null;

/** Manière du geste, d'après ses échantillons (UV canoniques, v vers le haut ; UV des cils pour le mascara). */
export function strokeMotion(look: MakeupLook, index: number, motion: CoachMotion) {
  const samples = look.strokes[index]?.samples ?? [];
  if (samples.length < 2) return false;
  const first = samples[0]!.uv,
    last = samples.at(-1)!.uv;
  if (motion === 'outward') return Math.abs(last.u - 0.5) - Math.abs(first.u - 0.5) > 0.004;
  if (motion === 'upward') return last.v - first.v > 0.004;
  // Zigzag : au moins trois changements de sens latéral, perpendiculairement à l'axe du geste.
  const axis = { u: last.u - first.u, v: last.v - first.v },
    side = (p: { u: number; v: number }) => (p.v - first.v) * axis.u - (p.u - first.u) * axis.v;
  let turns = 0,
    previous = 0;
  for (let i = 1; i < samples.length; i++) {
    const step = side(samples[i]!.uv) - side(samples[i - 1]!.uv),
      sign = Math.abs(step) < 1e-7 ? 0 : Math.sign(step);
    if (sign && previous && sign !== previous) turns++;
    if (sign) previous = sign;
  }
  return turns >= 3;
}

function matchingRegion(
  look: MakeupLook,
  index: number,
  objective: CoachObjective,
  step: WorkflowStepId,
  existing?: ReadonlySet<string>,
) {
  const stroke = look.strokes[index]!;
  if (stroke.mode === 'erase' || (objective.mode && stroke.mode !== objective.mode)) return null;
  const layer = look.layers.find(entry => entry.id === stroke.layerId);
  if (!layer || !objective.regions.includes(layer.region)) return null;
  const product = look.products.find(entry => entry.id === layer.productId);
  if (!product || makeupStepOf(product) !== step || (objective.motion && !strokeMotion(look, index, objective.motion)))
    return null;
  if (objective.alongEdge && !followsDepositEdge(look, index, existing)) return null;
  return layer.region;
}

/** Gestes [from, to[ : l'objectif est-il atteint ? */
export function objectiveMet(
  look: MakeupLook,
  from: number,
  to: number,
  objective: CoachObjective,
  step: WorkflowStepId,
) {
  const reached = new Set<FaceRegion>();
  for (let index = from; index < Math.min(to, look.strokes.length); index++) {
    const region = matchingRegion(look, index, objective, step);
    if (!region) continue;
    if (!objective.everyRegion) return true;
    reached.add(region);
  }
  return !!objective.everyRegion && objective.regions.every(region => reached.has(region));
}

/** Recalcule le parcours sur les gestes encore présents depuis l'ouverture de l'exercice. */
export function coachProgress(
  look: MakeupLook,
  plan: CoachPlan,
  existing: ReadonlySet<string>,
  end = look.strokes.length,
) {
  let completed = 0;
  const sides = new Set<FaceRegion>();
  for (let index = 0; index < end; index++) {
    const stroke = look.strokes[index]!;
    if (existing.has(stroke.id)) continue;
    const objective = plan.objectives[completed];
    if (!objective) break;
    const region = matchingRegion(look, index, objective, plan.step, existing);
    if (!region) continue;
    sides.add(region);
    if (objective.everyRegion && !objective.regions.every(side => sides.has(side))) continue;
    completed++;
    sides.clear();
    // Le trait qui valide la technique compte aussi comme premier côté de la paire suivante.
    const next = plan.objectives[completed];
    if (next?.everyRegion && matchingRegion(look, index, next, plan.step)) sides.add(region);
  }
  return completed;
}

/** Le geste `index` de l'étude remplit-il l'objectif ? */
export function strokeMeetsGoal(look: MakeupLook, index: number, goal: CoachGoal) {
  const stroke = look.strokes[index];
  if (!stroke || stroke.mode === 'erase') return false;
  const layer = look.layers.find(entry => entry.id === stroke.layerId);
  const product = look.products.find(entry => entry.id === layer?.productId);
  return !!layer && !!product && goal.regions.includes(layer.region) && makeupStepOf(product) === goal.step;
}
