import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  MAX_SKIN_PRODUCTS,
  catalogEntry,
  cellTable,
  hasMakeupFx,
  lookFxProfile,
  regionCells,
  sourceProductId,
  studyCapacity,
} from '../packages/domain/src';
import { creativeEntry } from '../packages/domain/src/creative-catalog';
import { parseLook } from '../packages/domain/src/parse-look';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { LOOK_STYLES, styleProducts } from '../apps/web-studio/src/look-styles';
import { STYLE_EXAMPLES, requestedStyleExample } from '../apps/web-studio/src/style-examples';
import { STYLE_REFERENCES } from '../apps/web-studio/src/style-references';
import { CARNATION_FACES, faceCarnation, shadeFit } from '../apps/web-studio/src/carnation-advice';
import { generateSurpriseProposal } from '../apps/web-studio/src/inspire-palette';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { lookPrefix, replayChapters } from '../apps/web-studio/src/style-replay';

const EUPHORIA_SPECS = [
  {
    id: 'euphoria-glitter-tears',
    label: 'Euphoria · Larmes pailletées',
    inspiration: 'Rue',
    minStrokes: 60,
    minGems: 12,
    expectedFx: { duochrome: false, glitter: true, fluorescence: false },
  },
  {
    id: 'euphoria-neon-liner',
    label: 'Euphoria · Liner graphique',
    inspiration: 'Jules',
    minStrokes: 80,
    minGems: 8,
    expectedFx: { duochrome: true, glitter: false, fluorescence: true },
  },
  {
    id: 'euphoria-rhinestone-cat',
    label: 'Euphoria · Cat-eye & éclats',
    inspiration: 'Maddy',
    minStrokes: 100,
    minGems: 16,
    expectedFx: { duochrome: true, glitter: true, fluorescence: false },
  },
  {
    id: 'euphoria-chrome-pearls',
    label: 'Euphoria · Nuit nacrée',
    inspiration: 'Cassie',
    minStrokes: 80,
    minGems: 14,
    expectedFx: { duochrome: true, glitter: true, fluorescence: false },
  },
] as const;

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v8');
const regionMasks = new RegionMasks(face);
const templatesData = JSON.parse(readFileSync('apps/web-studio/src/data/look-templates.json', 'utf8')) as {
  templates: { id: string; label: string; eyelashes?: unknown; steps: { product: string }[] }[];
};

describe('Lot 41b — Looks & recettes inspirés d’Euphoria', () => {
  it('déclare les 4 looks Euphoria de façon synchronisée entre look-styles, style-examples, style-references et look-templates', () => {
    // Dix styles jusqu'au lot 41b, puis « Éclats de verre » (tests/eclats-de-verre-style.test.ts).
    expect(LOOK_STYLES).toHaveLength(11);
    expect(STYLE_EXAMPLES).toHaveLength(11);

    for (const spec of EUPHORIA_SPECS) {
      const style = LOOK_STYLES.find(entry => entry.id === spec.id);
      const example = STYLE_EXAMPLES.find(entry => entry.id === spec.id);
      const template = templatesData.templates.find(entry => entry.id === spec.id);
      const ref = STYLE_REFERENCES[spec.id];

      expect(style, spec.id).toBeDefined();
      expect(example, spec.id).toBeDefined();
      expect(template, spec.id).toBeDefined();
      expect(ref, spec.id).toBeDefined();

      expect(style!.label).toBe(spec.label);
      expect(example!.label).toBe(spec.label);
      expect(template!.label).toBe(spec.label);
      expect(style!.tag).toContain(spec.inspiration);
      expect(example!.eyelashes).toEqual(style!.eyelashes);
      expect(template!.eyelashes).toEqual(style!.eyelashes);
      expect(requestedStyleExample(`?step=styles&example=${spec.id}`)).toEqual(example);
      expect(ref!.src).toBeTruthy();
      expect(ref!.alt.length).toBeGreaterThan(70);

      for (const productId of style!.products) {
        expect(catalogEntry(productId), `${spec.id} -> ${productId}`).toBeDefined();
      }
      for (const faceId of Object.keys(CARNATION_FACES)) {
        const adapted = styleProducts(style!, faceId);
        expect(adapted.length).toBeGreaterThanOrEqual(6);
        for (const productId of adapted) {
          expect(catalogEntry(productId)).toBeDefined();
        }
      }
    }
  });

  it.each(EUPHORIA_SPECS)(
    'valide le journal 3D v0.25, les produits FX et les strass symétriques de $id',
    async spec => {
      const text = readFileSync(`apps/web-studio/src/assets/style-examples/${spec.id}.look.json`, 'utf8');
      const look = parseLook(text);
      expect(look.schemaVersion).toBe('0.25.0');
      expect(hasMakeupFx(look)).toBe(true);
      if (!hasMakeupFx(look)) return;

      expect(look.strokes.length).toBeGreaterThanOrEqual(spec.minStrokes);
      expect(look.strokes.length).toBeLessThanOrEqual(2000);

      const capacity = studyCapacity(look);
      expect(look.layers.length).toBeLessThanOrEqual(capacity.layers);
      expect(
        regionCells(
          look.layers.map(layer => layer.region),
          cellTable(look),
        ),
      ).toBeLessThanOrEqual(capacity.cells);

      // Chaque produit provient d'un catalogue valide et porte skin-application-v1.
      for (const product of look.products) {
        const srcId = sourceProductId(product);
        expect(product.application?.model).toBe('skin-application-v1');
        expect(catalogEntry(srcId) ?? creativeEntry(srcId), srcId).toBeDefined();
      }

      // Finis optiques Atelier FX attendus.
      expect(lookFxProfile(look)).toEqual(spec.expectedFx);

      // Strass / perles 3D : paires symétriques sur la peau, jamais hors maillage ni dans les sourcils.
      expect(look.faceGems.length).toBeGreaterThanOrEqual(spec.minGems);
      expect(look.faceGems.length % 2).toBe(0);
      for (const gem of look.faceGems) {
        const region = classify(gem.uv);
        expect(region, `${spec.id} ${gem.id}`).not.toBeNull();
        expect(region).not.toMatch(/Eyebrow/);
      }

      // Rejeu pas à pas et préfixes valides (y compris ancrage des gemmes).
      const chapters = replayChapters(look);
      expect(chapters.length).toBeGreaterThanOrEqual(5);
      for (const chapter of chapters) {
        const prefix = lookPrefix(look, chapter.to);
        expect(prefix.strokes).toHaveLength(chapter.to);
      }

      // Composition réelle dans PaintAtlas (dépôt matière + surimpression FX non nuls).
      const atlas = new PaintAtlas(1024, regionMasks.mask(look), regionMasks.gridsFor(look));
      atlas.configureSimulation(look);
      await replayFilmTimelineAsync(look, atlas, async () => {});
      const composed = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
      let painted = 0;
      for (let i = 3; i < composed.color.length; i += 4) if (composed.color[i]! > 8) painted++;
      expect(painted).toBeGreaterThan(1000);
      expect(composed.fx).toBeDefined();
      let fxActive = 0;
      for (let i = 3; i < composed.fx!.duo.length; i += 4) {
        if (composed.fx!.duo[i]! > 0 || composed.fx!.glow[i]! > 0 || composed.fx!.glow[i - 3]! > 0) fxActive++;
      }
      expect(fxActive).toBeGreaterThan(100);
    },
    30_000,
  );

  it('intègre les 4 styles Euphoria dans la roulette « Surprends-moi » sur toutes les carnations', () => {
    const euphoriaIds = new Set<string>(EUPHORIA_SPECS.map(spec => spec.id));
    for (const faceId of Object.keys(CARNATION_FACES)) {
      const carnation = faceCarnation(faceId);
      const seen = new Set<string>();
      for (let seed = 0; seed < LOOK_STYLES.length; seed++) {
        const proposal = generateSurpriseProposal(faceId, seed);
        seen.add(proposal.styleId);
        let skinCount = 0;
        for (const id of proposal.products) {
          const entry = CATALOG.entries.find(item => item.product.id === id);
          expect(entry).toBeDefined();
          expect(shadeFit(id, carnation)).not.toBe('autre');
          if (entry!.product.allowedRegions.includes('faceSkin')) skinCount++;
        }
        expect(skinCount).toBeLessThanOrEqual(MAX_SKIN_PRODUCTS);
      }
      for (const id of euphoriaIds) {
        expect(seen.has(id), `${faceId} -> ${id}`).toBe(true);
      }
    }
  });
});
