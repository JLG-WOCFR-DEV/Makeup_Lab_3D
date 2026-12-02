import { describe, expect, it } from 'vitest';
import {
  catalogEntry,
  cosmeticSurfaceLook,
  createStudyLook,
  hasPickup,
  skinApplicationProduct,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { withoutLayerPaint } from '../apps/web-studio/src/layer-edits';
import { imagePixelRatio, lookSheetProducts } from '../apps/web-studio/src/look-images';

const blush = skinApplicationProduct(catalogEntry('blush-rose')!.product);
const lipstick = skinApplicationProduct(catalogEntry('lipstick-carmin')!.product);

function study() {
  const look = cosmeticSurfaceLook(createStudyLook([blush, lipstick]));
  if (!hasPickup(look)) throw new Error('La fixture nécessite les nettoyages versionnés.');
  const [right, left] = ['rightCheek', 'leftCheek'].map(
    region => look.layers.find(layer => layer.productId === blush.id && layer.region === region)!.id,
  );
  const lip = look.layers.find(layer => layer.productId === lipstick.id && layer.region === 'lowerLip')!.id;
  const deposit = (id: string, layerIds: string[], simulationTick: number): BrushStroke => ({
    id,
    layerId: layerIds[0]!,
    mode: 'deposit',
    applicator: 'soft-brush',
    radiusUV: 0.07,
    load: 0.65,
    seed: 42,
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v2', flow: 1 },
    surface: { model: 'continuous-skin-v1', layerIds },
    samples: [{ uv: { u: 0.4, v: 0.5 }, pressure: 0.6, angleRad: 0, tMs: 0, simulationTick }],
  });
  look.simulation.tick = 4;
  look.strokes.push(deposit('mixte', [right!, left!], 1), deposit('zone', [right!], 2), deposit('levres', [lip], 4));
  look.toolCleanEvents.push({ id: 'nettoyage', productId: blush.id, afterStrokeId: 'zone', tick: 3 });
  return { look, right: right!, left: left!, lip };
}

describe('Effacement des calques', () => {
  it('conserve la chronologie des nettoyages, les gestes indépendants et le format après effacement d’une zone', () => {
    const { look, right, left } = study(),
      original = structuredClone(look);
    const edited = withoutLayerPaint(look, new Set([right]))!;
    expect(look).toEqual(original);
    expect(edited.layers).toEqual(original.layers);
    expect(edited.strokes.map(stroke => stroke.id)).toEqual(['mixte', 'levres']);
    expect(edited.strokes[0]).toMatchObject({ layerId: left, surface: { layerIds: [left] } });
    expect(edited.strokes[1]).toBe(look.strokes[2]);
    expect(edited).toMatchObject({ toolCleanEvents: [{ afterStrokeId: 'mixte', tick: 3 }] });
    expect(parseLook(JSON.stringify(edited))).toEqual(edited);
    expect(withoutLayerPaint(edited, new Set([right]))).toBeNull();
  });

  it('réancre au début de la chronologie quand tous les gestes du produit disparaissent', () => {
    const { look, right, left } = study();
    const edited = withoutLayerPaint(look, new Set([right, left]))!;
    expect(edited.strokes).toEqual([look.strokes[2]]);
    expect(edited).toMatchObject({ toolCleanEvents: [{ afterStrokeId: null, tick: 3 }] });
    expect(parseLook(JSON.stringify(edited))).toEqual(edited);
  });
});

describe('Fiche et capture du look', () => {
  it('liste les produits des calques peints, affichés et d’opacité positive', () => {
    const { look, right, left, lip } = study();
    expect(lookSheetProducts(look)).toEqual([blush.label, lipstick.label]);
    look.layers.find(layer => layer.id === right)!.visible = false;
    look.layers.find(layer => layer.id === left)!.opacity = 0;
    expect(lookSheetProducts(look)).toEqual([lipstick.label]);
    look.layers.find(layer => layer.id === lip)!.visible = false;
    expect(lookSheetProducts(look)).toEqual([]);
  });

  it('conserve les proportions et borne la dimension longue des rendus', () => {
    expect(imagePixelRatio(400, 640, 1, 'comparison')).toBe(1);
    expect(imagePixelRatio(400, 640, 3, 'comparison')).toBe(2);
    expect(imagePixelRatio(960, 640, 1, 'photo')).toBe(2);
    expect(imagePixelRatio(960, 640, 3, 'sheet')).toBe(2);
  });
});
