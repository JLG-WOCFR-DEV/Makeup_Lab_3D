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
 * Look « Larmes de verre » (18 décembre 2026, d'après la vidéo de cl0ne2k) : semis de gel pailleté holographique sous
 * les yeux, paupières pailletées, traînées de glass irisé et perles. Journal généré par
 * `STYLES=larmes-de-verre scripts/generate-euphoria-examples.ts`.
 */
const ID = 'larmes-de-verre';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v8');
const look = parseLook(readFileSync(`apps/web-studio/src/assets/style-examples/${ID}.look.json`, 'utf8'));

describe('style « Larmes de verre »', () => {
  it('est déclaré dans les styles, les exemples, les références et les recettes', () => {
    const templates = (
      JSON.parse(readFileSync('apps/web-studio/src/data/look-templates.json', 'utf8')) as {
        templates: { id: string; label: string }[];
      }
    ).templates;
    const style = LOOK_STYLES.find(entry => entry.id === ID)!;
    expect(style.label).toBe('Larmes de verre');
    expect(templates.find(entry => entry.id === ID)!.label).toBe(style.label);
    expect(requestedStyleExample(`?example=${ID}`)).toEqual(STYLE_EXAMPLES.find(entry => entry.id === ID));
    expect(STYLE_REFERENCES[ID]!.credit).toMatch(/Capture du Studio/);
    for (const faceId of Object.keys(CARNATION_FACES))
      for (const productId of styleProducts(style, faceId)) expect(catalogEntry(productId), productId).toBeDefined();
  });

  it('pose un gel pailleté au pinceau rond sous les yeux, des paillettes sur les paupières et des perles', () => {
    expect(look.schemaVersion).toBe('0.25.0');
    if (!hasMakeupFx(look)) throw new Error('journal sans Atelier FX');
    expect(lookFxProfile(look)).toEqual({ duochrome: true, glitter: true, fluorescence: false });
    const sources = new Set(look.products.map(sourceProductId));
    for (const id of ['paillettes-holo-argent', 'paillettes-galaxie', 'highlighter-glass-irise'])
      expect(sources.has(id), id).toBe(true);
    for (const product of look.products) {
      const id = sourceProductId(product);
      expect(catalogEntry(id) ?? creativeEntry(id), id).toBeDefined();
    }
    const gel = creativeEntry('paillettes-holo-argent')!.product;
    expect(gel.family).toBe('cream');
    // Gel de verre : film clair (duochrome presque incolore, reflet duochrome-gloss) chargé de paillettes.
    expect(gel.fx!.duochrome).toBeDefined();
    expect(gel.fx!.glitter!.sizeMm).toBeGreaterThan(creativeEntry('paillettes-galaxie')!.product.fx!.glitter!.sizeMm);
    expect(look.layers.length).toBeLessThanOrEqual(studyCapacity(look).layers);

    // Le pinceau plat laissait une rayure par passage : toutes les paillettes passent au pinceau rond.
    const glitterLayers = new Set(
      look.layers
        .filter(layer => sourceProductId(look.products.find(p => p.id === layer.productId)!).startsWith('paillettes-'))
        .map(layer => layer.id),
    );
    const glitterStrokes = look.strokes.filter(stroke => glitterLayers.has(stroke.layerId));
    expect(glitterStrokes.length).toBeGreaterThanOrEqual(24);
    for (const stroke of glitterStrokes) expect(stroke.contact?.brush).toBe('blending');

    expect(look.faceGems).toHaveLength(7);
    for (const gem of look.faceGems) {
      expect(gem.kind).toBe('pearl');
      expect(classify(gem.uv)).not.toBeNull();
    }
    const chapters = replayChapters(look);
    expect(chapters.length).toBeGreaterThanOrEqual(5);
    for (const chapter of chapters) expect(lookPrefix(look, chapter.to).strokes).toHaveLength(chapter.to);
  });

  it('dépose réellement un semis continu sous les deux yeux', { timeout: LIMIT }, async () => {
    const masks = new RegionMasks(face);
    const atlas = new PaintAtlas(1024, masks.mask(look), masks.gridsFor(look));
    atlas.configureSimulation(look);
    await replayFilmTimelineAsync(look, atlas, async () => {});
    const fx = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1').fx!;
    const glitter = (i: number) => fx.glow[i]! + fx.glow[i + 1]! + fx.glow[i + 2]! + fx.glow[i + 3]! > 0;
    // Atlas en lignes de v croissant vers le haut : ligne = 1023 − v × 1024.
    const rows = (u0: number, u1: number) => {
      const counts: number[] = [];
      for (let y = Math.floor(0.535 * 1024); y < 0.58 * 1024; y++) {
        let n = 0;
        for (let x = Math.floor(u0 * 1024); x < u1 * 1024; x++) if (glitter(((1023 - y) * 1024 + x) * 4)) n++;
        counts.push(n);
      }
      return counts;
    };
    for (const [u0, u1] of [
      [0.31, 0.37],
      [0.63, 0.69],
    ] as const) {
      const counts = rows(u0, u1);
      // Semis continu : aucune ligne vide entre les passages (plus de rayures).
      expect(Math.min(...counts), `${u0}`).toBeGreaterThan(0.6 * (u1 - u0) * 1024);
    }
  });
});
