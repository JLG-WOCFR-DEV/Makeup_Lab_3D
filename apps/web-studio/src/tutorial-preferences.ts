import { WORKFLOW_STEPS, type WorkflowStepId } from './workflow-steps';

const KEY = 'makeup-lab.tutorials.v1';
const VALID_STEPS = new Set<string>(WORKFLOW_STEPS.map(step => step.id));

/** Étapes dont le tutoriel a déjà été ouvert sur cet appareil. Préférence d'interface, hors look et projet. */
export function seenTutorials(): Set<WorkflowStepId> {
  try {
    const value: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((v): v is WorkflowStepId => typeof v === 'string' && VALID_STEPS.has(v)) : []);
  } catch { return new Set(); }
}

export function rememberTutorial(id: WorkflowStepId) {
  const seen = seenTutorials(); if (seen.has(id)) return; seen.add(id);
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify([...seen])); } catch { /* préférence indisponible */ }
}
