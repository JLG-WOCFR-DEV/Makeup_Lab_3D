import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogEntry, hasMakeupFx, lookFxProfile, sourceProductId, studyCapacity } from '../packages/domain/src';
import { creativeEntry } from '../packages/domain/src/creative-catalog';
import { parseLook } from '../packages/domain/src/parse-look';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { CARNATION_FACES } from '../apps/web-studio/src/carnation-advice';
import { LOOK_STYLES, styleProducts } from '../apps/web-studio/src/look-styles';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { STYLE_EXAMPLES, requestedStyleExample } from '../apps/web-studio/src/style-examples';
import { STYLE_REFERENCES } from '../apps/web-studio/src/style-references';
import { lookPrefix, replayChapters } from '../apps/web-studio/src/style-replay';

/** Reprise d’un Mac très chargé (PATIENT, vitest.config.ts) : seul le délai change, jamais les seuils. */
const LIMIT = process.env.PATIENT ? 180_000 : 30_000;

/**
 * Étape 5 des paillettes de studio : look « Éclats de verre » (glitter-brdf-v3, duochrome-gloss-v1, halo, ambiance).
 * Journal généré par `STYLES=eclats-de-verre scripts/generate-euphoria-examples.ts`.
 */
const ID = 'eclats-de-verre';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v8');
const look = parseLook(readFileSync(`apps/web-studio/src/assets/style-examples/${ID}.look.json`, 'utf8'));

describe('style « Éclats de verre »', () => {
  it('est déclaré dans les styles, les exemples, les références et les recettes', () => {
    const templates = (
      JSON.parse(readFileSync('apps/web-studio/src/data/look-templates.json', 'utf8')) as {
        templates: { id: string; label: string }[];
      }
    ).templates;
    const style = LOOK_STYLES.find(entry => entry.id === ID)!;
    expect(style.label).toBe('Éclats de verre');
    expect(templates.find(entry => entry.id === ID)!.label).toBe(style.label);
    expect(requestedStyleExample(`?example=${ID}`)).toEqual(STYLE_EXAMPLES.find(entry => entry.id === ID));
    expect(STYLE_REFERENCES[ID]!.alt).toMatch(/sans visage/);
    for (const faceId of Object.keys(CARNATION_FACES))
      for (const productId of styleProducts(style, faceId)) expect(catalogEntry(productId), productId).toBeDefined();
  });

  it('pose paillettes, glass irisé, pochoir symétrique et strass sur la peau', () => {
    expect(look.schemaVersion).toBe('0.25.0');
    if (!hasMakeupFx(look)) throw new Error('journal sans Atelier FX');
    expect(lookFxProfile(look)).toEqual({ duochrome: true, glitter: true, fluorescence: false });
    const sources = new Set(look.products.map(sourceProductId));
    for (const id of ['paillettes-galaxie', 'highlighter-glass-irise', 'paillettes-festival-or'])
      expect(sources.has(id), id).toBe(true);
    for (const product of look.products) {
      const id = sourceProductId(product);
      expect(catalogEntry(id) ?? creativeEntry(id), id).toBeDefined();
    }
    const capacity = studyCapacity(look);
    expect(look.layers.length).toBeLessThanOrEqual(capacity.layers);

    const stencils = look.strokes.filter(stroke => stroke.contact?.model === 'brush-contact-v3');
    expect(stencils.map(stroke => stroke.contact!.stencil!.flip).sort()).toEqual([false, false, true, true]);
    for (const stroke of stencils) {
      expect(stroke.contact!.stencil!.shape).toBe('constellation');
      const { u, v } = stroke.samples[0]!.uv;
      // Le pochoir reste sur la peau, au-dessus de la queue du sourcil, sans toucher le sourcil.
      for (const [du, dv] of [
        [0, 0],
        [stroke.radiusUV, 0],
        [-stroke.radiusUV, 0],
        [0, stroke.radiusUV],
        [0, -stroke.radiusUV],
      ])
        expect(classify({ u: u + du!, v: v + dv! })).toBe('faceSkin');
    }

    expect(look.faceGems).toHaveLength(12);
    for (const gem of look.faceGems) {
      expect(gem.kind).toBe('crystal');
      expect(classify(gem.uv)).not.toBeNull();
      expect(classify(gem.uv)).not.toMatch(/Eyebrow/);
    }
    const chapters = replayChapters(look);
    expect(chapters.length).toBeGreaterThanOrEqual(5);
    for (const chapter of chapters) expect(lookPrefix(look, chapter.to).strokes).toHaveLength(chapter.to);
  });

  it('dépose réellement les finis FX dans l’atlas', { timeout: LIMIT }, async () => {
    const masks = new RegionMasks(face);
    const atlas = new PaintAtlas(1024, masks.mask(look), masks.gridsFor(look));
    atlas.configureSimulation(look);
    await replayFilmTimelineAsync(look, atlas, async () => {});
    const composed = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
    const fx = composed.fx!;
    // Atlas en lignes de v croissant vers le haut : ligne = 1023 − v × 1024.
    const count = (u0: number, u1: number, v0: number, v1: number, test: (i: number) => boolean) => {
      let n = 0;
      for (let y = Math.floor(v0 * 1024); y < v1 * 1024; y++)
        for (let x = Math.floor(u0 * 1024); x < u1 * 1024; x++) if (test(((1023 - y) * 1024 + x) * 4)) n++;
      return n;
    };
    const glitter = (i: number) => fx.glow[i]! + fx.glow[i + 1]! + fx.glow[i + 2]! + fx.glow[i + 3]! > 0;
    const duochrome = (i: number) => fx.duo[i + 3]! > 0;
    // Constellation des deux côtés, glass irisé sous les yeux, paillettes sur les paupières.
    expect(count(0.17, 0.24, 0.705, 0.775, glitter)).toBeGreaterThan(200);
    expect(count(0.76, 0.83, 0.705, 0.775, glitter)).toBeGreaterThan(200);
    expect(count(0.31, 0.38, 0.58, 0.6, duochrome)).toBeGreaterThan(300);
    expect(count(0.62, 0.69, 0.58, 0.6, duochrome)).toBeGreaterThan(300);
    expect(count(0.3, 0.41, 0.645, 0.675, glitter)).toBeGreaterThan(1000);
  });
});
