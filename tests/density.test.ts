import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  createStudyLook,
  kitFrom,
  regionsLook,
  createFlowLook,
  type BrushStroke,
  type DensityLook,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, landmarkUV, parseCanonicalOBJ, regionCode, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildPaintLayout, cellMask } from '../packages/paint-engine/src/layout';
import { atlasMasks } from '../packages/paint-engine/src/density';
import {
  replayFilmTimeline,
  replayFilmTimelineAsync,
  sumMaterial,
  sumMaterialTiles,
  sumScalarTiles,
} from '../packages/paint-engine/src/film';
import { toolAmount } from '../packages/paint-engine/src/pickup';
import { ReplayCheckpointCache, replaySuffix } from '../packages/paint-engine/src/replay-cache';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const size = 256,
  mask = buildMask(face, size, 'p1-regions-v2');
const grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
  regionGrid(face, 'p1-regions-v2', region, resolution);
const atlasFor = () => new PaintAtlas(size, mask, grids);
const centroid = (ids: number[]) =>
  ids
    .map(id => landmarkUV(face, id))
    .reduce((a, p) => ({ u: a.u + p.u / ids.length, v: a.v + p.v / ids.length }), { u: 0, v: 0 });
const LID = centroid([159, 158, 52, 65]),
  CHEEK = centroid([117, 101, 205, 187, 147, 123]),
  FOREHEAD = landmarkUV(face, 151);
const sameBits = (a: Float32Array, b: Float32Array) =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
let id = 0;
function stroke(
  layerId: string,
  at: { u: number; v: number },
  mode: BrushStroke['mode'],
  tick: number,
  length = 6,
): BrushStroke {
  return {
    id: `density-${id++}`,
    layerId,
    mode,
    radiusUV: mode === 'smudge' ? 0.012 : 0.01,
    load: 0.65,
    seed: 41,
    applicator: 'soft-brush',
    material: { model: 'surface-film-v1' },
    ...(mode === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } } : {}),
    ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
    samples: Array.from({ length }, (_, i) => ({
      uv: { u: at.u + (i - length / 2) * 0.002, v: at.v },
      pressure: 0.7,
      angleRad: 0,
      tMs: i * 30,
      simulationTick: tick + i,
    })),
  };
}
const total = (atlas: PaintAtlas) => {
  const t = atlas.materialTotals();
  return t.pigment + t.binder + t.vehicle + t.released;
};

describe('atlas-density-v1 : atlas adaptatif', () => {
  it('donne à chaque région sa résolution et son masque propre', () => {
    const look = createStudyLook(
      kitFrom(CATALOG, ['fond-teint-caramel', 'fard-bronze', 'lipstick-carmin', 'blush-rose']),
    ) as DensityLook;
    const masks = atlasMasks(look, size, mask, grids),
      layout = buildPaintLayout(size, mask, look.layers, masks.density);
    const resolution = (region: string) => layout.tiles.find((_, i) => look.layers[i]!.region === region)!.resolution;
    expect([
      resolution('rightEyelid'),
      resolution('upperLip'),
      resolution('faceSkin'),
      resolution('rightCheek'),
    ]).toEqual([512, 512, 128, undefined]);
    const cells = cellMask(layout, masks);
    for (const tile of layout.tiles) {
      let inside = 0;
      for (let i = 0; i < tile.width * tile.height; i++) if (cells[tile.offset + i] === tile.regionCode) inside++;
      expect(inside, tile.id).toBeGreaterThan(0);
    }
    // Face skin at half density: four times fewer cells than on the uniform v2 atlas.
    const uniform = buildPaintLayout(
      size,
      mask,
      regionsLook(createFlowLook(kitFrom(CATALOG, ['fond-teint-caramel']))).layers,
    );
    const skin = (l: typeof layout, layers: MakeupLook['layers']) =>
      l.tiles.filter((_, i) => layers[i]!.region === 'faceSkin').reduce((n, t) => n + t.width * t.height, 0);
    expect(skin(layout, look.layers) * 3.5).toBeLessThan(
      skin(uniform, regionsLook(createFlowLook(kitFrom(CATALOG, ['fond-teint-caramel']))).layers),
    );
  });

  it('transfère le même budget de pinceau, quelle que soit la densité', () => {
    const dense = createStudyLook(kitFrom(CATALOG, ['fard-bronze'])) as DensityLook,
      uniform = regionsLook(createFlowLook(kitFrom(CATALOG, ['fard-bronze'])));
    for (const look of [dense, uniform]) {
      look.strokes.push(stroke('fard-bronze-rightEyelid', LID, 'deposit', 0));
      look.simulation.tick = 10;
    }
    const a = atlasFor(),
      b = atlasFor();
    a.configureSimulation(dense);
    replayFilmTimeline(dense, a);
    b.configureSimulation(uniform);
    replayFilmTimeline(uniform, b);
    expect(a.lastTransfer!.transferred).toBeGreaterThan(0);
    expect(a.lastTransfer!.transferred / b.lastTransfer!.transferred).toBeCloseTo(1, 1);
    expect(total(a) / total(b)).toBeCloseTo(1, 1);
    expect(a.gridOf('fard-bronze-rightEyelid').resolution).toBe(512);
    expect(b.gridOf('fard-bronze-rightEyelid').resolution).toBe(256);
  });

  it('conserve la matière quand l’estompeur passe d’une joue (256) à une paupière (512)', () => {
    const look = createStudyLook(kitFrom(CATALOG, ['highlighter-champagne'])) as DensityLook;
    look.strokes.push(stroke('highlighter-champagne-rightCheek', CHEEK, 'deposit', 0, 8));
    look.simulation.tick = 10;
    const before = atlasFor();
    before.configureSimulation(look);
    replayFilmTimeline(look, before);
    const initial = total(before);
    look.strokes.push(
      stroke('highlighter-champagne-rightCheek', CHEEK, 'smudge', 20, 8),
      stroke('highlighter-champagne-rightEyelid', LID, 'smudge', 40, 8),
    );
    look.simulation.tick = 60;
    const atlas = atlasFor();
    atlas.configureSimulation(look);
    replayFilmTimeline(parseLook(JSON.stringify(look)), atlas);
    const tool = atlas.tool('highlighter-champagne');
    expect(atlas.mass('highlighter-champagne-rightEyelid')).toBeGreaterThan(0);
    // Face fields plus the material carried by the tool: nothing is created or lost between densities.
    expect(total(atlas) + toolAmount(tool)).toBeCloseTo(initial, 9);
  });

  it('étale un gloss sur la lèvre dense en conservant le bilan', () => {
    const look = createStudyLook(kitFrom(CATALOG, ['gloss-clear', 'fard-taupe'])) as DensityLook;
    look.strokes.push(stroke('gloss-clear-lowerLip', centroid([17, 14, 84, 314]), 'deposit', 0));
    look.simulation.tick = 10;
    const atlas = atlasFor();
    atlas.configureSimulation(look);
    replayFilmTimeline(look, atlas);
    const start = total(atlas);
    atlas.advanceToTick(310);
    expect(total(atlas)).toBeCloseTo(start, 10);
  });

  it('rejoue, sauvegarde et reprend au bit près', async () => {
    const look = createStudyLook(kitFrom(CATALOG, ['fond-teint-caramel', 'fard-prune', 'blush-rose'])) as DensityLook;
    look.strokes.push(
      stroke('fond-teint-caramel-faceSkin', FOREHEAD, 'deposit', 0),
      stroke('fard-prune-leftEyelid', centroid([386, 385, 282, 295]), 'deposit', 10),
      stroke('blush-rose-rightCheek', CHEEK, 'deposit', 20),
      stroke('fard-prune-leftEyelid', centroid([386, 385, 282, 295]), 'smudge', 30),
    );
    look.simulation.tick = 120;
    const full = atlasFor();
    full.configureSimulation(look);
    await replayFilmTimelineAsync(look, full, async () => {});
    const reference = full.checkpoint(look);
    const restored = atlasFor();
    restored.restoreCheckpoint(look, reference);
    const again = restored.checkpoint(look);
    expect(sameBits(again.material, reference.material) && sameBits(again.scalar, reference.scalar)).toBe(true);
    // Undo/redo cache: resume at a boundary and land on the same bits.
    const cache = new ReplayCheckpointCache(64 * 2 ** 20, 1);
    const seed = atlasFor();
    await replaySuffix(
      look,
      cache,
      cache.nearest(look),
      seed,
      prefix => seed.checkpoint(prefix),
      async () => {},
    );
    const start = cache.nearest(look),
      resumed = atlasFor();
    expect(start.entry!.boundary).toBe(look.strokes.length);
    const shorter = { ...look, strokes: look.strokes.slice(0, 3) } as DensityLook,
      from = cache.nearest(shorter);
    expect(from.entry!.boundary).toBe(3);
    resumed.restoreCheckpoint(from.prefix!, from.entry!.checkpoint);
    await replaySuffix(
      look,
      cache,
      from,
      resumed,
      prefix => resumed.checkpoint(prefix),
      async () => {},
    );
    expect(sameBits(resumed.checkpoint(look).material, reference.material)).toBe(true);
  });

  it('intègre les diagnostics d’une disposition GPU à la résolution de chaque tuile', () => {
    const look = createStudyLook(
      kitFrom(CATALOG, ['fond-teint-caramel', 'fard-prune', 'lipstick-carmin', 'blush-rose']),
    ) as DensityLook;
    look.strokes.push(
      stroke('fond-teint-caramel-faceSkin', FOREHEAD, 'deposit', 0),
      stroke('fard-prune-rightEyelid', LID, 'deposit', 10),
      stroke('lipstick-carmin-upperLip', centroid([0, 37, 267, 13]), 'deposit', 20),
      stroke('blush-rose-rightCheek', CHEEK, 'deposit', 30),
    );
    look.simulation.tick = 60;
    const atlas = atlasFor();
    atlas.configureSimulation(look);
    replayFilmTimeline(look, atlas);
    const { layout, scalar, material } = atlas.checkpoint(look),
      cpu = atlas.materialTotals(),
      gpu = sumMaterialTiles(material, layout);
    expect(new Set(layout.tiles.map(tile => tile.resolution ?? size))).toEqual(new Set([128, 256, 512]));
    for (const key of ['pigment', 'binder', 'vehicle', 'released'] as const)
      expect(gpu[key] / cpu[key], key).toBeCloseTo(1, 10);
    expect((sumScalarTiles(scalar, layout) + gpu.pigment + gpu.binder + gpu.vehicle) / atlas.mass()).toBeCloseTo(1, 10);
    // The whole-buffer division by the atlas area (B2 of the 28 October review) misses this mixed study.
    expect(Math.abs(sumMaterial(material, size).pigment / cpu.pigment - 1)).toBeGreaterThan(0.01);
  });

  it('garde l’arithmétique historique des diagnostics sur une disposition uniforme', () => {
    const look = regionsLook(createFlowLook(kitFrom(CATALOG, ['fard-bronze', 'blush-rose'])));
    look.strokes.push(
      stroke('fard-bronze-rightEyelid', LID, 'deposit', 0),
      stroke('blush-rose-rightCheek', CHEEK, 'deposit', 10),
    );
    look.simulation.tick = 30;
    const atlas = atlasFor();
    atlas.configureSimulation(look);
    replayFilmTimeline(look, atlas);
    const { layout, scalar, material } = atlas.checkpoint(look);
    expect(layout.tiles.every(tile => tile.resolution === undefined)).toBe(true);
    expect(sumMaterialTiles(material, layout)).toStrictEqual(sumMaterial(material, size));
    let total = 0;
    for (const value of scalar) total += value;
    expect(Object.is(sumScalarTiles(scalar, layout), total / (size * size))).toBe(true);
  });

  it('compose les calques denses dans l’atlas d’affichage', () => {
    const look = createStudyLook(kitFrom(CATALOG, ['fard-prune'])) as DensityLook;
    look.strokes.push(stroke('fard-prune-rightEyelid', LID, 'deposit', 0, 10));
    look.simulation.tick = 10;
    const atlas = atlasFor();
    atlas.configureSimulation(look);
    replayFilmTimeline(look, atlas);
    const painted = atlas.compose(look, undefined, undefined, false, 'pigment-km-v1').color.slice(),
      bare = atlas.compose({ ...look, layers: [] }).color;
    let changed = 0;
    for (let i = 0; i < size * size; i++)
      if (mask[i] === regionCode('rightEyelid') && painted[i * 4] !== bare[i * 4]) changed++;
    expect(changed).toBeGreaterThan(20);
  });
});
