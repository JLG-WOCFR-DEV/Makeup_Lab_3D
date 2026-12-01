import { readJSONPreference, writeJSONPreference } from './preference-store';
import { WORKFLOW_STEPS, type WorkflowStepId } from './workflow-steps';

const KEY = 'makeup-lab.tutorials.v1';
const VALID_STEPS = new Set<string>(WORKFLOW_STEPS.map(step => step.id));

/** Étapes dont le tutoriel a déjà été ouvert sur cet appareil. Préférence d'interface, hors look et projet. */
export function seenTutorials(): Set<WorkflowStepId> {
  return readJSONPreference(
    KEY,
    value => {
      return new Set(
        Array.isArray(value)
          ? value.filter((v): v is WorkflowStepId => typeof v === 'string' && VALID_STEPS.has(v))
          : [],
      );
    },
    () => new Set<WorkflowStepId>(),
  );
}

export function rememberTutorial(id: WorkflowStepId) {
  const seen = seenTutorials();
  if (seen.has(id)) return;
  seen.add(id);
  writeJSONPreference(KEY, [...seen]);
}
