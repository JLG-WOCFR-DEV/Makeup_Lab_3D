import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyShadeSwap,
  canSwapShade,
  catalogEntry,
  createStudyLook,
  deferredLayersLook,
  hasMascaraProfile,
  hasPaintMapping,
  hasPickup,
  hasShadeSwaps,
  lastActionIsShadeSwap,
  mascaraProfileLook,
  paintMappingLook,
  revertShadeSwap,
  shadeSwapEvent,
  shadeSwapLook,
  skinApplicationProduct,
  withProductLayers,
  PAINT_MAPPING,
  type BrushStroke,
  type CosmeticProduct,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { projectByteLimit } from '../packages/project-io/src/zip';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { rewindJournal } from '../apps/web-studio/src/history-rewind';
import { withoutLayerPaint } from '../apps/web-studio/src/layer-edits';
import { lookPrefix } from '../apps/web-studio/src/style-replay';
import { sameBits } from './same-bits';

/**
 * Linéarisation du lot 6 : v0.23 = v0.22 + `shadeSwaps` (shade-swap-v1), v0.24 = v0.23 + `paintMapping` (skin-uv1-repair-v1).
 * Une étude neuve v0.24 accepte les remplacements de teinte sans changer de version ; une étude peinte v0.21/v0.22 passe en
 * v0.23 et jamais en v0.24 ; seule une étude vide prend le mapping corrigé.
 */
const regions = new RegionMasks(
  parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
);
const shade = (id: string) => skinApplicationProduct(catalogEntry(id)!.product);
const yieldWork = async () => {};

/** Étude neuve (v0.24 si `mapped`, v0.21 sinon) : un rouge, un blush déposé, estompé, nettoyé, puis un second dépôt. */
function study(mapped: boolean) {
  const lipstick = shade('lipstick-carmin'),
    blush = shade('blush-rose');
  const empty = wideBrowsLook(deferredLayersLook(createStudyLook([lipstick, blush])));
  let look = (mapped ? paintMappingLook(empty) : empty) as MakeupLook;
  look = withProductLayers(withProductLayers(look, lipstick, ['lowerLip']), blush, ['rightCheek', 'leftCheek']);
  if (!hasPickup(look) || !('simulation' in look)) throw new Error('Fixture v0.21/v0.24 attendue.');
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
const sameCheckpoint = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  sameBits(a.scalar, b.scalar) &&
  sameBits(a.material, b.material) &&
  sameBits(a.brush!.values, b.brush!.values) &&
  a.tick === b.tick;
const swapTo = (look: MakeupLook, productId: string, id: string) =>
  applyShadeSwap(look, shadeSwapEvent(look, productId, shade(id), 'swap-' + id));
/** Le même journal sans le marqueur de mapping, relu en v0.23. */
const unmapped = (look: MakeupLook) => {
  const { paintMapping: _, ...rest } = look as MakeupLook & { paintMapping?: unknown };
  return parseLook(JSON.stringify({ ...rest, schemaVersion: '0.23.0' }));
};

describe('lot 6 : v0.24 = v0.23 + paintMapping', () => {
  it('une étude vide prend v0.24 avec un journal de teintes vide, exigé à la lecture', () => {
    const { look } = study(true);
    expect(look.schemaVersion).toBe('0.24.0');
    expect(hasPaintMapping(look)).toBe(true);
    expect(hasShadeSwaps(look)).toBe(true);
    expect(canSwapShade(look)).toBe(true);
    expect(look).toMatchObject({ shadeSwaps: [], paintMapping: { model: PAINT_MAPPING.model } });
    expect(hasMascaraProfile(look)).toBe(true);
    expect(mascaraProfileLook(look)).toBe(look);
    expect(shadeSwapLook(look)).toBe(look);
    expect(projectByteLimit(look)).toBe(96 * 1024 * 1024);
    expect(() => parseLook(JSON.stringify({ ...look, shadeSwaps: undefined }))).toThrow(/Format de look invalide/);
    expect(() => parseLook(JSON.stringify({ ...look, paintMapping: undefined }))).toThrow(/Format de look invalide/);
    // Une v0.23 qui porterait le marqueur est refusée : le marqueur n'existe qu'en v0.24.
    expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.23.0' }))).toThrow(/Format de look invalide/);
  });

  it('un remplacement de teinte garde v0.24 et le mapping ; une étude peinte v0.21 passe en v0.23, jamais en v0.24', () => {
    const { look, blush } = study(true),
      swapped = swapTo(look, blush.id, 'blush-peche');
    expect(swapped.schemaVersion).toBe('0.24.0');
    expect(hasPaintMapping(swapped)).toBe(true);
    expect(swapped.products.map(product => product.id)).toEqual(['lipstick-carmin-free', 'blush-peche-free']);
    expect(swapped.shadeSwaps).toHaveLength(1);
    expect(lastActionIsShadeSwap(swapped)).toBe(true);
    expect(parseLook(JSON.stringify(swapped))).toEqual(swapped);
    const old = study(false);
    const oldSwapped = swapTo(old.look, old.blush.id, 'blush-peche');
    expect(oldSwapped.schemaVersion).toBe('0.23.0');
    expect(paintMappingLook(oldSwapped)).toBe(oldSwapped);
    expect(paintMappingLook(old.look)).toBe(old.look);
    // Une v0.23 sans geste ni nettoyage peut encore prendre le mapping en gardant ses remplacements.
    const emptyBlush = shade('blush-rose');
    const empty = shadeSwapLook(
      wideBrowsLook(deferredLayersLook(createStudyLook([shade('lipstick-carmin'), emptyBlush]))),
    );
    const emptySwapped = applyShadeSwap(empty, shadeSwapEvent(empty, emptyBlush.id, shade('blush-peche'), 'vide'));
    const promoted = paintMappingLook(emptySwapped);
    expect(promoted).toMatchObject({ schemaVersion: '0.24.0', paintMapping: { model: PAINT_MAPPING.model } });
    expect(hasShadeSwaps(promoted) && promoted.shadeSwaps).toEqual(emptySwapped.shadeSwaps);
    expect(parseLook(JSON.stringify(promoted))).toEqual(promoted);
  });

  it('le rejeu ne dépend pas du mapping, annuler/rétablir rend l’étude exacte et la clé de cache sépare les repères', async () => {
    const { look, blush } = study(true),
      swapped = swapTo(look, blush.id, 'blush-peche');
    const after = await replay(swapped);
    expect(sameCheckpoint(after, await replay(unmapped(swapped)))).toBe(true);
    const direct = study(true);
    const { look: reverted, event } = revertShadeSwap(swapped);
    expect(reverted).toEqual(look);
    expect(sameCheckpoint(await replay(reverted), await replay(direct.look))).toBe(true);
    expect(applyShadeSwap(reverted, event)).toEqual(swapped);
    // Historique visuel : revenir avant le remplacement et le dernier geste équivaut aux annulations successives.
    const rewound = rewindJournal(swapped, 3);
    expect(rewound.look.schemaVersion).toBe('0.24.0');
    expect(hasPaintMapping(rewound.look)).toBe(true);
    expect(rewound.look.products.map(product => product.id)).toEqual(['lipstick-carmin-free', 'blush-rose-free']);
    expect(rewound.look.strokes.map(stroke => stroke.id)).toEqual(['levres', 'joue-a', 'joue-estompe']);
    // Clés : le mapping entre dans toutes les frontières ; le remplacement n'invalide que les préfixes qui atteignent le blush.
    const keys = boundaryKeys(swapped),
      plain = boundaryKeys(unmapped(swapped)),
      before = boundaryKeys(look);
    expect(keys.every((key, i) => key !== plain[i])).toBe(true);
    expect(keys[1]).toBe(before[1]);
    expect(keys[2]).not.toBe(before[2]);
  });

  it('archive .makeup, préfixe de rejeu et effacement de calque gardent v0.24, le mapping et les teintes', async () => {
    const { look, blush } = study(true),
      swapped = swapTo(look, blush.id, 'blush-peche');
    const checkpoint = await replay(swapped),
      mask = regions.mask(swapped);
    const reopened = await decodeProject(
      await encodeProject({ look: swapped, checkpoint, maskSha256: await sha256(mask) }),
    );
    expect(reopened.look).toEqual(swapped);
    expect(hasPaintMapping(reopened.look)).toBe(true);
    expect(sameCheckpoint(reopened.checkpoint, checkpoint)).toBe(true);
    const first = revertShadeSwap(reopened.look as typeof swapped).look;
    expect(first).toEqual(look);
    const prefix = lookPrefix(swapped, 2);
    expect(prefix).toMatchObject({
      schemaVersion: '0.24.0',
      shadeSwaps: [],
      paintMapping: { model: PAINT_MAPPING.model },
    });
    expect(prefix.products.map(product => product.id)).toEqual(['lipstick-carmin-free', 'blush-rose-free']);
    const erased = withoutLayerPaint(swapped, new Set(['blush-peche-free-leftCheek']))!;
    expect(erased).toMatchObject({
      schemaVersion: '0.24.0',
      shadeSwaps: [{ afterStrokeId: 'joue-estompe', cleanCount: 1 }],
    });
    expect(parseLook(JSON.stringify(erased))).toEqual(erased);
  });

  it('les exemples de styles régénérés restent en v0.21/v0.22, sans mapping', () => {
    for (const name of ['clean-girl', 'smoky', 'old-hollywood', 'latte', 'soft-glam', 'douyin']) {
      const example = parseLook(readFileSync(`apps/web-studio/src/assets/style-examples/${name}.look.json`, 'utf8'));
      expect(['0.21.0', '0.22.0']).toContain(example.schemaVersion);
      expect(hasPaintMapping(example)).toBe(false);
      expect(hasShadeSwaps(example)).toBe(false);
    }
  });
});
