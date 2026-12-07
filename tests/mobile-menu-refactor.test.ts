import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { suggestedStepsForRegion, WORKFLOW_STEPS } from '../apps/web-studio/src/workflow-steps';

const readSrc = (name: string) => readFileSync(`apps/web-studio/src/${name}`, 'utf8');

describe('Refonte menu mobile (Lots A–D) sans perte de fonction', () => {
  it('Lot A : organise MobileMoreMenu en 4 sous-menus repliables + Tout effacer et ajoute Sons ASMR / Styles & Défi', () => {
    const src = readSrc('MobileMoreMenu.tsx');
    for (const group of ['Vues & Comparer', 'Looks & Historique', 'Créer & Essayer', 'Réglages & Aide'])
      expect(src).toContain(group);
    expect(src).toContain('Tout effacer…');
    expect(src).toContain('Sons ASMR');
    expect(src).toContain('Styles & Défi');
    expect(src).toContain('Guide du studio');
    expect(src).toContain('Rideau avant / après');
    expect(src).toContain('Voir avant');
    expect(src).toContain('Voir après');
    expect(src).toContain('<ViewAngles');
    expect(src).toContain('<GraphicsStatus');
  });

  it('Lot B : retire l’étagère 3D de App.tsx tout en conservant toutes les étapes internes', () => {
    const app = readSrc('App.tsx');
    expect(app).not.toContain("import('./ShelfPanel')");
    expect(app).not.toContain('useShelfAvailable');
    expect(app).not.toContain('Parcourir l’étagère 3D');
    expect(WORKFLOW_STEPS.map(step => step.id)).toContain('makeup');
    expect(WORKFLOW_STEPS).toHaveLength(15);
  });

  it('Lot C : propose un sélecteur d’étapes 2 niveaux (3 familles -> sous-pilules) et optimise le cran peek', () => {
    const chrome = readSrc('ImmersiveChrome.tsx');
    const css = readSrc('immersive-mobile.css');
    expect(chrome).toContain('capsule-steps-families');
    expect(chrome).toContain('capsule-steps-subpills');
    expect(css).toContain("[data-sheet='peek']");
    expect(css).toContain('.capsule-steps-family');
  });

  it('Lot D : associe chaque région faciale à des étapes pertinentes et ne déclenche la suggestion qu’en mode orbit', () => {
    expect(suggestedStepsForRegion('upperLip')).toEqual(['lips']);
    expect(suggestedStepsForRegion('lowerLip')).toEqual(['lips']);
    expect(suggestedStepsForRegion('leftEyelid')).toEqual(['eyes', 'mascara']);
    expect(suggestedStepsForRegion('rightEyelashes')).toEqual(['mascara', 'lashes']);
    expect(suggestedStepsForRegion('leftEyebrow')).toEqual(['brow-makeup', 'brows']);
    expect(suggestedStepsForRegion('rightCheek')).toEqual(['sculpt', 'complexion']);
    expect(suggestedStepsForRegion('faceSkin')).toEqual(['complexion', 'sculpt']);
    expect(suggestedStepsForRegion('neck')).toEqual(['complexion', 'sculpt']);
    expect(suggestedStepsForRegion('outerSkin')).toEqual(['complexion', 'sculpt']);

    const chrome = readSrc('ImmersiveChrome.tsx');
    expect(chrome).toContain("latest.current.mobile && latest.current.tool === 'orbit'");
    expect(chrome).toContain('context-step-pill');
  });
});
