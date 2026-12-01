import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createLook } from '../packages/domain/src';
import { parseCanonicalOBJ, buildMask, REGION_IDS } from '../packages/face-canonical/src/model';
import { buildPaintLayout, tileIndex, unpackLayer } from '../packages/paint-engine/src/layout';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
it('stocke chaque texel maquillé sans collision entre les calques et conserve les coordonnées canoniques', () => {
  const size = 128,
    mask = buildMask(face, size),
    look = createLook(),
    layout = buildPaintLayout(size, mask, look.layers);
  const seen = new Set<number>(),
    data = new Float32Array(layout.count);
  // Counted per tile, then asserted once: a per-texel `expect` made this test take seconds.
  for (const tile of layout.tiles) {
    const code = REGION_IDS.indexOf(look.layers.find(l => l.id === tile.id)!.region) + 1;
    let missing = 0,
      collisions = 0,
      wrong = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (mask[y * size + x] === code) {
          const index = tileIndex(tile, x, y);
          if (index === null) {
            missing++;
            continue;
          }
          if (seen.has(index)) collisions++;
          seen.add(index);
          data[index] = code;
        }
    const full = unpackLayer(layout, data, tile.id);
    for (let i = 0; i < full.length; i++) if (!Object.is(full[i], mask[i] === code ? code : 0)) wrong++;
    expect({ tile: tile.id, missing, collisions, wrong }).toEqual({
      tile: tile.id,
      missing: 0,
      collisions: 0,
      wrong: 0,
    });
  }
  expect(layout.count).toBeLessThan(size * size * look.layers.length * 0.15);
});

it('refuse les régions sans domaine et les tailles incohérentes', () => {
  const look = createLook(),
    mask = buildMask(face, 64);
  expect(() => buildPaintLayout(64, mask.slice(1), look.layers)).toThrow();
  // Eyelids exist since p1-regions-v2 but stay empty in the historical mask; unknown regions are refused.
  expect(() => buildPaintLayout(64, mask, [{ ...look.layers[0]!, region: 'leftEyelid' }])).toThrow('vide');
  expect(() => buildPaintLayout(64, mask, [{ ...look.layers[0]!, region: 'forehead' as 'faceSkin' }])).toThrow(
    'pas encore',
  );
});
