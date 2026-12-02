import { describe, expect, it } from 'vitest';
import {
  applyShadeSwap,
  catalogEntry,
  createStudyLook,
  deferredLayersLook,
  hasPickup,
  hasShadeSwaps,
  lastActionIsShadeSwap,
  revertShadeSwap,
  shadeSwapEvent,
  skinApplicationProduct,
  withProductLayers,
  type BrushStroke,
  type CosmeticProduct,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { journalActions, replayGroup, rewindJournal } from '../apps/web-studio/src/history-rewind';
import { historyPoints } from '../apps/web-studio/src/history-points';

/** Historique visuel (lot 6) : retour groupé à un point, équivalent à des annulations successives. */
const shade = (id: string) => skinApplicationProduct(catalogEntry(id)!.product);

function study() {
  const foundation = shade('fond-teint-clair'),
    blush = shade('blush-rose'),
    lipstick = shade('lipstick-carmin');
  let look = wideBrowsLook(deferredLayersLook(createStudyLook([foundation, blush, lipstick]))) as MakeupLook;
  look = withProductLayers(
    withProductLayers(withProductLayers(look, foundation, ['faceSkin']), blush, ['rightCheek']),
    lipstick,
    ['lowerLip'],
  );
  if (!hasPickup(look) || !('simulation' in look)) throw new Error('Fixture v0.21 attendue.');
  const layer = (product: CosmeticProduct, region: string) =>
    look.layers.find(entry => entry.productId === product.id && entry.region === region)!.id;
  let tick = 0;
  const stroke = (id: string, layerId: string, mode: BrushStroke['mode'] = 'deposit', load = 0.65): BrushStroke => {
    tick += 2;
    return {
      id,
      layerId,
      mode,
      radiusUV: 0.03,
      load,
      seed: 7,
      applicator: 'soft-brush',
      material: { model: 'surface-film-v1' },
      ...(mode === 'deposit'
        ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } }
        : { pickup: { model: 'brush-pickup-v1' as const } }),
      samples: [{ uv: { u: 0.5, v: 0.5 }, pressure: 0.6, angleRad: 0, tMs: 0, simulationTick: tick }],
    };
  };
  look.strokes.push(
    stroke('teint-1', layer(foundation, 'faceSkin'), 'deposit', 0.65),
    stroke('teint-2', layer(foundation, 'faceSkin'), 'deposit', 0.5),
  );
  look.strokes.push(
    stroke('joue-1', layer(blush, 'rightCheek'), 'deposit', 0.65),
    stroke('joue-estompe', layer(blush, 'rightCheek'), 'smudge'),
  );
  tick += 1;
  look.toolCleanEvents.push({ id: 'nettoyage', productId: blush.id, afterStrokeId: 'joue-estompe', tick });
  look.strokes.push(stroke('levres-1', layer(lipstick, 'lowerLip'), 'deposit', 0.65));
  look.simulation.tick = tick + 1;
  look.brushReserves[foundation.id] = 0.31;
  look.brushReserves[blush.id] = 0.42;
  look.brushReserves[lipstick.id] = 0.53;
  let swapped = applyShadeSwap(look, shadeSwapEvent(look, blush.id, shade('blush-peche'), 'teinte-joue'));
  swapped.strokes.push(stroke('levres-2', layer(lipstick, 'lowerLip'), 'deposit', 0.4));
  swapped.simulation.tick = tick + 3;
  swapped = applyShadeSwap(swapped, shadeSwapEvent(swapped, lipstick.id, shade('rouge-framboise'), 'teinte-levres'));
  return parseLook(JSON.stringify(swapped));
}

/** Ce que fait Annuler, une action à la fois (sans regroupement par appui). */
function undoOnce(look: MakeupLook) {
  if (lastActionIsShadeSwap(look) && hasShadeSwaps(look)) return revertShadeSwap(look).look;
  const next = structuredClone(look);
  if (
    hasPickup(next) &&
    next.toolCleanEvents.at(-1)?.afterStrokeId === (next.strokes.at(-1)?.id ?? null) &&
    next.toolCleanEvents.length
  ) {
    next.toolCleanEvents.pop();
    return next;
  }
  const stroke = next.strokes.pop()!;
  if ('transfer' in stroke && stroke.transfer && next.schemaVersion !== '0.1.0')
    next.brushReserves[next.layers.find(layer => layer.id === stroke.layerId)!.productId] = stroke.load;
  return next;
}

describe('Historique visuel', () => {
  it('ordonne gestes, nettoyages et changements de teinte comme le journal', () => {
    const ids = journalActions(study()).map(entry => entry.action.id);
    expect(ids).toEqual([
      'teint-1',
      'teint-2',
      'joue-1',
      'joue-estompe',
      'nettoyage',
      'levres-1',
      'teinte-joue',
      'levres-2',
      'teinte-levres',
    ]);
  });

  it('revenir à un point donne l’état d’annulations successives, et un seul groupe le rétablit exactement', () => {
    const look = study();
    for (let count = 0; count <= look.strokes.length; count++) {
      const { look: rewound, undone } = rewindJournal(look, count);
      let expected = look;
      for (let i = 0; i < undone.length; i++) expected = undoOnce(expected);
      expect(rewound).toEqual(expected);
      expect(rewound.strokes).toHaveLength(count);
      expect(parseLook(JSON.stringify(rewound))).toEqual(rewound);
      const reserves = 'brushReserves' in look ? look.brushReserves : undefined;
      expect(replayGroup(rewound, [...undone].reverse(), reserves)).toEqual(look);
    }
    // Le point « après les joues » garde le nettoyage, mais pas le changement de teinte posé après le rouge.
    const cheeks = rewindJournal(look, 4).look;
    expect(cheeks).toMatchObject({
      toolCleanEvents: [{ id: 'nettoyage', productId: 'blush-rose-free' }],
      shadeSwaps: [],
    });
    expect(cheeks.products.map(product => product.id)).toEqual([
      'fond-teint-clair-free',
      'blush-rose-free',
      'lipstick-carmin-free',
    ]);
    expect(rewindJournal(look, look.strokes.length).undone).toEqual([]);
    expect(() => rewindJournal(look, 99)).toThrow(/invalide/);
  });

  it('découpe la frise par étape avec des clés stables après un retour', () => {
    const look = study(),
      points = historyPoints(look);
    expect(points.map(point => [point.label, point.count])).toEqual([
      ['Visage nu', 0],
      ['Teint', 2],
      ['Sculpter', 4],
      ['Lèvres', 6],
    ]);
    const rewound = historyPoints(rewindJournal(look, 4).look);
    expect(rewound.map(point => point.key)).toEqual(points.slice(0, 3).map(point => point.key));
    expect(new Set(points.map(point => point.key)).size).toBe(points.length);
  });
});
