import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import recipes from '../apps/web-studio/src/data/look-templates.json';
import {
  CARNATION_FACES,
  CARNATION_SUBSTITUTES,
  CARNATIONS,
  faceCarnation,
  kitAdvice,
  shadeFit,
  suggestedShade,
} from '../apps/web-studio/src/carnation-advice';
import { lookPrefix, replayChapters } from '../apps/web-studio/src/style-replay';
import { parseLook } from '../packages/domain/src/parse-look';
import { catalogEntry } from '../packages/domain/src/catalog';
import { STYLE_EXAMPLES } from '../apps/web-studio/src/style-examples';

describe('conseiller carnation', () => {
  it('reprend exactement la table des recettes', () => {
    expect(CARNATION_FACES).toEqual(recipes.carnations.faces);
    expect(CARNATION_SUBSTITUTES).toEqual(recipes.carnations.substitutes);
  });
  it('ne cite que des produits du catalogue', () => {
    for (const table of Object.values(CARNATION_SUBSTITUTES))
      for (const [from, to] of Object.entries(table!)) {
        expect(catalogEntry(from), from).toBeTruthy();
        expect(catalogEntry(to), to).toBeTruthy();
      }
  });
  it('classe les teintes selon la table', () => {
    expect(faceCarnation('zuri')).toBe('tres-foncee');
    expect(faceCarnation('inconnu')).toBe('moyenne');
    expect(shadeFit('fond-teint-clair', 'claire')).toBe('adapte');
    expect(shadeFit('fond-teint-clair', 'foncee')).toBe('autre');
    expect(shadeFit('fond-teint-cacao', 'foncee')).toBe('adapte');
    expect(shadeFit('fond-teint-cacao', 'claire')).toBe('autre');
    expect(shadeFit('fond-teint-cacao', 'tres-foncee')).toBe('autre');
    expect(shadeFit('contour-creme-froid', 'moyenne')).toBe('autre');
    expect(shadeFit('contour-creme-espresso', 'moyenne')).toBe('adapte');
    expect(shadeFit('anticernes-profond', 'tres-foncee')).toBe('adapte');
    expect(suggestedShade('fard-taupe', 'foncee')).toBe('fard-chocolat');
    expect(shadeFit('produit-absent', 'claire')).toBeNull();
  });
  it('une teinte proposée n’est jamais déconseillée pour sa carnation', () => {
    for (const carnation of CARNATIONS)
      for (const to of Object.values(CARNATION_SUBSTITUTES[carnation] ?? {}))
        expect(shadeFit(to, carnation)).toBe('adapte');
  });
  it('le bilan ne retient que les teintes prévues pour une autre carnation', () => {
    const products = ['fond-teint-clair', 'blush-prune', 'rouge-nude'].map(id => catalogEntry(id)!.product);
    expect(kitAdvice(products, 'foncee').map(entry => [entry.source, entry.suggestion])).toEqual([
      ['fond-teint-clair', 'fond-teint-cacao'],
      ['rouge-nude', 'rouge-brun-cacao'],
    ]);
    expect(kitAdvice(products, 'claire').map(entry => entry.source)).toEqual(['blush-prune']);
  });
});

describe('rejeu pas à pas des exemples', () => {
  for (const style of STYLE_EXAMPLES)
    it(style.id, () => {
      const look = parseLook(readFileSync(`apps/web-studio/src/assets/style-examples/${style.id}.look.json`, 'utf8'));
      const chapters = replayChapters(look);
      expect(chapters.length).toBeGreaterThan(1);
      expect(chapters[0]!.from).toBe(0);
      expect(chapters.at(-1)!.to).toBe(look.strokes.length);
      for (let i = 1; i < chapters.length; i++) {
        expect(chapters[i]!.from).toBe(chapters[i - 1]!.to);
        expect(chapters[i]!.step).not.toBe(chapters[i - 1]!.step);
      }
      for (const chapter of chapters) {
        const prefix = lookPrefix(look, chapter.to);
        expect(prefix.strokes.map(stroke => stroke.id)).toEqual(
          look.strokes.slice(0, chapter.to).map(stroke => stroke.id),
        );
        expect(prefix.layers).toEqual(look.layers);
      }
      expect(lookPrefix(look, look.strokes.length)).toEqual(look);
      expect(lookPrefix(look, 0).strokes).toEqual([]);
    });
});
