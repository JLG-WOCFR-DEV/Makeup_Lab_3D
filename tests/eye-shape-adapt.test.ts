import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { EYE_SHAPE_FACES, eyeShapeAdvice, eyeShapeOf } from '../apps/web-studio/src/eye-shape-advice';

// eye-shape-adapt-v1 : géométrie seule, en coordonnées canoniques ; le rendu est jugé par le pilote des styles.
type UV = [number, number];
const recipes = JSON.parse(readFileSync('apps/web-studio/src/data/look-templates.json', 'utf8')) as {
  zones: Record<string, { paths: UV[][] }>;
  eyeShapes: {
    faces: Record<string, string>;
    adjust: Record<string, { model: string; lift?: { ceiling: number; amount: number; zones: string[] } }>;
  };
};
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v8');

it('remonte pli et transition d’un pli couvert vers le plafond, sans le dépasser ni toucher les sourcils', () => {
  const adjust = recipes.eyeShapes.adjust['pli-couvert']!;
  expect(adjust.model).toBe('eye-shape-adapt-v1');
  const { ceiling, amount, zones } = adjust.lift!;
  for (const name of zones) {
    const zone = recipes.zones[name];
    expect(zone, name).toBeTruthy();
    for (const path of zone!.paths)
      for (const [u, v] of path) {
        const lifted = v < ceiling ? v + (ceiling - v) * amount : v;
        expect(lifted, name).toBeGreaterThanOrEqual(v);
        expect(lifted, name).toBeLessThanOrEqual(Math.max(v, ceiling));
        expect(classify({ u, v: lifted }) ?? '', `${name} (${u}, ${lifted.toFixed(4)})`).not.toMatch(/Eyebrow/);
      }
  }
});

it('garde la table des formes d’yeux du panneau égale à celle des recettes', () => {
  expect(EYE_SHAPE_FACES).toEqual(recipes.eyeShapes.faces);
  expect(eyeShapeOf('aoi')).toBe('pli-couvert');
  expect(eyeShapeOf('vivian')).toBe('degagee');
  expect(eyeShapeAdvice('aoi')).toMatch(/repli/);
  expect(eyeShapeAdvice('vivian')).toBeNull();
});
