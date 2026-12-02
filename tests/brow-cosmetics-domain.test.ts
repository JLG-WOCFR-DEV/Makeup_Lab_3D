import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ATLAS,
  ATLAS_V2,
  ATLAS_V3,
  CATALOG,
  ROUTINE,
  browLook,
  contactLook,
  createStudyLook,
  densityLook,
  filmLook,
  kitFrom,
  parseCatalog,
  pickupLook,
  regionsLook,
  setLookFlow,
  type BrowLook,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { BRUSH_CONTACTS } from '../packages/domain/src/brush-contact';
import {
  MASK_VERSIONS,
  REGION_LANDMARKS,
  buildMask,
  landmarkUV,
  parseCanonicalOBJ,
  regionAt,
  regionClassifier,
  regionCode,
  regionGrid,
} from '../packages/face-canonical/src/model';
import {
  ATLAS_DENSITY_V1,
  ATLAS_DENSITY_V2,
  atlasMasks,
  densityResolution,
} from '../packages/paint-engine/src/density';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const makeLook = () =>
  createStudyLook(kitFrom(CATALOG, ['crayon-sourcils-brun-fonce', 'gel-sourcils-transparent'])) as BrowLook;
const grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
  regionGrid(face, 'p1-regions-v3', region, resolution);
const centre = (region: 'rightEyebrow' | 'leftEyebrow') => {
  const points = REGION_LANDMARKS[region]!.map(id => landmarkUV(face, id));
  return points.reduce((a, p) => ({ u: a.u + p.u / points.length, v: a.v + p.v / points.length }), { u: 0, v: 0 });
};
function gesture(layerId: string, gel = false): BrushStroke {
  return {
    id: `brow-${gel ? 'gel' : 'pencil'}`,
    layerId,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: gel ? 0.018 : 0.006,
    load: 0.65,
    seed: 4,
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    contact: { model: 'brush-contact-v1', brush: gel ? 'spoolie' : 'brow-pencil', target: 'all' },
    samples: [0, 1, 2].map(i => ({
      uv: { u: centre('rightEyebrow').u + i * 0.003, v: centre('rightEyebrow').v },
      pressure: 0.8,
      angleRad: 0.4,
      tMs: i * 30,
      simulationTick: 0,
    })),
  };
}

describe('brow-cosmetics-v1 : nouveau look, anatomie et produits', () => {
  it('réserve les deux sourcils à v3, sans changer les codes ni les autres régions', () => {
    const size = 256,
      old = buildMask(face, size, 'p1-regions-v2'),
      next = buildMask(face, size, 'p1-regions-v3');
    let bad = 0,
      right = 0,
      left = 0;
    for (let i = 0; i < old.length; i++) {
      if (next[i] === 8) right++;
      if (next[i] === 9) left++;
      if (next[i] !== old[i] && (old[i] !== 7 || (next[i] !== 8 && next[i] !== 9))) bad++;
    }
    expect(bad).toBe(0);
    expect(right).toBeGreaterThan(200);
    expect(Math.abs(right - left) / right).toBeLessThan(0.02);
    expect([regionCode('rightEyebrow'), regionCode('leftEyebrow')]).toEqual([8, 9]);
    for (const side of ['rightEyebrow', 'leftEyebrow'] as const) {
      expect(regionAt(face, centre(side), 'p1-regions-v3')).toBe(side);
      expect(regionAt(face, centre(side), 'p1-regions-v2')).toBe('faceSkin');
      expect(regionAt(face, centre(side))).toBeNull();
    }
  });

  it('classe les cellules comme le point par point et garde des grilles fines bornées', () => {
    const size = 128,
      mask = buildMask(face, size, 'p1-regions-v3'),
      classify = regionClassifier(face, 'p1-regions-v3'),
      reference = new Uint8Array(size * size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const region = classify({ u: (x + 0.5) / size, v: 1 - (y + 0.5) / size });
        if (region) reference[y * size + x] = regionCode(region);
      }
    expect(sameBits(mask, reference)).toBe(true);
    const look = makeLook(),
      masks = atlasMasks(look, 1024, buildMask(face, 1024, 'p1-regions-v3'), grids);
    expect(masks.density!.resolutionOf('rightEyebrow')).toBe(2048);
    expect(densityResolution(look, 1024, 'faceSkin')).toBe(512);
    for (const region of MASK_VERSIONS['p1-regions-v2'].regions)
      expect(ATLAS_DENSITY_V2.scale[region as keyof typeof ATLAS_DENSITY_V2.scale]).toBe(
        ATLAS_DENSITY_V1.scale[region as keyof typeof ATLAS_DENSITY_V1.scale],
      );
    const fine = grids('rightEyebrow', 2048);
    expect(fine.width * fine.height).toBeLessThan(100_000);
    expect(() =>
      densityResolution(createStudyLook(kitFrom(CATALOG, ['fond-teint-clair'])), 1024, 'rightEyebrow'),
    ).toThrow('absente');
  });

  it('crée v0.9 seulement pour une nouvelle trousse sourcils et préserve ce format aux changements de modèle', () => {
    const look = makeLook();
    expect(look.atlas).toEqual(ATLAS_V3);
    expect(look.atlasDensity.model).toBe('atlas-density-v2');
    expect(parseLook(JSON.stringify(look))).toEqual(look);
    for (const next of [
      filmLook(look),
      pickupLook(look),
      regionsLook(look),
      densityLook(look),
      contactLook(look),
      setLookFlow(look, false),
    ])
      expect(next.schemaVersion).toBe('0.9.0');
    expect(createStudyLook().atlas).toEqual(ATLAS);
    expect(createStudyLook(kitFrom(CATALOG, ['fard-bronze'])).atlas).toEqual(ATLAS_V2);
    const old = createStudyLook();
    old.strokes.push(gesture(old.layers[0]!.id));
    expect(() => browLook(old)).toThrow('vide');
  });

  it('active quatre crayons et un gel transparent dans les étapes et garde les dix contacts historiques', () => {
    const brows = CATALOG.entries.filter(entry => entry.product.browCosmetic);
    expect(brows.filter(entry => entry.product.browCosmetic!.kind === 'pencil')).toHaveLength(4);
    expect(brows.filter(entry => entry.product.browCosmetic!.kind === 'gel')).toHaveLength(1);
    for (const id of ['crayon-sourcils', 'gel-sourcils'])
      expect(ROUTINE.steps.find(step => step.id === id)?.pending).toBeUndefined();
    expect(Object.keys(BRUSH_CONTACTS).slice(0, 10)).toEqual([
      'powder',
      'kabuki',
      'angled',
      'fan',
      'concealer',
      'shader',
      'blending',
      'liner',
      'lip',
      'sponge',
    ]);
  });

  it('refuse les sourcils dans les anciens formats et les couples modèle, famille, zone ou gel teinté incohérents', () => {
    const valid = makeLook();
    for (const version of ['0.5.0', '0.6.0', '0.7.0', '0.8.0'])
      expect(() => parseLook(JSON.stringify({ ...valid, schemaVersion: version }))).toThrow();
    const mutations = [
      (look: BrowLook) => {
        delete look.products[0]!.browCosmetic;
      },
      (look: BrowLook) => {
        look.products[0]!.family = 'powder';
      },
      (look: BrowLook) => {
        look.products[0]!.allowedRegions = ['faceSkin'];
      },
      (look: BrowLook) => {
        look.products[1]!.parameters.pigmentStrength = 0.5;
      },
      (look: BrowLook) => {
        look.products[1]!.parameters.opticalTintLinear = [1, 0.5, 0.5];
      },
    ];
    for (const mutate of mutations) {
      const look = structuredClone(valid);
      mutate(look);
      expect(() => parseLook(JSON.stringify(look))).toThrow();
    }
    const catalog = structuredClone(CATALOG);
    catalog.entries.find(entry => entry.product.browCosmetic?.kind === 'gel')!.product.allowedRegions = ['upperLip'];
    expect(() => parseCatalog(catalog)).toThrow('régions');
    const old = contactLook(createStudyLook());
    old.strokes.push(gesture(old.layers[0]!.id));
    expect(() => parseLook(JSON.stringify(old))).toThrow();
  });

  it('borne la peinture aux sourcils et conserve le rejeu, le cache et le projet .makeup bit pour bit', async () => {
    const look = setLookFlow(makeLook(), false),
      size = 1024,
      mask = buildMask(face, size, 'p1-regions-v3');
    look.strokes.push(gesture(look.layers[0]!.id), gesture(look.layers[2]!.id, true));
    const parsed = parseLook(JSON.stringify(look)),
      a = new PaintAtlas(size, mask, grids),
      b = new PaintAtlas(size, mask, grids);
    a.replay(parsed);
    b.configureSimulation(parsed);
    await replayFilmTimelineAsync(parsed, b, async () => {});
    const checkpoint = a.checkpoint(parsed);
    expect(sameBits(checkpoint.material, b.checkpoint(parsed).material)).toBe(true);
    for (const layer of look.layers) {
      const field = a.materialFields.get(layer.id),
        grid = a.gridOf(layer.id);
      let outside = 0,
        inside = 0;
      if (!field) {
        expect(layer.region).toBe('leftEyebrow');
        continue;
      }
      for (let i = 0; i < field.length; i += 4) {
        const amount = field[i]! + field[i + 1]! + field[i + 2]!;
        if (grid.mask[i / 4]) inside += amount;
        else outside += amount;
      }
      expect(outside).toBe(0);
      expect(inside > 0).toBe(layer.region === 'rightEyebrow');
    }
    const key = boundaryKeys(look).at(-1),
      changed = structuredClone(look);
    changed.products[0]!.parameters.opticalTintLinear[0] += 0.01;
    expect(boundaryKeys(changed).at(-1)).not.toBe(key);
    const oriented = structuredClone(look);
    oriented.strokes[0]!.samples[0]!.angleRad += 0.1;
    expect(boundaryKeys(oriented).at(-1)).not.toBe(key);
    const decoded = await decodeProject(
      await encodeProject({ look: parsed, checkpoint, maskSha256: await sha256(mask) }),
    );
    expect(decoded.look).toEqual(parsed);
    expect(sameBits(decoded.checkpoint.scalar, checkpoint.scalar)).toBe(true);
    expect(sameBits(decoded.checkpoint.material, checkpoint.material)).toBe(true);
    expect(sameBits(decoded.checkpoint.brush!.values, checkpoint.brush!.values)).toBe(true);
  });
});
