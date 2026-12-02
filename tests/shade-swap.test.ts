import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyShadeSwap,
  catalogEntry,
  createStudyLook,
  deferredLayersLook,
  hasPickup,
  lastActionIsShadeSwap,
  revertShadeSwap,
  shadeSwapEvent,
  shadeSwapLook,
  shadeSwapRefusal,
  skinApplicationProduct,
  withProductLayers,
  type BrushStroke,
  type CosmeticProduct,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { adaptCheckpoint, type PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { buildPaintLayout } from '../packages/paint-engine/src/layout';
import { atlasMasks } from '../packages/paint-engine/src/density';
import { ReplayCheckpointCache, boundaryKeys, replaySuffix } from '../packages/paint-engine/src/replay-cache';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { withoutLayerPaint } from '../apps/web-studio/src/layer-edits';
import { lookPrefix } from '../apps/web-studio/src/style-replay';
import { sameBits } from './same-bits';

/** shade-swap-v1 (MakeupLook v0.23) : remplacement rétroactif de la teinte d'un produit déjà posé. */
const regions = new RegionMasks(
  parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
);
const shade = (id: string) => skinApplicationProduct(catalogEntry(id)!.product);
const yieldWork = async () => {};

/** Étude v0.21 : un rouge, puis un blush déposé, estompé, nettoyé, et un second dépôt de blush. */
function study(blushId = 'blush-rose', extra: CosmeticProduct[] = []) {
  const lipstick = shade('lipstick-carmin'),
    blush = shade(blushId);
  let look = wideBrowsLook(deferredLayersLook(createStudyLook([lipstick, blush, ...extra]))) as MakeupLook;
  look = withProductLayers(withProductLayers(look, lipstick, ['lowerLip']), blush, ['rightCheek', 'leftCheek']);
  if (!hasPickup(look) || !('simulation' in look)) throw new Error('Fixture v0.21 attendue.');
  const layer = (product: CosmeticProduct, region: string) =>
    look.layers.find(entry => entry.productId === product.id && entry.region === region)!.id;
  const stroke = (
    id: string,
    layerId: string,
    mode: BrushStroke['mode'],
    tick: number,
    u: number,
    v: number,
  ): BrushStroke => ({
    id,
    layerId,
    mode,
    radiusUV: mode === 'smudge' ? 0.025 : 0.02,
    load: 0.65,
    seed: 41,
    applicator: 'soft-brush',
    material: { model: 'surface-film-v1' },
    ...(mode === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } } : {}),
    ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
    samples: [0, 1, 2].map(i => ({
      uv: { u: u + i * 0.012, v },
      pressure: 0.7,
      angleRad: 0,
      tMs: i * 40,
      simulationTick: tick + i,
    })),
  });
  const add = (value: BrushStroke) => {
    look.strokes.push(value);
    (look as { simulation: { tick: number } }).simulation.tick = value.samples.at(-1)!.simulationTick!;
  };
  add(stroke('levres', layer(lipstick, 'lowerLip'), 'deposit', 0, 0.47, 0.28));
  add(stroke('joue-a', layer(blush, 'rightCheek'), 'deposit', 3, 0.27, 0.47));
  add(stroke('joue-estompe', layer(blush, 'rightCheek'), 'smudge', 6, 0.28, 0.47));
  look.toolCleanEvents.push({ id: 'nettoyage', productId: blush.id, afterStrokeId: 'joue-estompe', tick: 9 });
  look.simulation.tick = 9;
  add(stroke('joue-b', layer(blush, 'leftCheek'), 'deposit', 10, 0.71, 0.47));
  look.simulation.tick = 14;
  return { look: parseLook(JSON.stringify(look)), lipstick, blush };
}
async function replay(look: MakeupLook) {
  const atlas = new PaintAtlas(1024, regions.mask(look), regions.gridsFor(look));
  atlas.configureSimulation(look);
  await replayFilmTimelineAsync(look, atlas, yieldWork);
  return atlas.checkpoint(look);
}
/** Champs d'un calque dans un checkpoint, retrouvés par identifiant de tuile. */
function tileFields(checkpoint: PaintCheckpoint, id: string) {
  const tile = checkpoint.layout.tiles.find(entry => entry.id === id)!,
    cells = tile.width * tile.height;
  return {
    scalar: checkpoint.scalar.subarray(tile.offset, tile.offset + cells),
    material: checkpoint.material.subarray(tile.offset * 4, (tile.offset + cells) * 4),
  };
}
const sameCheckpoint = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  sameBits(a.scalar, b.scalar) &&
  sameBits(a.material, b.material) &&
  sameBits(a.brush!.values, b.brush!.values) &&
  a.tick === b.tick;
const swapTo = (look: MakeupLook, productId: string, id: string) =>
  applyShadeSwap(look, shadeSwapEvent(look, productId, shade(id), 'swap-' + id));

describe('shade-swap-v1 : remplacer la teinte d’un produit posé', () => {
  it('promeut une étude v0.21 en v0.23, renomme le produit et se relit à l’identique', () => {
    const { look, blush } = study();
    expect(look.schemaVersion).toBe('0.21.0');
    const swapped = swapTo(look, blush.id, 'blush-peche');
    expect(swapped.schemaVersion).toBe('0.23.0');
    expect(swapped.products.map(product => product.id)).toEqual(['lipstick-carmin-free', 'blush-peche-free']);
    expect(swapped.layers.map(layer => layer.id)).toEqual([
      'lipstick-carmin-free-lowerLip',
      'blush-peche-free-rightCheek',
      'blush-peche-free-leftCheek',
    ]);
    expect(swapped.layers[1]!.label).toBe(`${shade('blush-peche').label} / Joue droite`);
    expect(Object.keys(swapped.brushReserves)).toEqual(['lipstick-carmin-free', 'blush-peche-free']);
    expect(swapped.toolCleanEvents[0]!.productId).toBe('blush-peche-free');
    expect(swapped.strokes.map(stroke => stroke.layerId)).toEqual([
      'lipstick-carmin-free-lowerLip',
      'blush-peche-free-rightCheek',
      'blush-peche-free-rightCheek',
      'blush-peche-free-leftCheek',
    ]);
    expect(swapped.shadeSwaps).toHaveLength(1);
    expect(swapped.shadeSwaps[0]).toMatchObject({ model: 'shade-swap-v1', afterStrokeId: 'joue-b', cleanCount: 1 });
    expect(parseLook(JSON.stringify(swapped))).toEqual(swapped);
    expect(lastActionIsShadeSwap(swapped)).toBe(true);
    // Les gestes et leurs modèles de transfert, contact et prélèvement ne changent pas.
    swapped.strokes.forEach((stroke, i) =>
      expect({ ...stroke, layerId: '' }).toEqual({ ...look.strokes[i]!, layerId: '' }),
    );
  });

  it('donne au bit près l’étude qui aurait été peinte avec la nouvelle teinte, sans toucher au rouge', async () => {
    const { look, blush } = study(),
      swapped = swapTo(look, blush.id, 'blush-peche');
    const direct = { ...study('blush-peche').look, id: look.id, createdAt: look.createdAt };
    expect({ ...swapped, schemaVersion: direct.schemaVersion, shadeSwaps: undefined }).toEqual({
      ...direct,
      shadeSwaps: undefined,
    });
    const before = await replay(look),
      after = await replay(swapped),
      reference = await replay(direct);
    expect(sameCheckpoint(after, reference)).toBe(true);
    const lips = 'lipstick-carmin-free-lowerLip';
    expect(sameBits(tileFields(after, lips).material, tileFields(before, lips).material)).toBe(true);
    expect(tileFields(after, 'blush-peche-free-rightCheek').material.some(value => value > 0)).toBe(true);
  });

  it('s’annule et se rétablit exactement, y compris après l’archive .makeup', async () => {
    const { look, blush } = study(),
      swapped = swapTo(look, blush.id, 'blush-peche');
    const { look: reverted, event } = revertShadeSwap(swapped);
    expect(reverted).toEqual(shadeSwapLook(look));
    expect(lastActionIsShadeSwap(reverted)).toBe(false);
    expect(sameCheckpoint(await replay(reverted), await replay(look))).toBe(true);
    const again = applyShadeSwap(reverted, event);
    expect(again).toEqual(swapped);
    // Deuxième remplacement en chaîne, puis archive : le journal permet toujours de revenir à la teinte d'origine.
    const twice = swapTo(again, 'blush-peche-free', 'blush-prune');
    const checkpoint = await replay(twice),
      mask = regions.mask(twice);
    const reopened = await decodeProject(
      await encodeProject({ look: twice, checkpoint, maskSha256: await sha256(mask) }),
    );
    expect(reopened.look).toEqual(twice);
    expect(sameCheckpoint(reopened.checkpoint, checkpoint)).toBe(true);
    const first = revertShadeSwap(revertShadeSwap(reopened.look as typeof twice).look).look;
    expect(first.products).toEqual(look.products);
    expect(first.layers).toEqual(look.layers);
    expect(first.strokes).toEqual(look.strokes);
  });

  it('refuse une autre famille, une autre surface, une teinte déjà présente et les anciennes études', () => {
    const { look, blush, lipstick } = study('blush-rose', [shade('blush-peche'), shade('mascara-noir')]);
    expect(shadeSwapRefusal(blush, shade('fond-teint-clair'))).toMatch(/autre famille/);
    expect(shadeSwapRefusal(lipstick, shade('mascara-noir'))).toMatch(/même surface|mêmes zones/);
    expect(shadeSwapRefusal(blush, shade('lipstick-carmin'))).toMatch(/autre famille/);
    expect(shadeSwapRefusal(blush, blush)).toMatch(/déjà posée/);
    expect(shadeSwapRefusal(blush, shade('blush-prune'))).toBeNull();
    expect(() => swapTo(look, blush.id, 'blush-peche')).toThrow(/déjà dans l’étude/);
    expect(() => swapTo(look, blush.id, 'fond-teint-clair')).toThrow(/autre famille/);
    const old = createStudyLook([lipstick, blush]);
    expect(old.schemaVersion).toBe('0.14.0');
    expect(() => shadeSwapLook(old)).toThrow(/ancienne/);
  });

  it('les contrôles de lecture refusent une chaîne de teintes incohérente ou mal ancrée', () => {
    const { look, blush } = study(),
      swapped = swapTo(look, blush.id, 'blush-peche');
    const tampered = structuredClone(swapped);
    tampered.shadeSwaps[0]!.to.label = 'Autre';
    expect(() => parseLook(JSON.stringify(tampered))).toThrow(/incohérent/);
    const anchored = structuredClone(swapped);
    anchored.shadeSwaps[0]!.afterStrokeId = 'inconnu';
    expect(() => parseLook(JSON.stringify(anchored))).toThrow(/ancrage/);
    const counted = structuredClone(swapped);
    counted.shadeSwaps[0]!.cleanCount = 2;
    expect(() => parseLook(JSON.stringify(counted))).toThrow(/Chronologie/);
    expect(() => parseLook(JSON.stringify({ ...swapped, schemaVersion: '0.22.0' }))).toThrow(/Format de look invalide/);
    expect(() => parseLook(JSON.stringify({ ...swapped, shadeSwaps: undefined }))).toThrow(/Format de look invalide/);
  });

  it('garde les checkpoints du cache que le produit remplacé n’atteint pas', async () => {
    const { look, blush } = study(),
      cache = new ReplayCheckpointCache(64 * 2 ** 20, 1);
    const swapped = swapTo(look, blush.id, 'blush-peche');
    const before = boundaryKeys(look),
      after = boundaryKeys(swapped);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    // Remplit le cache avec le rejeu du journal d'origine, puis reprend celui du journal remplacé comme le studio.
    const fill = new PaintAtlas(1024, regions.mask(look), regions.gridsFor(look));
    await replaySuffix(look, cache, cache.nearest(look), fill, prefix => fill.checkpoint(prefix), yieldWork);
    const start = cache.nearest(swapped);
    expect(start.entry?.boundary).toBe(1);
    const layout = buildPaintLayout(
      1024,
      regions.mask(swapped),
      start.prefix!.layers,
      atlasMasks(start.prefix!, 1024, regions.mask(swapped), regions.gridsFor(swapped)).density,
    );
    const atlas = new PaintAtlas(1024, regions.mask(swapped), regions.gridsFor(swapped));
    atlas.restoreCheckpoint(start.prefix!, adaptCheckpoint(start.entry!.checkpoint, start.prefix!, layout));
    await replaySuffix(swapped, cache, start, atlas, prefix => atlas.checkpoint(prefix), yieldWork);
    expect(sameCheckpoint(atlas.checkpoint(swapped), await replay(swapped))).toBe(true);
  });

  it('suit l’effacement d’un calque et les préfixes de rejeu', () => {
    const { look, blush } = study(),
      swapped = swapTo(look, blush.id, 'blush-peche');
    const erased = withoutLayerPaint(swapped, new Set(['blush-peche-free-leftCheek']))!;
    expect(erased.strokes.map(stroke => stroke.id)).toEqual(['levres', 'joue-a', 'joue-estompe']);
    expect(erased).toMatchObject({ shadeSwaps: [{ afterStrokeId: 'joue-estompe', cleanCount: 1 }] });
    expect(parseLook(JSON.stringify(erased))).toEqual(erased);
    // Le préfixe d'un geste revient à la trousse de cet instant : le changement de teinte postérieur est annulé.
    const prefix = lookPrefix(swapped, 2);
    expect(prefix.products.map(product => product.id)).toEqual(['lipstick-carmin-free', 'blush-rose-free']);
    expect(prefix).toMatchObject({ schemaVersion: '0.23.0', shadeSwaps: [] });
    expect(lookPrefix(swapped, 4)).toEqual(swapped);
  });
});
