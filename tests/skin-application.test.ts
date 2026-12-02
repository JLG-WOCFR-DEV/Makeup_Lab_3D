import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  CATALOG,
  WIDE_REGION_CELLS,
  createStudyLook,
  interactiveGroomingLook,
  setLookFlow,
  skinApplicationProduct,
  sourceProductId,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { applicationKit, defaultRadius } from '../apps/web-studio/src/kit';
import { recommendedBrush } from '../apps/web-studio/src/brush-presets';
import { PRODUCT_COLLECTIONS } from '../apps/web-studio/src/product-collections';
import { encodeProject, decodeProject, sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';
import { buildPaintLayout } from '../packages/paint-engine/src/layout';
import { atlasMasks } from '../packages/paint-engine/src/density';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const grid = (region: Parameters<typeof regionGrid>[2], size: number) =>
  regionGrid(face, 'p1-regions-v5', region, size);

it('propose chaque produit et conserve les sources, les réglages et les régions des anciens looks', () => {
  const displayed = new Set(PRODUCT_COLLECTIONS.flatMap(group => group.items.map(item => item.product?.id)));
  for (const { product } of CATALOG.entries) {
    const before = JSON.stringify(product),
      free = skinApplicationProduct(product);
    expect(displayed.has(product.id), product.id).toBe(true);
    expect(sourceProductId(free)).toBe(product.id);
    expect(parseLook(JSON.stringify(createStudyLook([free]))).schemaVersion).toBe('0.14.0');
    expect(JSON.stringify(product)).toBe(before);
    expect(free.parameters).toEqual(product.parameters);
    expect(defaultRadius(free)).toBe(defaultRadius(product));
    expect(recommendedBrush(free).id).toBe(recommendedBrush(product).id);
  }
});
it('garde les lèvres exclusives au rouge et au gloss, et les cils exclusifs au mascara', () => {
  const [blush, lipstick, gloss] = applicationKit(CATALOG.defaultKit);
  expect(blush!.allowedRegions).toContain('faceSkin');
  expect(blush!.allowedRegions).toContain('neck');
  for (const product of [lipstick!, gloss!]) expect(product.allowedRegions).toEqual(['upperLip', 'lowerLip']);
  const mascara = applicationKit(['mascara-noir'])[0]!;
  expect(mascara.allowedRegions).toContain('faceSkin');
  expect(mascara.allowedRegions).toContain('rightEyelashes');
  expect(mascara.allowedRegions).not.toContain('upperLip');
  const look = createStudyLook([lipstick!]);
  look.products[0]!.allowedRegions.push('faceSkin');
  expect(() => parseLook(JSON.stringify(look))).toThrow();
  const old = createStudyLook([CATALOG.entries.find(entry => entry.product.id === 'mascara-noir')!.product]);
  old.products[0]!.allowedRegions.push('faceSkin');
  expect(() => parseLook(JSON.stringify(old))).toThrow();
});
it('borne la mémoire des nouvelles trousses sur leurs zones d’usage, sans changer les limites historiques', () => {
  const mask = buildMask(face, 1024, 'p1-regions-v5'),
    look = createStudyLook(applicationKit(['mascara-noir', 'lipstick-carmin']));
  const layout = buildPaintLayout(1024, mask, look.layers, atlasMasks(look, 1024, mask, grid).density);
  for (const tile of layout.tiles)
    expect(tile.width * tile.height, tile.id).toBe(
      WIDE_REGION_CELLS[look.layers.find(layer => layer.id === tile.id)!.region],
    );
  expect(
    applicationKit(['blush-rose', 'blush-peche', 'mascara-noir', 'fard-prune', 'crayon-sourcils-brun']),
  ).toHaveLength(5);
  expect(() =>
    applicationKit(['fond-teint-clair', 'fond-teint-dore', 'fond-teint-caramel', 'fond-teint-olive']),
  ).toThrow(/3 produits/);
  expect(applicationKit(CATALOG.defaultKit)).toHaveLength(3);
});
it('dépose réellement le mascara sur la peau et les cils, et archive/rejoue les champs exactement', async () => {
  const look = setLookFlow(createStudyLook(applicationKit(['mascara-noir'])), false);
  expect(interactiveGroomingLook(look).schemaVersion).toBe('0.14.0');
  const product = look.products[0]!;
  for (const [region, u, v] of [
    ['faceSkin', 0.5, 0.82],
    ['neck', 0.09, 0.08],
    ['rightEyelashes', 0.89, 0.035],
  ] as const) {
    const layer = look.layers.find(layer => layer.region === region)!;
    const stroke: BrushStroke = {
      id: region,
      layerId: layer.id,
      mode: 'deposit',
      applicator: 'precision-tip',
      radiusUV: 0.025,
      load: 0.65,
      seed: product.parameters.seed,
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v1', flow: 1 },
      contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
      samples: [0, 1].map(i => ({
        uv: { u: u + i * 0.008, v },
        pressure: 0.8,
        angleRad: 0,
        tMs: i * 100,
        simulationTick: 0,
      })),
    };
    look.strokes.push(stroke);
  }
  const mask = buildMask(face, 1024, 'p1-regions-v5'),
    atlas = new PaintAtlas(1024, mask, grid);
  atlas.replay(look);
  for (const stroke of look.strokes)
    expect(
      atlas.materialFields.get(stroke.layerId)?.some(value => value > 0),
      stroke.id,
    ).toBe(true);
  const composed = atlas.compose(look, undefined, undefined, true);
  const forehead = (Math.floor((1 - 0.82) * 1024) * 1024 + 512) * 4;
  expect(composed.color[forehead + 3]).toBeGreaterThan(0);
  const checkpoint = atlas.checkpoint(look),
    archived = await decodeProject(await encodeProject({ look, checkpoint, maskSha256: await sha256(mask) }));
  const replay = new PaintAtlas(1024, mask, grid);
  replay.replay(parseLook(JSON.stringify(archived.look)));
  expect(sameBits(checkpoint.material, archived.checkpoint.material)).toBe(true);
  expect(sameBits(checkpoint.material, replay.checkpoint(look).material)).toBe(true);
});
