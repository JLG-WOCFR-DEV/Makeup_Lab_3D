import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, ROUTINE, kitFrom, parseRoutine, routineStepOf } from '../packages/domain/src';
import { defaultRadius } from '../apps/web-studio/src/kit';

const raw = () => JSON.parse(readFileSync('packages/domain/catalog/makeup-routine.v1.json', 'utf8'));

describe('makeup-routine-v1 : étapes et options', () => {
  it('suit l’ordre d’application d’un maquillage complet', () => {
    expect(ROUTINE.steps.map(step => step.id)).toEqual([
      'base-teint',
      'correction-couleur',
      'fond-teint',
      'base-paupieres',
      'bronzer-contour-creme',
      'blush-creme',
      'anticernes',
      'crayon-sourcils',
      'gel-sourcils',
      'poudre-libre',
      'poudre-compacte',
      'bronzer-poudre',
      'contour-poudre',
      'blush-poudre',
      'highlighter',
      'fard-coin-externe',
      'fard-paupiere-mobile',
      'fard-coin-interne',
      'fard-transition',
      'eyeliner',
      'khol-noir',
      'khol-beige',
      'mascara',
      'faux-cils',
      'contour-levres',
      'rouge-levres',
      'encre-levres',
      'baume-levres',
      'spray-fixateur',
    ]);
    expect(ROUTINE.steps.filter(step => step.pending).map(step => step.id)).toEqual(['faux-cils', 'spray-fixateur']);
    expect(ROUTINE.steps.filter(step => step.alternativeTo).map(step => step.alternativeTo)).toEqual([
      'poudre-libre',
      'rouge-levres',
      'rouge-levres',
    ]);
    for (const step of ROUTINE.steps) expect(step.options.length, step.id).toBeGreaterThan(0);
  });

  it('propose chaque produit du catalogue, avec les zones de son étape', () => {
    const offered = new Set(ROUTINE.steps.flatMap(step => step.options.map(option => option.productId)));
    for (const { product } of CATALOG.entries) expect(offered.has(product.id), product.id).toBe(true);
    const regions = (id: string) => CATALOG.entries.find(entry => entry.product.id === id)!.product.allowedRegions;
    for (const step of ROUTINE.steps.filter(step => step.phase === 'yeux' && step.id.startsWith('fard')))
      for (const option of step.options)
        expect(regions(option.productId!), option.productId).toEqual(
          expect.arrayContaining(['rightEyelid', 'leftEyelid']),
        );
    for (const step of ROUTINE.steps.filter(step => step.phase === 'levres'))
      for (const option of step.options)
        expect(regions(option.productId!), option.productId).toEqual(['upperLip', 'lowerLip']);
    // The lower lash line lies in the face-skin region, below the eye opening.
    expect(regions('khol-noir')).toEqual(['rightEyelid', 'leftEyelid', 'faceSkin']);
    // A kit following the routine, step by step, within the limits.
    expect(
      kitFrom(CATALOG, [
        'fond-teint-dore',
        'anticernes-clair',
        'poudre-libre-transparente',
        'fard-caramel',
        'fard-chocolat',
        'rouge-cerise-brillant',
      ]),
    ).toHaveLength(6);
  });

  it('donne le diamètre de départ de l’étape, sans changer celui des produits historiques', () => {
    const product = (id: string) => CATALOG.entries.find(entry => entry.product.id === id)!.product;
    expect(
      ['blush-rose', 'lipstick-carmin', 'gloss-clear', 'fond-teint-clair'].map(id => defaultRadius(product(id))),
    ).toEqual([0.045, 0.018, 0.018, 0.07]);
    expect(defaultRadius(product('khol-noir'))).toBe(0.006);
    expect(routineStepOf('highlighter-champagne')?.id).toBe('highlighter');
  });

  it('charge les étapes enrichies au-delà de huit options et garde une borne de seize', () => {
    // Les douze fonds de teint empêchaient l’initialisation de ROUTINE avec la borne historique de huit.
    const enriched = raw();
    const foundations = enriched.steps.find((step: { id: string }) => step.id === 'fond-teint');
    expect(foundations.options.length).toBeGreaterThan(8);
    expect(() => parseRoutine(enriched)).not.toThrow();

    const pending = enriched.steps.find((step: { id: string }) => step.id === 'faux-cils');
    pending.options = Array.from({ length: 16 }, (_, index) => ({ label: `Option ${index + 1}` }));
    expect(() => parseRoutine(enriched)).not.toThrow();
    pending.options.push({ label: 'Option 17' });
    expect(() => parseRoutine(enriched)).toThrow(/options must NOT have more than 16 items/);
  });

  it('refuse des étapes incohérentes avec le catalogue', () => {
    expect(() => parseRoutine(raw())).not.toThrow();
    const unknown = raw();
    unknown.steps[0].options[0].productId = 'base-inconnue';
    expect(() => parseRoutine(unknown)).toThrow('absent du catalogue');
    const orphan = raw();
    orphan.steps.find((step: { id: string }) => step.id === 'fond-teint').options = orphan.steps
      .find((step: { id: string }) => step.id === 'fond-teint')
      .options.filter((option: { productId: string }) => option.productId !== 'fond-teint-caramel');
    expect(() => parseRoutine(orphan)).toThrow('fond-teint-caramel n’appartient');
    const mixed = raw();
    mixed.steps.find((step: { id: string }) => step.id === 'faux-cils').options[0].productId = 'fard-taupe';
    expect(() => parseRoutine(mixed)).toThrow('mélange');
    const before = raw();
    before.steps.find((step: { id: string }) => step.id === 'rouge-levres').alternativeTo = 'encre-levres';
    expect(() => parseRoutine(before)).toThrow('remplace');
    const order = raw();
    order.steps[0].phase = 'finir';
    expect(() => parseRoutine(order)).toThrow('ordre des phases');
    const twice = raw();
    twice.steps[1].id = twice.steps[0].id;
    expect(() => parseRoutine(twice)).toThrow('dupliqués');
    const extra = raw();
    extra.steps[0].brand = 'X';
    expect(() => parseRoutine(extra)).toThrow('Étapes invalides');
  });
});
