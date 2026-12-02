import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  MAX_SKIN_PRODUCTS,
  PRODUCTS,
  createLook,
  createPickupLook,
  createStudyLook,
  kitFrom,
  parseCatalog,
  pickupLook,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimeline } from '../packages/paint-engine/src/film';
import {
  buildMask,
  parseCanonicalOBJ,
  regionCode,
  regionGrid,
  type RegionMaskVersion,
} from '../packages/face-canonical/src/model';
import { isDefaultKit, productKind, productSwatch } from '../apps/web-studio/src/kit';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 128;
/** Texel of a region nearest its centroid, as canonical UV. */
function inside(code: number, mask: Uint8Array) {
  let sx = 0,
    sy = 0,
    n = 0;
  for (let i = 0; i < mask.length; i++)
    if (mask[i] === code) {
      sx += i % size;
      sy += Math.floor(i / size);
      n++;
    }
  let best = 0,
    distance = Infinity;
  for (let i = 0; i < mask.length; i++)
    if (mask[i] === code) {
      const d = ((i % size) - sx / n) ** 2 + (Math.floor(i / size) - sy / n) ** 2;
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
  return { u: ((best % size) + 0.5) / size, v: 1 - (Math.floor(best / size) + 0.5) / size };
}
const raw = () => JSON.parse(readFileSync('packages/domain/catalog/makeup-catalog.v2.json', 'utf8'));

/** The three products hard-coded until 25 October 2026, byte for byte. */
const HISTORICAL =
  '[{"id":"blush-rose","label":"Blush · rose boisé","family":"powder","allowedRegions":["leftCheek","rightCheek"],"parameters":{"viscosity":0,"adhesion":0.65,"grain":0.35,"pigmentStrength":0.8,"spread":0.6,"wetness":0,"roughness":0.8,"specular":0.2,"opticalTintLinear":[0.48,0.07,0.11],"seed":41}},' +
  '{"id":"lipstick-carmin","label":"Rouge · carmin","family":"cream","allowedRegions":["upperLip","lowerLip"],"parameters":{"viscosity":0.8,"adhesion":0.9,"grain":0,"pigmentStrength":0.95,"spread":0.3,"wetness":0.3,"roughness":0.4,"specular":0.45,"opticalTintLinear":[0.38,0.018,0.035],"seed":92}},' +
  '{"id":"gloss-clear","label":"Gloss · transparent","family":"gloss","allowedRegions":["upperLip","lowerLip"],"parameters":{"viscosity":0.4,"adhesion":0.8,"grain":0,"pigmentStrength":0,"spread":0.5,"wetness":0.9,"roughness":0.12,"specular":0.9,"opticalTintLinear":[1,1,1],"seed":17}}]';

describe('makeup-catalog-v2 : produits en données', () => {
  it('garde la trousse par défaut et les calques historiques à l’octet près', () => {
    expect(JSON.stringify(PRODUCTS)).toBe(HISTORICAL);
    expect(createLook().layers.map(layer => [layer.id, layer.order])).toEqual([
      ['blush-rose-leftCheek', 0],
      ['blush-rose-rightCheek', 0],
      ['lipstick-carmin-upperLip', 1],
      ['lipstick-carmin-lowerLip', 1],
      ['gloss-clear-upperLip', 2],
      ['gloss-clear-lowerLip', 2],
    ]);
    expect(isDefaultKit(CATALOG.defaultKit)).toBe(true);
  });

  it('compose des études valides avec chaque produit, que les solveurs existants rejouent', () => {
    // Greedy kits of up to six products, within the face-skin limit.
    const kits: string[][] = [];
    const skinCount = (ids: string[]) =>
      ids.filter(id =>
        CATALOG.entries.find(entry => entry.product.id === id)!.product.allowedRegions.includes('faceSkin'),
      ).length;
    for (const { product } of CATALOG.entries) {
      const skin = product.allowedRegions.includes('faceSkin');
      const kit = kits.find(ids => ids.length < CATALOG.kitLimit && !(skin && skinCount(ids) >= MAX_SKIN_PRODUCTS));
      if (kit) kit.push(product.id);
      else kits.push([product.id]);
    }
    for (const kit of kits) {
      const look = pickupLook(createStudyLook(kitFrom(CATALOG, kit)));
      const version = look.atlas.regionMaskVersion as RegionMaskVersion,
        mask = buildMask(face, size, version);
      for (const layer of look.layers) {
        const product = look.products.find(product => product.id === layer.productId)!,
          { u, v } = inside(regionCode(layer.region), mask);
        const stroke: BrushStroke = {
          id: `catalog-${layer.id}`,
          layerId: layer.id,
          mode: 'deposit',
          radiusUV: 0.02,
          load: 0.65,
          seed: product.parameters.seed,
          applicator: product.family === 'powder' ? 'soft-brush' : 'precision-tip',
          material: { model: 'surface-film-v1' },
          transfer: { model: 'finite-brush-v1', flow: 1 },
          samples: [0, 1, 2].map(i => ({
            uv: { u: u + (i - 1) * 0.004, v },
            pressure: 0.7,
            angleRad: 0,
            tMs: i * 30,
            simulationTick: 0,
          })),
        };
        look.strokes.push(stroke);
      }
      const parsed = parseLook(JSON.stringify(look));
      const atlas = new PaintAtlas(size, mask, (region, resolution) => regionGrid(face, version, region, resolution));
      atlas.configureSimulation(parsed);
      replayFilmTimeline(parsed, atlas);
      for (const layer of parsed.layers)
        expect(
          atlas.materialFields.get(layer.id)?.some(value => value > 0),
          layer.id,
        ).toBe(true);
    }
  });

  it('borne et contrôle les trousses', () => {
    expect(() => kitFrom(CATALOG, [])).toThrow('de 1 à 6');
    expect(() =>
      kitFrom(
        CATALOG,
        CATALOG.entries.slice(0, 7).map(entry => entry.product.id),
      ),
    ).toThrow('de 1 à 6');
    expect(() => kitFrom(CATALOG, ['blush-rose', 'blush-rose'])).toThrow('deux fois');
    expect(() => kitFrom(CATALOG, ['blush-inconnu'])).toThrow('absent');
    expect(() =>
      kitFrom(CATALOG, ['fond-teint-clair', 'fond-teint-dore', 'fond-teint-caramel', 'highlighter-champagne']),
    ).toThrow('zone teint');
    expect(kitFrom(CATALOG, ['fond-teint-clair', 'highlighter-champagne'])).toHaveLength(2);
    const kit = kitFrom(CATALOG, ['rouge-nude', 'blush-peche']);
    kit[0]!.label = 'modifié';
    expect(CATALOG.entries.find(entry => entry.product.id === 'rouge-nude')!.product.label).toBe('Rouge · nude rosé');
    expect(createLook(kit).layers.map(layer => layer.order)).toEqual([0, 0, 1, 1]);
  });

  it('refuse un catalogue incohérent avec les modèles de matière', () => {
    expect(() => parseCatalog(raw())).not.toThrow();
    const extra = raw();
    extra.entries[0].product.brand = 'X';
    expect(() => parseCatalog(extra)).toThrow('Catalogue invalide');
    const tinted = raw();
    tinted.entries.find(
      (entry: { product: { family: string } }) => entry.product.family === 'gloss',
    ).product.parameters.opticalTintLinear = [1, 0.6, 0.7];
    expect(() => parseCatalog(tinted)).toThrow('gloss teinté');
    const wet = raw();
    wet.entries[0].product.parameters.wetness = 0.2;
    expect(() => parseCatalog(wet)).toThrow('poudre humide');
    const twice = raw();
    twice.entries[1].product.id = twice.entries[0].product.id;
    expect(() => parseCatalog(twice)).toThrow('dupliqués');
    const forehead = raw();
    forehead.entries[0].product.allowedRegions = ['forehead'];
    expect(() => parseCatalog(forehead)).toThrow('Catalogue invalide');
  });

  it('laisse une étude enregistrée garder ses propres produits', () => {
    const look = createPickupLook();
    look.products[0]!.label = 'Blush d’une ancienne trousse';
    look.products[0]!.parameters.grain = 0.5;
    const parsed = parseLook(JSON.stringify(look));
    expect(parsed.products[0]!.parameters.grain).toBe(0.5);
    expect(productKind(parsed.products[0]!)).toBe('Blush poudre');
    expect(productSwatch(parsed.products[0]!)).toMatch(/^rgb\(\d+ \d+ \d+\)$/);
    expect(productSwatch(PRODUCTS[2]!)).toBeUndefined();
  });
});
