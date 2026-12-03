import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import {
  CATALOG,
  createStudyLook,
  kitFrom,
  pickupLook,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { CREATIVE_CATALOG } from '../packages/domain/src/creative-catalog';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimeline } from '../packages/paint-engine/src/film';
import {
  buildMask,
  isMaskVersion,
  parseCanonicalOBJ,
  regionCode,
  regionGrid,
  type RegionMaskVersion,
} from '../packages/face-canonical/src/model';
import { kmCoefficients, kmLayer, kmOver } from '../packages/paint-engine/src/optics';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 128,
  mask = buildMask(face, size);
const masks = new Map<RegionMaskVersion, Uint8Array>([['p0-polygons-v1', mask]]);
const maskFor = (version: RegionMaskVersion) => {
  let found = masks.get(version);
  if (!found) {
    found = buildMask(face, size, version);
    masks.set(version, found);
  }
  return found;
};
const maskVersion = (look: MakeupLook) => {
  const version = look.atlas.regionMaskVersion;
  if (!isMaskVersion(version)) throw new Error(`Masque inconnu : ${version}.`);
  return version;
};
/** Un texel près du centre de la région, dans le masque réellement porté par le look. */
function inside(code: number, regionMask: Uint8Array) {
  let sx = 0,
    sy = 0,
    n = 0;
  for (let i = 0; i < regionMask.length; i++)
    if (regionMask[i] === code) {
      sx += i % size;
      sy += Math.floor(i / size);
      n++;
    }
  if (!n) throw new Error(`Région ${code} absente du masque de qualification des pigments.`);
  let best = 0,
    distance = Infinity;
  for (let i = 0; i < regionMask.length; i++)
    if (regionMask[i] === code) {
      const d = ((i % size) - sx / n) ** 2 + (Math.floor(i / size) - sy / n) ** 2;
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
  return { u: ((best % size) + 0.5) / size, v: 1 - (Math.floor(best / size) + 0.5) / size };
}
const BASE: [number, number, number] = [0.52, 0.4, 0.32];
const FIRST_CATALOG = [
  'blush-rose',
  'blush-peche',
  'blush-prune',
  'poudre-bronzante',
  'lipstick-carmin',
  'rouge-nude',
  'rouge-framboise',
  'rouge-brique-mat',
  'gloss-clear',
  'baume-transparent',
];
/** Light, covering products of the routine (makeup-routine-v1): the two-flux film departs further from alpha over skin. */
const LIGHT_COVERING = ['anticernes-clair', 'anticernes-peche', 'fard-ivoire', 'khol-beige'];
/** Atelier FX (lot 30) : néons très saturés, borne explicite de 10/255 comme LIGHT_COVERING pour les clairs couvrants. */
const NEON_FX = ['eyeliner-neon-uv', 'fard-neon-rose-uv'];
/** Catalogue principal et catalogue créatif de l'Atelier FX (makeup-catalog-fx-v1), mêmes contrôles de pigments. */
const PRODUCTS_ALL = { ...CATALOG, entries: [...CATALOG.entries, ...CREATIVE_CATALOG.entries] };

function study(ids: string[], strokes: [layerId: string, u: number, v: number][]) {
  const look = pickupLook(createStudyLook(kitFrom(PRODUCTS_ALL, ids)));
  strokes.forEach(([layerId, u, v], n) =>
    look.strokes.push({
      id: `pigment-${n}`,
      layerId,
      mode: 'deposit',
      radiusUV: 0.03,
      load: 0.65,
      seed: 41 + n,
      applicator: 'soft-brush',
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v1', flow: 1 },
      samples: [0, 1, 2, 3].map(i => ({
        uv: { u: u + i * 0.006, v },
        pressure: 0.8,
        angleRad: 0,
        tMs: i * 30,
        simulationTick: 0,
      })),
    } satisfies BrushStroke),
  );
  const version = maskVersion(look);
  const atlas = new PaintAtlas(size, maskFor(version), (region, resolution) =>
    regionGrid(face, version, region, resolution),
  );
  atlas.configureSimulation(look);
  replayFilmTimeline(look, atlas);
  return { look, atlas };
}
const maxDifference = (a: Uint8Array, b: Uint8Array) =>
  a.reduce((max, value, i) => (i % 4 === 3 ? max : Math.max(max, Math.abs(value - b[i]!))), 0);
const reorder = (look: MakeupLook) => ({
  ...look,
  layers: look.layers.map(layer => ({ ...layer, order: look.layers.length - layer.order })),
});

describe('pigment-km-v1 : composition Kubelka-Munk des pigments', () => {
  it('respecte les limites du modèle à deux flux', () => {
    expect(kmLayer(0, 0)).toEqual({ reflectance: 0, transmittance: 1 });
    expect(kmLayer(0.7, 0).transmittance).toBeCloseTo(Math.exp(-0.7), 12);
    const lossless = kmLayer(0, 2);
    expect(lossless.reflectance + lossless.transmittance).toBeCloseTo(1, 12);
    for (const [k, s] of [
      [0.2, 0.3],
      [2, 0.1],
      [0.01, 5],
      [30, 30],
    ]) {
      const { reflectance, transmittance } = kmLayer(k!, s!);
      expect(reflectance + transmittance).toBeLessThan(1);
      expect(reflectance).toBeGreaterThanOrEqual(0);
      expect(transmittance).toBeGreaterThan(0);
    }
    const thick = kmOver(0.36 * 50, 0.5 * 50, 0.9),
      ratio = 0.36 / 0.5;
    expect(thick).toBeCloseTo(1 + ratio - Math.sqrt(ratio * ratio + 2 * ratio), 6);
  });

  it('donne à chaque produit sa teinte en masse et rien au gloss', () => {
    for (const { product } of PRODUCTS_ALL.entries) {
      const { absorption, scattering } = kmCoefficients(product);
      if (product.family === 'gloss') {
        expect([...absorption, ...scattering].every(value => value === 0)).toBe(true);
        continue;
      }
      absorption.forEach((k, c) =>
        expect(kmOver(k * 60, scattering[c]! * 60, 0.5)).toBeCloseTo(product.parameters.opticalTintLinear[c]!, 3),
      );
      expect(kmCoefficients(product)).toEqual({ absorption, scattering });
    }
  });

  describe('aspect historique d’un produit seul', () => {
    const measured: Record<string, number> = {};
    afterAll(() => console.info('pigment-km-v1, produit seul contre alpha (/255) :', JSON.stringify(measured)));
    // Les revêtements de fibres n’emploient pas la composition de pigments sur la peau.
    // Un cas par produit conserve la limite de temps par mesure quand le catalogue grandit.
    it.each(
      PRODUCTS_ALL.entries
        .filter(entry => entry.product.family !== 'gloss' && !entry.product.surfaceCosmetic)
        .map(entry => entry.product),
    )('$id', product => {
      const region = product.allowedRegions[0]!,
        version = maskVersion(createStudyLook([product]));
      const { u, v } = inside(regionCode(region), maskFor(version)),
        radius = region.endsWith('Eyelid') ? 0.004 : 0.01;
      const { look, atlas } = study(
        [product.id],
        [
          [`${product.id}-${region}`, u - radius, v],
          [`${product.id}-${region}`, u, v],
        ],
      );
      const alpha = atlas.compose(look, BASE, undefined, false, 'alpha').color.slice(),
        km = atlas.compose(look, BASE, undefined, false, 'pigment-km-v1').color;
      measured[product.id] = maxDifference(alpha, km);
      // Les bornes historiques restent 3/255, puis 4/255 ou 7/255 pour LIGHT_COVERING.
      expect(measured[product.id], product.id).toBeLessThanOrEqual(
        FIRST_CATALOG.includes(product.id)
          ? 3
          : LIGHT_COVERING.includes(product.id)
            ? 7
            : NEON_FX.includes(product.id)
              ? 10
              : 4,
      );
    });
  });

  it('mélange deux produits sur la même joue, sans dépendre de l’ordre des calques', () => {
    const { look, atlas } = study(
      ['blush-peche', 'blush-prune'],
      [
        ['blush-peche-leftCheek', 0.7, 0.48],
        ['blush-prune-leftCheek', 0.7, 0.48],
      ],
    );
    const km = atlas.compose(look, BASE, undefined, false, 'pigment-km-v1').color.slice();
    expect(maxDifference(km, atlas.compose(reorder(look), BASE, undefined, false, 'pigment-km-v1').color)).toBe(0);
    const alpha = atlas.compose(look, BASE, undefined, false, 'alpha').color.slice();
    expect(maxDifference(alpha, atlas.compose(reorder(look), BASE, undefined, false, 'alpha').color)).toBeGreaterThan(
      10,
    );
    expect(maxDifference(alpha, km)).toBeGreaterThanOrEqual(5);
  });

  it('transmet à la peau les pores comblés, la poudre et la couverture', () => {
    const { look, atlas } = study(
      ['blush-rose', 'lipstick-carmin', 'gloss-clear'],
      [
        ['blush-rose-leftCheek', 0.7, 0.48],
        ['lipstick-carmin-upperLip', 0.46, 0.335],
        ['gloss-clear-lowerLip', 0.48, 0.28],
      ],
    );
    const { color, surface, transmit } = atlas.compose(look, BASE, BASE, true, 'pigment-km-v1');
    const at = (u: number, v: number) => Math.floor((1 - v) * size) * size + Math.floor(u * size);
    const cheek = at(0.71, 0.48),
      lip = at(0.47, 0.335),
      gloss = at(0.49, 0.28),
      outside = mask.findIndex(code => code === 0);
    expect(transmit[cheek * 4 + 3]).toBeGreaterThan(100);
    expect(surface[cheek * 4 + 3]).toBe(0);
    expect(color[cheek * 4 + 3]).toBeGreaterThan(50);
    expect(surface[lip * 4 + 3]).toBeGreaterThan(100);
    expect(transmit[lip * 4 + 3]).toBe(0);
    expect(color[lip * 4 + 3]).toBeGreaterThan(50);
    expect(surface[gloss * 4 + 3]).toBeGreaterThan(100);
    expect(color[gloss * 4 + 3]).toBe(0);
    expect([surface[outside * 4 + 3], transmit[outside * 4 + 3], color[outside * 4 + 3]]).toEqual([0, 0, 0]);
  });

  it('compose la même couleur en superposition sur la peau native', () => {
    const { look, atlas } = study(
      ['blush-rose', 'poudre-bronzante', 'rouge-nude', 'lipstick-carmin', 'gloss-clear'],
      [
        ['blush-rose-leftCheek', 0.7, 0.48],
        ['poudre-bronzante-leftCheek', 0.71, 0.48],
        ['rouge-nude-upperLip', 0.46, 0.335],
        ['lipstick-carmin-upperLip', 0.47, 0.335],
        ['gloss-clear-upperLip', 0.47, 0.335],
      ],
    );
    for (const model of ['alpha', 'pigment-km-v1'] as const) {
      const direct = atlas.compose(look, BASE, BASE, false, model).color.slice(),
        overlay = atlas.compose(look, BASE, BASE, true, model);
      let error = 0;
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        for (let c = 0; c < 3; c++) {
          const offset = overlay.color[i * 4 + c]! / 255,
            transmittance = overlay.transmit[i * 4 + c]! / 255,
            skin = BASE[c]!;
          const value = offset + (transmittance * skin) / (1 - (model === 'pigment-km-v1' ? offset * skin : 0));
          error = Math.max(error, Math.abs(Math.round(Math.min(1, value) * 255) - direct[i * 4 + c]!));
        }
      }
      expect(error, model).toBeLessThanOrEqual(3);
    }
  });
});
