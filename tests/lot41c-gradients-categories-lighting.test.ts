import { describe, expect, it } from 'vitest';
import {
  catalogEntry,
  createStudyLook,
  shadeSwapRefusal,
  skinApplicationProduct,
  withProductLayers,
} from '../packages/domain/src';
import { checkCatalogProduct } from '../packages/domain/src/catalog';
import { parseLook } from '../packages/domain/src/parse-look';
import { validateSkinApplication } from '../packages/domain/src/skin-application';
import { kmCoefficients } from '../packages/paint-engine/src/optics';
import { CARNATIONS } from '../apps/web-studio/src/carnation-advice';
import { defaultRadius, productGroup } from '../apps/web-studio/src/kit';
import { mobileTabFor } from '../apps/web-studio/src/mobile-layout';
import { STEP_HELP } from '../apps/web-studio/src/novice-help';
import {
  GRADIENT_COLLECTION_IDS,
  SHADE_GRADIENTS,
  buildCustomShadeProduct,
  isCustomShadeOf,
  isGradientCollection,
  primaryTrackGradient,
  sampleShadeGradient,
  secondaryTrackGradient,
} from '../apps/web-studio/src/shade-gradient';
import { shelfCellOf } from '../apps/web-studio/src/shelf-categories';
import {
  STEP_DEFAULTS,
  defaultProductForStep,
  defaultProductIdForStep,
  defaultToolForStep,
} from '../apps/web-studio/src/step-defaults';
import { STEP_ICONS } from '../apps/web-studio/src/StepRail';
import { stepTutorial } from '../apps/web-studio/src/step-tutorials';
import {
  GUIDED_STEPS,
  WORKFLOW_STEPS,
  WORKFLOW_STEP_GROUPS,
  makeupStepOf,
  paintsAt,
  workflowStep,
} from '../apps/web-studio/src/workflow-steps';

describe('Lot 41c — Menu dédié Éclairage & séparation des catégories', () => {
  it('définit l’étape dédiée lighting et retire Éclairage de render', () => {
    const lighting = workflowStep('lighting');
    const render = workflowStep('render');

    expect(lighting.label).toBe('Éclairage');
    expect(lighting.title).toBe('L’éclairage');
    expect(lighting.dials).toEqual(['Éclairage']);
    expect(lighting.group).toBe('studio');
    expect(paintsAt('lighting')).toBe(false);

    expect(render.dials).toEqual(['Graphismes', 'Zones', 'Pigments']);
    expect(render.dials).not.toContain('Éclairage');
    expect(render.group).toBe('studio');

    expect(STEP_ICONS.lighting).toBeDefined();
    expect(STEP_HELP.lighting.length).toBeGreaterThan(20);
    expect(stepTutorial('lighting').pages.length).toBeGreaterThanOrEqual(3);
    expect(mobileTabFor('lighting')).toBe('render');
  });

  it('classe chaque étape dans les 3 familles contiguës avatar, makeup, studio', () => {
    expect(Object.keys(WORKFLOW_STEP_GROUPS)).toEqual(['avatar', 'makeup', 'studio']);

    const byGroup = (group: 'avatar' | 'makeup' | 'studio') =>
      WORKFLOW_STEPS.filter(step => !('hidden' in step) && step.group === group).map(step => step.id);

    expect(byGroup('avatar')).toEqual(['face', 'hair', 'lashes', 'brows', 'jewelry']);
    expect(byGroup('makeup')).toEqual(['complexion', 'sculpt', 'brow-makeup', 'eyes', 'mascara', 'lips']);
    expect(byGroup('studio')).toEqual(['styles', 'lighting', 'render']);

    // Dans GUIDED_STEPS, les groupes restent strictement contigus (aucune famille fragmentée).
    const transitions = GUIDED_STEPS.reduce((count, entry, i) => {
      if (i > 0 && GUIDED_STEPS[i - 1]!.group !== entry.group) return count + 1;
      return count;
    }, 0);
    expect(transitions).toBe(2);
  });
});

describe('Lot 41c — Outil et produit par défaut automatique par catégorie', () => {
  it('passe en orbit hors maquillage et garantit un outil de peinture actif en maquillage', () => {
    for (const step of ['face', 'hair', 'lashes', 'brows', 'jewelry', 'styles', 'lighting', 'render'] as const) {
      expect(defaultToolForStep(step, 'deposit', 'smudge')).toBe('orbit');
    }

    for (const step of ['complexion', 'sculpt', 'brow-makeup', 'eyes', 'mascara', 'lips'] as const) {
      expect(defaultToolForStep(step)).toBe('deposit');
      expect(defaultToolForStep(step, 'orbit', 'orbit')).toBe('deposit');
      expect(defaultToolForStep(step, 'smudge', 'deposit')).toBe('smudge');
      expect(defaultToolForStep(step, null, 'erase')).toBe('erase');
      expect(defaultToolForStep(step, undefined, undefined)).not.toBe('orbit');
    }
  });

  it('fournit un produit catalogue valide pour chaque catégorie de maquillage et chaque carnation', () => {
    const makeupSteps = ['complexion', 'sculpt', 'brow-makeup', 'eyes', 'mascara', 'lips'] as const;
    for (const step of makeupSteps) {
      expect(STEP_DEFAULTS[step]).toBeDefined();
      for (const carnation of CARNATIONS) {
        const id = defaultProductIdForStep(step, carnation);
        expect(id, `${step}/${carnation}`).toBeTruthy();
        const entry = catalogEntry(id!);
        expect(entry, `catalogue ${id}`).toBeDefined();
        expect(makeupStepOf(entry!.product), `${step}/${carnation}`).toBe(step);
        const product = defaultProductForStep(step, carnation);
        expect(product?.id).toBe(id);
      }
    }

    // Adaptation carnation explicite sur le teint et la sculpture.
    expect(defaultProductIdForStep('complexion', 'claire')).toBe('fond-teint-clair');
    expect(defaultProductIdForStep('complexion', 'moyenne')).toBe('fond-teint-dore');
    expect(defaultProductIdForStep('complexion', 'foncee')).toBe('fond-teint-cacao');
    expect(defaultProductIdForStep('complexion', 'tres-foncee')).toBe('fond-teint-espresso');
    expect(defaultProductIdForStep('sculpt', 'claire')).toBe('blush-rose');
    expect(defaultProductIdForStep('sculpt', 'foncee')).toBe('blush-prune');

    // Produit mémorisé prioritaire s'il appartient à l'étape, sinon ignoré.
    expect(defaultProductIdForStep('eyes', 'moyenne', 'fard-cuivre')).toBe('fard-cuivre');
    expect(defaultProductIdForStep('eyes', 'moyenne', 'lipstick-carmin')).toBe('fard-chocolat');
    expect(defaultProductIdForStep('eyes', 'foncee')).toBe('fard-chocolat');
    expect(defaultProductIdForStep('eyes', 'tres-foncee')).toBe('fard-espresso');
    expect(defaultProductIdForStep('lighting', 'moyenne')).toBeNull();
  });
});

describe('Lot 41c — Dégradés continus de teintes & physique Kubelka-Munk', () => {
  it('couvre toutes les collections à teintes avec des dégradés continus et pistes CSS valides', () => {
    expect(GRADIENT_COLLECTION_IDS).toEqual(['complexion', 'blush', 'powders', 'eyes', 'lipstick', 'gloss', 'brows']);
    expect(isGradientCollection('complexion')).toBe(true);
    expect(isGradientCollection('mascara')).toBe(false);
    expect(isGradientCollection('lashes')).toBe(false);

    for (const id of GRADIENT_COLLECTION_IDS) {
      const spec = SHADE_GRADIENTS[id];
      expect(spec.stops.length).toBeGreaterThanOrEqual(6);
      const start = sampleShadeGradient(id, 0, 0);
      const mid = sampleShadeGradient(id, 0.5, 0);
      const end = sampleShadeGradient(id, 1, 0);
      expect(start.hex).toBe(spec.stops[0]!.hex);
      expect(end.hex).toBe(spec.stops.at(-1)!.hex);
      expect(mid.hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(primaryTrackGradient(id, 0)).toContain('linear-gradient(to right,');
      if (spec.secondary) {
        expect(secondaryTrackGradient(id, 0.5)).toContain('linear-gradient(to right,');
      }
    }
  });

  it('module le sous-ton sur le teint (froid rosé ↔ chaud doré) et la profondeur sur les couleurs', () => {
    const cool = sampleShadeGradient('complexion', 0.4, -1);
    const neutral = sampleShadeGradient('complexion', 0.4, 0);
    const warm = sampleShadeGradient('complexion', 0.4, 1);
    // Froid rosé : plus de bleu relatif que le chaud doré.
    expect(cool.srgb[2]).toBeGreaterThan(neutral.srgb[2]);
    expect(warm.srgb[2]).toBeLessThan(neutral.srgb[2]);

    const lightLip = sampleShadeGradient('lipstick', 0.5, -1);
    const baseLip = sampleShadeGradient('lipstick', 0.5, 0);
    const deepLip = sampleShadeGradient('lipstick', 0.5, 1);
    const lum = (rgb: readonly [number, number, number]) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    expect(lum(lightLip.srgb)).toBeGreaterThan(lum(baseLip.srgb));
    expect(lum(deepLip.srgb)).toBeLessThan(lum(baseLip.srgb));
  });

  it('construit des produits KM 100 % conformes au schéma MakeupLook/.makeup, au routage d’étape et à shade-swap-v1', () => {
    const baseLook = createStudyLook([skinApplicationProduct(catalogEntry('blush-rose')!.product)]);

    for (const id of GRADIENT_COLLECTION_IDS) {
      const sampleA = sampleShadeGradient(id, 0.25, -0.3);
      const sampleB = sampleShadeGradient(id, 0.75, 0.4);
      // Vérifie aussi la bascule propre depuis un gabarit gloss sans pigment.
      const template = id === 'gloss' ? catalogEntry('gloss-clear')!.product : undefined;
      const customA = buildCustomShadeProduct(id, template, sampleA);
      const customB = buildCustomShadeProduct(id, template, sampleB);

      expect(customA.product.id).toBe(`custom-shade-${id}-${sampleA.hex.slice(1)}`);
      expect(isCustomShadeOf(customA.product.id, id)).toBe(true);
      expect(customA.product.family).not.toBe('gloss');

      // Contrôles catalogue + Kubelka-Munk + skin-application-v1 + parseLook.
      expect(() => checkCatalogProduct(customA.product)).not.toThrow();
      const km = kmCoefficients(customA.product);
      expect(customA.absorption).toEqual(km.absorption);
      expect(customA.scattering).toEqual(km.scattering);
      for (let c = 0; c < 3; c++) {
        expect(km.absorption[c]).toBeGreaterThanOrEqual(0);
        expect(km.scattering[c]).toBeGreaterThan(0);
      }

      const appliedA = skinApplicationProduct(customA.product);
      const appliedB = skinApplicationProduct(customB.product);
      expect(() => validateSkinApplication(appliedA)).not.toThrow();

      // Routage collection / étape / rayon pinceau préservé sans sauter vers une autre étape.
      expect(shelfCellOf(appliedA)).toBe(id);
      const expectedStep =
        id === 'complexion'
          ? 'complexion'
          : id === 'blush' || id === 'powders'
            ? 'sculpt'
            : id === 'eyes'
              ? 'eyes'
              : id === 'brows'
                ? 'brow-makeup'
                : 'lips';
      expect(makeupStepOf(appliedA)).toBe(expectedStep);
      if (id === 'eyes') {
        expect(productGroup(appliedA)).toBe('Yeux');
        expect(defaultRadius(appliedA)).toBe(0.016);
      }

      // Compatibilité réutilisation du slot custom par shadeSwapRefusal.
      expect(shadeSwapRefusal(appliedA, appliedB)).toBeNull();

      // Sérialisation & validation complète MakeupLook (.makeup).
      const extended = withProductLayers(baseLook, appliedA, [], 0.65);
      const reparsed = parseLook(JSON.stringify(extended));
      expect(reparsed.products.some(p => p.id === appliedA.id)).toBe(true);
    }
  });
});
