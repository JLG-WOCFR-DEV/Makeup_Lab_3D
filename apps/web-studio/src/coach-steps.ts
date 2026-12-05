import type { WorkflowStepId } from './workflow-steps';

/**
 * Étapes qui ont un coach (`coach-goals-v1`/`v2`). Copie légère pour le démarrage : les objectifs et leurs textes restent
 * dans `coach-goals.ts`, chargé avec `CoachCard`. `tests/coach-steps.test.ts` exige l'égalité avec `COACH_GOALS`.
 */
export const COACH_STEPS: ReadonlySet<WorkflowStepId> = new Set<WorkflowStepId>([
  'complexion',
  'sculpt',
  'brow-makeup',
  'eyes',
  'mascara',
  'lips',
]);
export const hasCoach = (step: WorkflowStepId) => COACH_STEPS.has(step);
