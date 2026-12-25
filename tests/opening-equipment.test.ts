import { afterEach, expect, it, vi } from 'vitest';
import { createStudyLook, sourceProductId } from '../packages/domain/src';
import { openingEquipment } from '../apps/web-studio/src/opening-equipment';
import { makeupStepOf, paintsAt, stepProducts, WORKFLOW_STEPS } from '../apps/web-studio/src/workflow-steps';

afterEach(() => vi.unstubAllGlobals());

it('équipe chaque étape de maquillage avant le chargement, avec un outil de peinture', () => {
  for (const { id } of WORKFLOW_STEPS)
    for (const carnation of ['claire', 'tres-foncee'] as const) {
      const { kit, options, added } = openingEquipment(id, carnation, {});
      const product = kit.find(item => item.id === options.productId)!;
      expect(product, id).toBeDefined();
      // La trousse, produit d'étape compris, ouvre une étude valide.
      expect(() => createStudyLook(kit)).not.toThrow();
      if (paintsAt(id)) {
        expect(options.tool, id).toBe('deposit');
        expect(stepProducts(kit, id), id).toContain(product);
      } else {
        expect(options.tool, id).toBe('orbit');
        expect(added, id).toBeNull();
      }
    }
});

it('reprend le produit et l’outil mémorisés de l’étape, même absents de la trousse', () => {
  const { kit, options, added } = openingEquipment('eyes', 'moyenne', {
    eyes: { tool: 'smudge', product: 'fard-noir' },
  });
  const product = kit.find(item => item.id === options.productId)!;
  expect(sourceProductId(product)).toBe('fard-noir');
  expect(makeupStepOf(product)).toBe('eyes');
  expect(options.tool).toBe('smudge');
  expect(added).toBe(product.id);
});
