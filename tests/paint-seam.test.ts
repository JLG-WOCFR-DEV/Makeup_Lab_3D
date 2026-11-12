import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createStudyLook } from '../packages/domain/src';
import { buildMask, parseCanonicalOBJ, regionCode, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { applicationKit } from '../apps/web-studio/src/kit';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
const grid = (region: Parameters<typeof regionGrid>[2], size: number) => regionGrid(face, 'p1-regions-v5', region, size);

describe('paint-seam-v1 : frontières entre régions de résolutions différentes', () => {
  it('comble les points qu’aucune région ne couvre, sans toucher aux autres ni aux champs', () => {
    const size = 1024, mask = buildMask(face, size, 'p1-regions-v5'), look = createStudyLook(applicationKit(['fond-teint-caramel']));
    const atlas = new PaintAtlas(size, mask, grid); atlas.replay(look);
    // Un fond de teint uniforme sur toutes ses régions : chaque cellule membre porte la même quantité.
    const product = look.products[0]!, codes = new Set<number>();
    for (const layer of look.layers.filter(candidate => candidate.productId === product.id)) {
      const g = atlas.gridOf(layer.id), field = new Float32Array(g.width * g.height), code = regionCode(layer.region); codes.add(code);
      for (let i = 0; i < field.length; i++) if (g.mask[i] === code) field[i] = .5;
      atlas.fields.set(layer.id, field);
    }
    expect(codes.size).toBeGreaterThan(3);
    const before = new Map([...atlas.fields].map(([id, field]) => [id, field.slice()]));
    const compose = (fill: boolean) => { atlas.seamFill = fill; return atlas.compose(look, undefined, undefined, true).color.slice(); };
    const off = compose(false), on = compose(true);
    let owned = 0, bare = 0, left = 0, changedElsewhere = 0, doubled = 0, covered = 0;
    for (let i = 0; i < size * size; i++) {
      if (!codes.has(mask[i]!)) { if (off[i * 4 + 3] !== on[i * 4 + 3]) changedElsewhere++; continue; }
      owned++; const a = off[i * 4 + 3]!, b = on[i * 4 + 3]!;
      if (a) { covered = a; if (a !== b) doubled++; } else { bare++; if (!b) left++; }
    }
    // Avant : un liseré de points nus le long des frontières. Après : presque plus aucun.
    expect(bare).toBeGreaterThan(200); expect(bare / owned).toBeLessThan(.02);
    expect(left).toBeLessThan(bare * .02);
    // Aucun point déjà couvert ne change (pas de double couche), rien ne change hors des régions du produit.
    expect(doubled).toBe(0); expect(changedElsewhere).toBe(0); expect(covered).toBeGreaterThan(0);
    for (const [id, field] of before) expect(sameBits(field, atlas.fields.get(id)!)).toBe(true);
    expect({ owned, bare, left }).toMatchObject({ owned: expect.any(Number) }); process.stdout.write(`paint-seam-v1 ${JSON.stringify({ owned, bare, left })}\n`);
  });
});
