import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseCanonicalOBJ, regionAt, type CanonicalFace } from '../packages/face-canonical/src/model';
import {
  catalogEntry,
  cosmeticSurfaceLook,
  createStudyLook,
  skinApplicationProduct,
  type BrushStroke,
  type FaceRegion,
} from '../packages/domain/src';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMirrorStroke } from '../apps/web-studio/src/brush-assist';
import { journalKey, LayerSession, linkedLayers, mirrorRegion } from '../apps/web-studio/src/layer-session';
import { createPointerStroke } from '../apps/web-studio/src/pointer-stroke';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import type { StudioOptions } from '../apps/web-studio/src/studio-types';
import { sameBits } from './same-bits';

const blush = skinApplicationProduct(catalogEntry('blush-rose')!.product),
  base = skinApplicationProduct(catalogEntry('fond-teint-dore')!.product);
let face: CanonicalFace;
beforeAll(() => {
  face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
});
const study = () => cosmeticSurfaceLook(createStudyLook([blush, base]));
type Study = ReturnType<typeof study>;
const layerOf = (look: Study, region: FaceRegion, product = blush) =>
  look.layers.find(layer => layer.productId === product.id && layer.region === region)!;
/** Point de la zone le plus éloigné de ses bords, sur une grille grossière. */
const middle = (region: FaceRegion) => {
  let best = { uv: { u: 0, v: 0 }, depth: -1 };
  for (let y = 8; y < 120; y++)
    for (let x = 8; x < 120; x++) {
      const at = (dx: number, dy: number) =>
        regionAt(face, { u: (x + dx) / 128, v: (y + dy) / 128 }, 'p1-regions-v5') === region;
      let depth = 0;
      while (depth < 8 && at(depth, 0) && at(-depth, 0) && at(0, depth) && at(0, -depth)) depth++;
      if (depth > best.depth) best = { uv: { u: x / 128, v: y / 128 }, depth };
    }
  return best.uv;
};
const stroke = (look: Study, region: FaceRegion, id: string): BrushStroke => {
  const uv = middle(region);
  return {
    id,
    layerId: layerOf(look, region).id,
    mode: 'deposit',
    applicator: 'soft-brush',
    radiusUV: 0.03,
    load: 0.65,
    seed: blush.parameters.seed,
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v2', flow: 1 },
    surface: {
      model: 'continuous-skin-v1',
      response: 'cosmetic-surface-v1',
      layerIds: look.layers.filter(layer => layer.productId === blush.id).map(layer => layer.id),
    },
    samples: [0, 1].map(i => ({
      uv: { u: uv.u + 0.004 * i, v: uv.v },
      pressure: 0.6,
      angleRad: 0,
      tMs: 16 * i,
      simulationTick: 0,
    })),
  };
};

describe('layer-session-v1', () => {
  it('isole et essaie une teinte sur une copie ; quitter rend l’étude elle-même', () => {
    const look = study(),
      before = JSON.stringify(look),
      session = new LayerSession(),
      cheek = layerOf(look, 'leftCheek');
    expect(session.display(look)).toBe(look);
    session.isolate(look, [cheek.id, 'inconnu']);
    const shown = session.display(look);
    expect(shown).not.toBe(look);
    expect(shown.layers.filter(layer => layer.visible).map(layer => layer.id)).toEqual([cheek.id]);
    const shade = catalogEntry('blush-prune')!.product;
    session.tryShade(blush.id, shade);
    const tried = session.display(look).products.find(product => product.id === blush.id)!;
    expect(tried.parameters).toBe(shade.parameters);
    expect(session.view()).toMatchObject({ isolated: [cheek.id], shade: { productId: blush.id, shadeId: shade.id } });
    expect(JSON.stringify(look)).toBe(before);
    session.endPreview();
    expect(session.display(look)).toBe(look);
    expect(JSON.stringify(look)).toBe(before);
    // Une zone masquée se montre quand on l'isole, et reste masquée ensuite.
    cheek.visible = false;
    session.isolate(look, [cheek.id]);
    expect(session.display(look).layers.find(layer => layer.id === cheek.id)!.visible).toBe(true);
    session.endPreview();
    expect(cheek.visible).toBe(false);
    session.isolate(look, ['inconnu']);
    expect(session.previewing).toBe(false);
  });

  it('un essai de teinte change la couleur composée sans toucher aux champs, et se défait au bit près', () => {
    const look = study(),
      regions = new RegionMasks(face),
      atlas = new PaintAtlas(1024, regions.mask(look), regions.gridsFor(look));
    look.strokes.push(stroke(look, 'leftCheek', 'a'));
    atlas.replay(look);
    const layer = layerOf(look, 'leftCheek'),
      fields = atlas.materialFields.get(layer.id)!.slice(),
      before = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1').color.slice();
    const session = new LayerSession(),
      shade = catalogEntry('blush-prune')!.product;
    session.tryShade(blush.id, shade);
    const tried = atlas.compose(session.display(look), undefined, undefined, true, 'pigment-km-v1').color.slice();
    expect(sameBits(tried, before)).toBe(false);
    expect(sameBits(atlas.materialFields.get(layer.id)!, fields)).toBe(true);
    session.endPreview();
    expect(
      sameBits(atlas.compose(session.display(look), undefined, undefined, true, 'pigment-km-v1').color, before),
    ).toBe(true);
  });

  it('règle les deux côtés liés ensemble ; annuler et rétablir rendent les valeurs de chacun', () => {
    const look = study(),
      session = new LayerSession(),
      left = layerOf(look, 'leftCheek'),
      right = layerOf(look, 'rightCheek'),
      other = layerOf(look, 'leftCheek', base);
    expect(mirrorRegion('leftCheek')).toBe('rightCheek');
    expect(mirrorRegion('faceSkin')).toBeNull();
    expect(linkedLayers(look.layers, left)).toEqual([left, right]);
    left.opacity = 0.9;
    right.opacity = 0.4;
    session.linked = true;
    // Un même glisser : trois valeurs, un seul pas d'annulation.
    for (const value of [0.8, 0.7, 0.6]) session.setOpacity(look, left.id, value);
    session.commit();
    session.setOpacity(look, right.id, 0.5);
    expect([left.opacity, right.opacity, other.opacity]).toEqual([0.5, 0.5, 1]);
    expect(session.undo(look)).toBe(true);
    expect([left.opacity, right.opacity]).toEqual([0.6, 0.6]);
    expect(session.undo(look)).toBe(true);
    expect([left.opacity, right.opacity]).toEqual([0.9, 0.4]);
    expect(session.undo(look)).toBe(false);
    expect(session.redo(look)).toBe(true);
    expect([left.opacity, right.opacity]).toEqual([0.6, 0.6]);
    session.undo(look);
    // Un côté verrouillé garde son opacité, même lié.
    session.lock({ region: 'rightCheek' }, true);
    session.setOpacity(look, left.id, 0.2);
    expect([left.opacity, right.opacity]).toEqual([0.2, 0.4]);
    expect(session.setOpacity(look, right.id, 0.1)).toEqual([]);
    expect(right.opacity).toBe(0.4);
  });

  it('annule un réglage à sa place parmi les gestes et oublie ceux d’une branche disparue', () => {
    const look = study(),
      session = new LayerSession(),
      left = layerOf(look, 'leftCheek');
    session.setOpacity(look, left.id, 0.5);
    session.commit();
    look.strokes.push(stroke(look, 'leftCheek', 'a'));
    expect(session.canUndo(look)).toBe(false);
    session.setOpacity(look, left.id, 0.3);
    session.commit();
    expect(session.canUndo(look)).toBe(true);
    // Retour direct avant le geste, puis nouvelle action : le réglage posé après « a » n'existe plus…
    look.strokes.pop();
    expect(session.canUndo(look)).toBe(false);
    session.clearRedo(look);
    // … et celui d'avant redevient annulable.
    expect(session.canUndo(look)).toBe(true);
    session.undo(look);
    expect(left.opacity).toBe(1);
    expect(journalKey(look).startsWith('|')).toBe(true);
  });

  it('suit une teinte remplacée et repart à neuf sur une autre étude', () => {
    const look = study(),
      session = new LayerSession(),
      left = layerOf(look, 'leftCheek');
    session.lock({ productId: blush.id }, true);
    expect(session.refusal(blush.id, 'leftCheek')).toMatch(/verrouillé/);
    expect(session.refusal(base.id, 'leftCheek')).toBeNull();
    session.lock({ productId: blush.id }, false);
    session.setOpacity(look, left.id, 0.5);
    session.lock({ productId: blush.id }, true);
    session.rename(blush.id, 'blush-prune-free');
    expect(session.view().lockedProducts).toEqual(['blush-prune-free']);
    left.id = left.id.replace(blush.id, 'blush-prune-free');
    expect(session.undo(look)).toBe(true);
    expect(left.opacity).toBe(1);
    session.linked = true;
    session.reset();
    expect(session.view()).toEqual({
      isolated: null,
      shade: null,
      lockedProducts: [],
      lockedRegions: [],
      linked: true,
    });
    expect(session.view()).toBe(session.view());
  });

  it('un geste continu et son miroir n’écrivent jamais dans une zone verrouillée', () => {
    const look = study(),
      session = new LayerSession();
    session.lock({ region: 'rightCheek' }, true);
    const created = createPointerStroke(look, { tool: 'deposit', productId: blush.id, flow: 1 } as StudioOptions, {
      product: blush,
      layer: layerOf(look, 'leftCheek'),
      radius: 0.03,
      supply: 0.65,
      continuous: true,
      boundary: false,
      grooming: false,
      locked: layer => session.isLocked(layer),
    });
    const ids = created.stroke.surface!.layerIds;
    expect(ids).toContain(layerOf(look, 'leftCheek').id);
    expect(ids).not.toContain(layerOf(look, 'rightCheek').id);
    const source = stroke(look, 'leftCheek', 'a');
    look.strokes.push(source);
    const at = (uv: { u: number; v: number }) => regionAt(face, uv, 'p1-regions-v5');
    const mirror = (locked?: (layer: { productId: string; region: FaceRegion }) => boolean) =>
      buildMirrorStroke(source, look, blush, at, 'all', 0, 0.65, undefined, locked);
    expect(mirror().kind).toBe('ready');
    const plan = mirror(layer => session.isLocked(layer));
    if (plan.kind === 'ready') {
      expect(plan.layer.region).not.toBe('rightCheek');
      expect(plan.stroke.surface?.layerIds).not.toContain(layerOf(look, 'rightCheek').id);
    } else expect(plan.kind).toBe('skip');
  });
});
