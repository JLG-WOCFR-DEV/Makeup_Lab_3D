import { PRODUCTS, skinApplicationProduct, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { productBrushOptions } from './brush-presets';
import type { Carnation } from './carnation-advice';
import { applicationKit, defaultRadius, preferredKit } from './kit';
import { defaultProductForStep, defaultToolForStep } from './step-defaults';
import type { StepMemory } from './immersive-layout';
import type { StudioOptions } from './studio-types';
import { paintsAt, stepProducts, type WorkflowStepId } from './workflow-steps';

export interface OpeningEquipment {
  kit: CosmeticProduct[];
  /** Teinte ajoutée à la trousse pour l'étape ouverte, quand la trousse n'en contient aucune. */
  added: string | null;
  options: Pick<StudioOptions, 'productId' | 'tool'> & Partial<StudioOptions>;
}

function startupKit() {
  try {
    return applicationKit(preferredKit());
  } catch {
    return applicationKit(PRODUCTS.map(product => product.id));
  }
}

/**
 * Trousse, produit et outil de l'étape mémorisée, connus avant le chargement. Choisis après, ils laissaient le studio en
 * Rotation pendant tout le chargement : un trait déjà tracé tournait le visage, ou partait avec un autre produit.
 */
export function openingEquipment(step: WorkflowStepId, carnation: Carnation, memory: StepMemory): OpeningEquipment {
  const kit = startupKit(),
    remembered = memory[step],
    candidates = stepProducts(kit, step),
    ready = candidates.find(item => sourceProductId(item) === remembered?.product) ?? candidates[0];
  if (ready)
    return {
      kit,
      added: null,
      options: {
        ...productBrushOptions(ready),
        productId: ready.id,
        tool: step === 'makeup' ? 'deposit' : defaultToolForStep(step, remembered?.tool),
      },
    };
  const wanted = paintsAt(step) ? defaultProductForStep(step, carnation, remembered?.product) : null;
  if (!wanted)
    return { kit, added: null, options: { ...productBrushOptions(kit[0]!), productId: kit[0]!.id, tool: 'orbit' } };
  const added = skinApplicationProduct(wanted);
  return {
    kit: [...kit, added],
    added: added.id,
    options: {
      ...productBrushOptions(added),
      productId: added.id,
      radius: defaultRadius(added),
      tool: defaultToolForStep(step, remembered?.tool),
    },
  };
}
