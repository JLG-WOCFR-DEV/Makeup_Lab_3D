import { expect, it } from 'vitest';
import { catalogEntry, createStudyLook, skinApplicationProduct } from '../packages/domain/src';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { MAKEUP_SPARKLE, SPARKLE_PRODUCTS, sparkleProfile } from '../packages/paint-engine/src/sparkle';
import { sameBits } from './same-bits';

function study(ids: string[], amounts: number[]) {
  const products = ids.map(id => skinApplicationProduct(catalogEntry(id)!.product));
  const look = createStudyLook(products);
  look.layers = ids.map(id =>
    look.layers.find(
      layer => layer.region === 'rightEyelid' && look.products.find(p => p.id === layer.productId)!.id.startsWith(id),
    )!,
  );
  look.layers.forEach((layer, order) => {
    layer.order = order;
  });
  const atlas = new PaintAtlas(8, new Uint8Array(64).fill(5));
  look.layers.forEach((layer, i) => atlas.fields.set(layer.id, new Float32Array(64).fill(amounts[i]!)));
  return { look, atlas };
}

it('attribue des particules aux produits de la table seulement, copies libres comprises', () => {
  expect(MAKEUP_SPARKLE.model).toBe('makeup-sparkle-v1');
  for (const id of Object.keys(SPARKLE_PRODUCTS)) expect(catalogEntry(id), id).toBeTruthy();
  expect(sparkleProfile(skinApplicationProduct(catalogEntry('fard-cuivre')!.product))).toEqual(
    SPARKLE_PRODUCTS['fard-cuivre'],
  );
  expect(sparkleProfile(catalogEntry('fard-taupe')!.product)).toEqual({ glitter: 0, pearl: 0 });
});

it('compose les poids comme le facteur spéculaire, sans toucher aux autres sorties', () => {
  const { look, atlas } = study(['fard-cuivre'], [2]);
  const { finish } = atlas.compose(look);
  const coverage = 1 - Math.exp(-2 * 2.3);
  expect(finish[1]).toBe(Math.round(SPARKLE_PRODUCTS['fard-cuivre']!.glitter * coverage * 255));
  expect(finish[2]).toBe(Math.round(SPARKLE_PRODUCTS['fard-cuivre']!.pearl * coverage * 255));
  // Un fard mat posé dessus recouvre les particules.
  const covered = study(['fard-cuivre', 'fard-taupe'], [2, 3]);
  expect(covered.atlas.compose(covered.look).finish[1]).toBeLessThan(finish[1]! * 0.05);
});

it('laisse les poids nuls sans produit à particules : couleur, surface et facteur identiques', () => {
  const { look, atlas } = study(['fard-taupe'], [1.5]);
  const composed = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
  for (let i = 0; i < 64; i++) expect([composed.finish[i * 4 + 1], composed.finish[i * 4 + 2]]).toEqual([0, 0]);
  const again = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
  expect(sameBits(again.color, composed.color) && sameBits(again.surface, composed.surface)).toBe(true);
});
