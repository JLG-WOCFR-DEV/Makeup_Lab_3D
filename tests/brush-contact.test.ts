import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, contactLook, createStudyLook, kitFrom, setLookFlow, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { BRUSH_CONTACTS, contactWeight, type ContactBrush } from '../packages/domain/src/brush-contact';
import { FACE_SUBZONES, subzoneAt } from '../packages/domain/src/face-subzones';
import { buildMask, parseCanonicalOBJ, REGION_IDS, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { subzoneCells } from '../packages/paint-engine/src/contact';
import { strokeStamps } from '../packages/paint-engine/src/stamps';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { encodeProject, decodeProject, sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 256,
  mask = buildMask(face, size, 'p1-regions-v2');
const grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
  regionGrid(face, 'p1-regions-v2', region, resolution);
const makeLook = () => contactLook(setLookFlow(createStudyLook(kitFrom(CATALOG, ['fond-teint-clair'])), false));
const stroke = (layerId: string, brush: ContactBrush, target = 'all'): BrushStroke => ({
  id: `test-${brush}`,
  layerId,
  mode: 'deposit',
  applicator: 'soft-brush',
  radiusUV: 0.09,
  load: 0.65,
  seed: 41,
  contact: { model: 'brush-contact-v1', brush, target },
  material: { model: 'surface-film-v1' },
  transfer: { model: 'finite-brush-v1', flow: 1 },
  samples: [{ uv: { u: 0.5, v: 0.8 }, pressure: 0.7, angleRad: 0.35, tMs: 0, simulationTick: 0 }],
});

describe('brush-contact-v1 / face-subzones-v1', () => {
  it('rasterise les 23 zones exactement comme le pointage, sans traverser yeux ou lèvres', () => {
    const cells = subzoneCells({ resolution: size, x0: 0, y0: 0, width: size, height: size, mask });
    let mismatches = 0;
    for (const zone of FACE_SUBZONES) {
      let count = 0;
      for (let i = 0; i < cells.length; i++) {
        const got = !!(cells[i]! & zone.bit),
          region = REGION_IDS[mask[i]! - 1];
        const expected =
          !!region &&
          subzoneAt({ u: ((i % size) + 0.5) / size, v: 1 - (Math.floor(i / size) + 0.5) / size }, zone.id, region);
        if (got !== expected) mismatches++;
        if (got) count++;
      }
      expect(count, zone.id).toBeGreaterThan(4);
    }
    expect(mismatches).toBe(0);
  });
  it('a douze distributions différentes, orientables, bornées et des touches espacées pour l’éponge', () => {
    const signatures = new Set<string>();
    for (const brush of Object.keys(BRUSH_CONTACTS) as ContactBrush[]) {
      const values: number[] = [];
      let rotationError = 0;
      for (let y = -20; y <= 20; y++)
        for (let x = -20; x <= 20; x++) {
          const a = contactWeight(brush, x / 20, y / 20),
            b = contactWeight(brush, -y / 20, x / 20, Math.PI / 2);
          values.push(Math.round(a * 10000));
          rotationError = Math.max(rotationError, Math.abs(a - b));
        }
      expect(values.every(value => value >= 0 && value <= 10000)).toBe(true);
      expect(rotationError).toBeLessThan(1e-7);
      signatures.add(values.join());
    }
    expect(signatures.size).toBe(12);
    const s = stroke('layer', 'sponge');
    s.samples.push({ ...s.samples[0]!, uv: { u: 0.8, v: 0.8 }, tMs: 400 });
    expect(strokeStamps(s.samples, s.radiusUV, s.contact).length).toBeLessThan(
      strokeStamps(s.samples, s.radiusUV).length / 3,
    );
  });
  it('borne dépôt, gomme et prélèvement par le même masque de sous-zone', () => {
    const look = makeLook(),
      layer = look.layers.find(layer => layer.region === 'faceSkin')!,
      product = look.products[0]!;
    const atlas = new PaintAtlas(size, mask, grids);
    atlas.configureSimulation(look);
    const s = stroke(layer.id, 'kabuki', 'forehead');
    s.radiusUV = 0.12;
    s.samples[0]!.uv.v = 0.7;
    atlas.applyStroke(s, product, layer);
    const grid = atlas.gridOf(layer.id),
      zones = subzoneCells(grid),
      bit = FACE_SUBZONES[0]!.bit;
    const material = atlas.materialFields.get(layer.id)!;
    let mass = 0,
      outside = 0;
    for (let i = 0; i < zones.length; i++) {
      mass += material[i * 4]!;
      if (!(zones[i]! & bit)) outside += material[i * 4]!;
    }
    expect(mass).toBeGreaterThan(0);
    expect(outside).toBe(0);
    // Outside target already painted: eraser and pickup must leave those bits untouched.
    material.fill(0.2);
    const before = material.slice();
    for (const mode of ['erase', 'smudge'] as const) {
      atlas.applyStroke(
        {
          ...s,
          mode,
          transfer: undefined,
          ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
        },
        product,
        layer,
      );
      let changedOutside = 0,
        changedInside = 0;
      for (let i = 0; i < zones.length; i++)
        if (before[i * 4] !== material[i * 4]) {
          if (zones[i]! & bit) changedInside++;
          else changedOutside++;
        }
      expect(changedInside).toBeGreaterThan(0);
      expect(changedOutside).toBe(0);
    }
  });
  it('préserve les champs historiques et la densité lors du passage en v0.8', () => {
    for (const old of [createStudyLook(), createStudyLook(kitFrom(CATALOG, ['fond-teint-clair']))]) {
      const v2 = old.atlas.regionMaskVersion === 'p1-regions-v2',
        usedMask = v2 ? mask : buildMask(face, size);
      const layer = old.layers[0]!,
        s = stroke(layer.id, 'powder');
      delete s.contact;
      s.samples[0]!.uv = { u: 0.73, v: 0.48 };
      old.strokes.push(s);
      const a = new PaintAtlas(size, usedMask, grids),
        b = new PaintAtlas(size, usedMask, grids);
      a.replay(old);
      const upgraded = parseLook(JSON.stringify(contactLook(old)));
      b.replay(upgraded);
      const before = a.checkpoint(old),
        after = b.checkpoint(upgraded);
      expect(after.layout).toEqual(before.layout);
      expect(sameBits(before.material, after.material)).toBe(true);
      expect(JSON.stringify(upgraded.strokes)).toBe(JSON.stringify(old.strokes));
    }
  });
  it('débite la quantité réellement déposée et conserve le bilan pendant le prélèvement', () => {
    for (const brush of Object.keys(BRUSH_CONTACTS) as ContactBrush[]) {
      const look = makeLook(),
        layer = look.layers.find(layer => layer.region === 'faceSkin')!,
        product = look.products[0]!;
      const atlas = new PaintAtlas(size, mask, grids);
      atlas.configureSimulation(look);
      const s = stroke(layer.id, brush, 'forehead');
      atlas.applyStroke(s, product, layer);
      const g = atlas.gridOf(layer.id),
        field = atlas.materialFields.get(layer.id)!;
      let deposited = 0;
      for (let i = 0; i < field.length; i += 4) deposited += field[i]! + field[i + 1]! + field[i + 2]!;
      expect(deposited / g.resolution ** 2, brush).toBeCloseTo(atlas.lastTransfer!.transferred, 10);
      const balance = () =>
        Object.values(atlas.materialTotals()).reduce((a, b) => a + b, 0) +
        atlas.tool(product.id).reduce((a, b) => a + b, 0);
      const before = balance();
      atlas.applyStroke(
        { ...s, mode: 'smudge', transfer: undefined, pickup: { model: 'brush-pickup-v1' } },
        product,
        layer,
      );
      expect(balance(), brush).toBeCloseTo(before, 10);
    }
  });
  it('valide les contacts et invalide le cache si forme, cible ou angle changent', () => {
    const look = makeLook();
    look.strokes.push(stroke(look.layers[0]!.id, 'angled'));
    expect(parseLook(JSON.stringify(look)).schemaVersion).toBe('0.8.0');
    const key = boundaryKeys(look).at(-1);
    for (const patch of [{ brush: 'fan' }, { target: 'forehead' }]) {
      const copy = structuredClone(look);
      Object.assign(copy.strokes[0]!.contact!, patch);
      expect(boundaryKeys(copy).at(-1)).not.toBe(key);
    }
    const angle = structuredClone(look);
    angle.strokes[0]!.samples[0]!.angleRad += 0.1;
    expect(boundaryKeys(angle).at(-1)).not.toBe(key);
    for (const patch of [
      { schemaVersion: '0.7.0' },
      { strokes: [{ ...look.strokes[0], contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' } }] },
      { strokes: [{ ...look.strokes[0], contact: { model: 'brush-contact-v1', brush: 'fan', target: 'neck' } }] },
    ])
      expect(() => parseLook(JSON.stringify({ ...look, ...patch }))).toThrow();
  });
  it('rejoue les contacts par tranches avec les mêmes bits', async () => {
    const look = makeLook(),
      layer = look.layers.find(layer => layer.region === 'faceSkin')!;
    const s = stroke(layer.id, 'fan', 'forehead');
    s.samples.push({ ...s.samples[0]!, uv: { u: 0.6, v: 0.8 }, tMs: 300 });
    look.strokes.push(s);
    const a = new PaintAtlas(size, mask, grids),
      b = new PaintAtlas(size, mask, grids);
    a.replay(look);
    b.configureSimulation(look);
    await replayFilmTimelineAsync(look, b, async () => {});
    expect(sameBits(a.checkpoint(look).material, b.checkpoint(look).material)).toBe(true);
  });
  it('enregistre et relit un projet .makeup v0.8 sans changer les champs', async () => {
    const look = contactLook(createStudyLook()),
      largeMask = buildMask(face, 1024),
      atlas = new PaintAtlas(1024, largeMask);
    const s = stroke(look.layers[0]!.id, 'angled', 'leftCheekbone');
    s.samples[0]!.uv = { u: 0.73, v: 0.48 };
    look.strokes.push(s);
    atlas.replay(look);
    const checkpoint = atlas.checkpoint(look),
      maskSha256 = await sha256(largeMask);
    const result = await decodeProject(await encodeProject({ look, checkpoint, maskSha256 }));
    expect(result.look).toEqual(look);
    expect(sameBits(result.checkpoint.material, checkpoint.material)).toBe(true);
  });
});
