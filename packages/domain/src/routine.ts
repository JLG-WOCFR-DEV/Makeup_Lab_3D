import Ajv2020 from 'ajv/dist/2020.js';
import routineSchema from '../schemas/makeup-routine.v1.schema.json';
import routineData from '../catalog/makeup-routine.v1.json';
import { CATALOG, type ProductCatalog } from './catalog';

/**
 * makeup-routine-v1 : application order of a full makeup, each step with its options. Descriptive only:
 * it orders the catalog for composing a kit and never enters a look or a project. A step without a
 * product (`pending`) names what is missing — a region, or a versioned model for brows, lashes or setting spray.
 */
export interface RoutineOption {
  label: string;
  productId?: string;
}
export interface RoutineStep {
  id: string;
  phase: string;
  label: string;
  hint: string;
  options: RoutineOption[];
  /** Starting brush radius in UV units for this step's products. */
  radiusUV?: number;
  /** "Or" step: replaces the named step rather than following it. */
  alternativeTo?: string;
  /** Why this step cannot be painted yet; its options then carry no product. */
  pending?: string;
}
export interface MakeupRoutine {
  routineVersion: 'makeup-routine-v1';
  phases: { id: string; label: string }[];
  steps: RoutineStep[];
}

const validateRoutineSchema = new Ajv2020({ allErrors: true }).compile<MakeupRoutine>(routineSchema);

export function parseRoutine(value: unknown, catalog: ProductCatalog = CATALOG): MakeupRoutine {
  if (!validateRoutineSchema(value))
    throw new Error(
      `Étapes invalides : ${validateRoutineSchema.errors?.map(error => `${error.instancePath} ${error.message}`).join(' ; ')}`,
    );
  const routine = value as MakeupRoutine,
    phases = routine.phases.map(phase => phase.id),
    steps = routine.steps.map(step => step.id);
  if (new Set(phases).size !== phases.length || new Set(steps).size !== steps.length)
    throw new Error('Étapes invalides : identifiants dupliqués.');
  const products = new Set(catalog.entries.map(entry => entry.product.id)),
    used = new Set<string>();
  let phase = 0;
  for (const step of routine.steps) {
    // Phases stay contiguous and in their declared order, so the list reads as one sequence.
    const index = phases.indexOf(step.phase);
    if (index < phase) throw new Error(`Étapes invalides : ${step.id} sort de l’ordre des phases.`);
    phase = index;
    if (step.alternativeTo && !steps.slice(0, steps.indexOf(step.id)).includes(step.alternativeTo))
      throw new Error(`Étapes invalides : ${step.id} remplace une étape absente ou postérieure.`);
    for (const option of step.options) {
      if (step.pending ? option.productId !== undefined : option.productId === undefined)
        throw new Error(`Étapes invalides : ${step.id} mélange options peignables et à venir.`);
      if (option.productId === undefined) continue;
      if (!products.has(option.productId))
        throw new Error(`Étapes invalides : produit absent du catalogue : ${option.productId}.`);
      used.add(option.productId);
    }
    if (!step.pending && step.radiusUV === undefined)
      throw new Error(`Étapes invalides : ${step.id} n’a pas de diamètre de départ.`);
  }
  const orphan = [...products].find(id => !used.has(id));
  if (orphan) throw new Error(`Étapes invalides : ${orphan} n’appartient à aucune étape.`);
  return routine;
}

export const ROUTINE: MakeupRoutine = parseRoutine(routineData);
/** First step offering this product, if any. */
export const routineStepOf = (productId: string) =>
  ROUTINE.steps.find(step => step.options.some(option => option.productId === productId));
