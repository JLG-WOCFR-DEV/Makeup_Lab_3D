import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  MAX_LOOK_LAYERS,
  MAX_STUDY_CELLS,
  REGION_CELLS,
  allocationRefusal,
  canAllocateLayers,
  createFlowLook,
  createStudyLook,
  defaultKit,
  primaryLayersLook,
  primaryRegions,
  setLookFlow,
  skinApplicationProduct,
  withProductLayers,
  type BrushStroke,
  type CosmeticProduct,
  type FaceRegion,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { adaptCheckpoint, type PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { atlasMasks } from '../packages/paint-engine/src/density';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { buildPaintLayout } from '../packages/paint-engine/src/layout';
import {
  ReplayCheckpointCache,
  boundaryKeys,
  prefixLook,
  replaySuffix,
} from '../packages/paint-engine/src/replay-cache';
import { decodeProject, encodeProject, sha256, MAX_PROJECT_BYTES } from '../packages/project-io/src/archive';
import { applicationKit } from '../apps/web-studio/src/kit';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const grid = (region: FaceRegion, size: number) => regionGrid(face, 'p1-regions-v5', region, size);
const mask = buildMask(face, 1024, 'p1-regions-v5');
const layoutOf = (look: MakeupLook) =>
  buildPaintLayout(1024, mask, look.layers, atlasMasks(look, 1024, mask, grid).density);
const replayed = (look: MakeupLook) => {
  const atlas = new PaintAtlas(1024, mask, grid);
  atlas.replay(look);
  return atlas;
};
const free = (id: string) => applicationKit([id])[0]!;

let strokes = 0;
function stroke(
  look: MakeupLook,
  productId: string,
  region: FaceRegion,
  u: number,
  v: number,
  tick: number,
  mode: 'deposit' | 'smudge' = 'deposit',
): BrushStroke {
  const layer = look.layers.find(entry => entry.productId === productId && entry.region === region)!,
    product = look.products.find(entry => entry.id === productId)!;
  return {
    id: `stroke-${strokes++}`,
    layerId: layer.id,
    mode,
    applicator: 'soft-brush',
    radiusUV: 0.03,
    load: 0.65,
    seed: product.parameters.seed,
    material: { model: 'surface-film-v1' },
    contact: { model: 'brush-contact-v1', brush: 'powder', target: 'all' },
    ...(mode === 'deposit'
      ? { transfer: { model: 'finite-brush-v1', flow: 1 } as const }
      : { pickup: { model: 'brush-pickup-v1' } as const }),
    samples: Array.from({ length: 8 }, (_, i) => ({
      uv: { u: u + i * 0.006, v: v + i * 0.002 },
      pressure: 0.8,
      angleRad: 0,
      tMs: i * 33,
      simulationTick: tick + i,
    })),
  };
}
function push(look: MakeupLook, ...added: BrushStroke[]) {
  look.strokes.push(...added);
  if ('simulation' in look)
    look.simulation.tick = Math.max(look.simulation.tick, added.at(-1)!.samples.at(-1)!.simulationTick! + 20);
}
/** Études v0.14 à calques à la demande : flux actif, estompe et nettoyage de l'outil compris. */
function study() {
  const look = primaryLayersLook(setLookFlow(createStudyLook(applicationKit(['blush-rose', 'lipstick-carmin'])), true));
  const [blush, lip] = look.products.map(product => product.id) as [string, string];
  push(
    look,
    stroke(look, blush, 'rightCheek', 0.2, 0.45, 0),
    stroke(look, blush, 'leftCheek', 0.72, 0.45, 40),
    stroke(look, lip, 'lowerLip', 0.46, 0.27, 80),
    stroke(look, blush, 'rightCheek', 0.22, 0.47, 120, 'smudge'),
  );
  if (!('toolCleanEvents' in look)) throw new Error('Étude v0.14 attendue.');
  look.toolCleanEvents.push({
    id: 'clean',
    productId: blush,
    afterStrokeId: look.strokes.at(-1)!.id,
    tick: look.simulation.tick,
  });
  return look;
}
function differences(a: PaintAtlas, b: PaintAtlas, ids: readonly string[]) {
  const bad: string[] = [];
  for (const id of ids)
    for (const [name, x, y] of [
      ['champ', a.fields.get(id), b.fields.get(id)],
      ['matière', a.materialFields.get(id), b.materialFields.get(id)],
    ] as const)
      if (!!x !== !!y || (x && !sameBits(x, y!))) bad.push(`${name}:${id}`);
  return bad;
}
function composedDifferences(a: PaintAtlas, lookA: MakeupLook, b: PaintAtlas, lookB: MakeupLook) {
  const bad: string[] = [];
  for (const model of ['alpha', 'pigment-km-v1'] as const)
    for (const overlay of [false, true]) {
      const x = a.compose(lookA, undefined, undefined, overlay, model),
        y = b.compose(lookB, undefined, undefined, overlay, model);
      for (const key of Object.keys(x) as (keyof typeof x)[]) {
        const p = x[key],
          q = y[key];
        if (ArrayBuffer.isView(p) && !sameBits(p, q as ArrayBufferView)) bad.push(`${model}/${overlay}/${key}`);
      }
    }
  return bad;
}

describe('layer-allocation-v1', () => {
  it('donne à chaque produit des zones d’usage réservables et garde sa pose libre', () => {
    for (const { product } of CATALOG.entries) {
      const open = skinApplicationProduct(product),
        regions = primaryRegions(open);
      expect(regions.length, product.id).toBeGreaterThan(0);
      for (const region of regions) expect(open.allowedRegions, product.id).toContain(region);
      expect(allocationRefusal([], open.id, regions), product.id).toBeNull();
    }
    expect(primaryRegions(free('blush-rose')).sort()).toEqual(['leftCheek', 'rightCheek']);
    expect(primaryRegions(free('fond-teint-clair'))).toContain('faceSkin');
    expect(primaryRegions(free('fond-teint-clair'))).not.toContain('neck');
    expect(primaryRegions(free('mascara-noir'))).not.toContain('faceSkin');
  });
  it('réserve une étude courante à huit produits, là où la réserve complète était refusée', () => {
    const ids = [
      'fond-teint-clair',
      'poudre-libre-transparente',
      'blush-rose',
      'fard-taupe',
      'fard-prune',
      'mascara-noir',
      'crayon-sourcils-brun',
      'lipstick-carmin',
    ];
    let look: MakeupLook = primaryLayersLook(createStudyLook(applicationKit(ids.slice(0, 2))));
    for (const id of ids.slice(2)) {
      const product = free(id);
      expect(allocationRefusal(look.layers, product.id, primaryRegions(product))).toBeNull();
      look = withProductLayers(look, product, primaryRegions(product));
    }
    expect(look.products).toHaveLength(8);
    expect(canAllocateLayers(look)).toBe(true);
    const parsed = parseLook(JSON.stringify(look)),
      count = layoutOf(parsed).count;
    expect(count).toBe(1_820_580);
    expect(look.layers.length).toBeLessThanOrEqual(MAX_LOOK_LAYERS);
    expect(allocationRefusal(look.layers, 'autre', ['rightCheek'])).toBeNull();
  });
  it('refuse au-delà des calques et des cellules, sans compter ce qui est déjà réservé', () => {
    const skin = free('fond-teint-clair');
    const look = (regions: FaceRegion[]) => regions.map((region, i) => ({ productId: `p${i}`, region }));
    expect(
      allocationRefusal(look(Array<FaceRegion>(MAX_LOOK_LAYERS).fill('rightCheek')), skin.id, ['faceSkin']),
    ).toMatch(/32 calques/);
    expect(allocationRefusal(look(Array<FaceRegion>(10).fill('faceSkin')), skin.id, ['faceSkin'])).toMatch(/capacité/);
    expect(allocationRefusal([{ productId: skin.id, region: 'faceSkin' }], skin.id, ['faceSkin'])).toBeNull();
    expect(REGION_CELLS.faceSkin * 10).toBeGreaterThan(MAX_STUDY_CELLS);
  });
  it('laisse les études antérieures sur leur masque et leur densité', () => {
    const old = createFlowLook(defaultKit());
    expect(canAllocateLayers(old)).toBe(false);
    expect(canAllocateLayers(createStudyLook(applicationKit(['blush-rose'])))).toBe(true);
    expect(primaryLayersLook(old).layers).toEqual(old.layers);
  });
  it('ajoute sans déplacer et sans toucher aux réserves existantes', () => {
    const look = study(),
      snapshot = JSON.stringify(look),
      product = free('fard-prune');
    const next = withProductLayers(look, product, ['rightEyelid', 'leftEyelid'], 0.9);
    expect(JSON.stringify(look)).toBe(snapshot);
    expect(next.layers.slice(0, look.layers.length)).toEqual(look.layers);
    expect(next.layers.at(-1)!.order).toBe(2);
    if (!('brushReserves' in next)) throw new Error('Réserves attendues.');
    expect(next.brushReserves[product.id]).toBe(0.9);
    const again = withProductLayers(next, product, ['neck'], 0.1);
    if (!('brushReserves' in again)) throw new Error('Réserves attendues.');
    expect(again.brushReserves[product.id]).toBe(0.9);
    expect(again.products).toHaveLength(3);
    expect(again.layers.at(-1)!.order).toBe(2);
    expect(withProductLayers(again, product, ['neck'])).toEqual(again);
  });
  it('ne change aucun bit quand un produit vide rejoint l’étude', () => {
    const look = study(),
      next = withProductLayers(look, free('fard-prune'), ['rightEyelid', 'leftEyelid']);
    parseLook(JSON.stringify(next));
    const a = replayed(look),
      b = replayed(next);
    expect(a.tick).toBe(b.tick);
    expect(
      differences(
        a,
        b,
        look.layers.map(layer => layer.id),
      ),
    ).toEqual([]);
    expect(composedDifferences(a, look, b, next)).toEqual([]);
    for (const [id, values] of a.brushFields) expect(sameBits(values, b.brushFields.get(id)!)).toBe(true);
  });
  it('compose à l’identique quand les calques sont créés dans l’ordre des gestes', () => {
    const full = setLookFlow(createStudyLook(applicationKit(['blush-rose', 'lipstick-carmin'])), true);
    const [blush, lip] = full.products.map(product => product.id) as [string, string];
    push(
      full,
      stroke(full, blush, 'rightCheek', 0.2, 0.45, 0),
      stroke(full, lip, 'lowerLip', 0.46, 0.27, 40),
      stroke(full, blush, 'leftCheek', 0.72, 0.45, 80),
    );
    const used = [...new Set(full.strokes.map(entry => entry.layerId))],
      lazy = { ...full, layers: used.map(id => full.layers.find(layer => layer.id === id)!) };
    parseLook(JSON.stringify(lazy));
    const a = replayed(full),
      b = replayed(lazy);
    expect(differences(a, b, used)).toEqual([]);
    expect(composedDifferences(a, full, b, lazy)).toEqual([]);
    expect(layoutOf(lazy).count).toBeLessThan(layoutOf(full).count / 4);
  });
  it('reprend après l’ajout au bit près, y compris à travers l’archive', async () => {
    const look = study(),
      source = replayed(look),
      product = free('fard-prune');
    source.advanceToTick('simulation' in look ? look.simulation.tick : 0);
    const added = withProductLayers(look, product, ['rightEyelid', 'leftEyelid']),
      checkpoint = adaptCheckpoint(source.checkpoint(look), added, layoutOf(added));
    const opened = await decodeProject(
      await encodeProject({ look: added, checkpoint, maskSha256: await sha256(mask) }),
    );
    expect(sameBits(opened.checkpoint!.material, checkpoint.material)).toBe(true);
    expect(sameBits(opened.checkpoint!.scalar, checkpoint.scalar)).toBe(true);
    const next = structuredClone(added),
      tick = 'simulation' in next ? next.simulation.tick : 0;
    push(
      next,
      stroke(next, product.id, 'rightEyelid', 0.3, 0.62, tick + 5),
      stroke(next, look.products[0]!.id, 'rightCheek', 0.19, 0.44, tick + 50),
    );
    const resumed = new PaintAtlas(1024, mask, grid);
    resumed.restoreCheckpoint(added, opened.checkpoint!);
    resumed.configureSimulation(next);
    await replayFilmTimelineAsync(next, resumed, async () => {}, { from: look.strokes.length });
    const full = replayed(next);
    expect(
      differences(
        resumed,
        full,
        next.layers.map(layer => layer.id),
      ),
    ).toEqual([]);
    expect(composedDifferences(resumed, next, full, next)).toEqual([]);
  });
  it('rend adaptCheckpoint neutre sans ajout, et refuse de perdre un calque', () => {
    const look = study(),
      checkpoint = replayed(look).checkpoint(look),
      layout = layoutOf(look);
    expect(adaptCheckpoint(checkpoint, look, layout)).toBe(checkpoint);
    const smaller = { ...look, layers: look.layers.slice(1) } as MakeupLook;
    expect(() => adaptCheckpoint(checkpoint, smaller, layoutOf(smaller))).toThrow('Calque absent');
    const fewer = { ...look, products: look.products.slice(1) } as MakeupLook;
    const adapted = { ...checkpoint, layout: { ...checkpoint.layout, count: checkpoint.layout.count + 1 } };
    expect(() => adaptCheckpoint(adapted as PaintCheckpoint, fewer, layout)).toThrow('Produit absent');
  });
  it('garde les clés d’historique et reprend un checkpoint antérieur à l’ajout', async () => {
    const look = study(),
      cache = new ReplayCheckpointCache(512 * 2 ** 20, 1);
    const capture = new PaintAtlas(1024, mask, grid),
      start = { entry: null, prefix: null, keys: boundaryKeys(look) };
    await replaySuffix(
      look,
      cache,
      start,
      capture,
      prefix => capture.checkpoint(prefix),
      async () => {},
    );
    expect(cache.size).toBeGreaterThan(0);
    const product = free('fard-prune'),
      added = withProductLayers(look, product, ['rightEyelid']);
    expect(boundaryKeys(added)).toEqual(boundaryKeys(look));
    expect(boundaryKeys({ ...added, schemaVersion: '0.15.0' } as MakeupLook)).toEqual(boundaryKeys(look));
    const next = structuredClone(added),
      tick = 'simulation' in next ? next.simulation.tick : 0;
    push(next, stroke(next, product.id, 'rightEyelid', 0.3, 0.62, tick + 5));
    const found = cache.nearest(next);
    expect(found.entry?.boundary).toBe(look.strokes.length);
    const resumed = new PaintAtlas(1024, mask, grid);
    resumed.restoreCheckpoint(
      found.prefix!,
      adaptCheckpoint(found.entry!.checkpoint, found.prefix!, layoutOf(found.prefix!)),
    );
    await replaySuffix(
      next,
      cache,
      found,
      resumed,
      prefix => resumed.checkpoint(prefix),
      async () => {},
    );
    const full = replayed(next);
    expect(
      differences(
        resumed,
        full,
        next.layers.map(layer => layer.id),
      ),
    ).toEqual([]);
    const changed = structuredClone(look);
    changed.products[0]!.parameters.opticalTintLinear[0] += 0.01;
    expect(boundaryKeys(changed).at(-1)).not.toBe(boundaryKeys(look).at(-1));
    expect(prefixLook(next, 1, 0).strokes).toHaveLength(1);
  });
  it('enregistre une étude proche de la capacité, refusée auparavant', async () => {
    // Des trois produits, seules les zones d'usage sont réservées, comme au studio ; les cinq suivants portent l'étude au-delà de l'ancienne limite.
    let look: MakeupLook = setLookFlow(
      primaryLayersLook(createStudyLook(applicationKit(['blush-rose', 'fard-prune', 'fond-teint-clair']))),
      false,
    );
    for (const id of [
      'poudre-libre-transparente',
      'fard-taupe',
      'mascara-noir',
      'crayon-sourcils-brun',
      'lipstick-carmin',
    ]) {
      const product = free(id);
      look = withProductLayers(look, product, primaryRegions(product));
    }
    const checkpoint = replayed(look).checkpoint(look);
    expect(checkpoint.layout.count * 20).toBeGreaterThan(32 * 2 ** 20);
    const bytes = await encodeProject({ look, checkpoint, maskSha256: await sha256(mask) });
    expect(bytes.length).toBeLessThanOrEqual(MAX_PROJECT_BYTES);
    expect(MAX_STUDY_CELLS * 20 + 5_000_000 + 2 ** 20).toBeLessThan(MAX_PROJECT_BYTES);
    expect((await decodeProject(bytes)).look.products).toHaveLength(8);
  }, 60000);
  it('garde un coût borné pour un produit sans calque', () => {
    const product: CosmeticProduct = free('fard-prune'),
      look = withProductLayers(primaryLayersLook(createStudyLook(applicationKit(['blush-rose']))), product, []);
    expect(look.layers.some(layer => layer.productId === product.id)).toBe(false);
    expect(parseLook(JSON.stringify(look)).products).toHaveLength(2);
    expect(buildPaintLayout(1024, mask, look.layers, atlasMasks(look, 1024, mask, grid).density).tiles).toHaveLength(2);
  });
});
