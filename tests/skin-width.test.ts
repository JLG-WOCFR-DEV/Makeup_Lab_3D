import { describe, expect, it } from 'vitest';
import {
  createStudyLook,
  deferredLayersLook,
  footprintArea,
  hasMakeupFx,
  makeupFxLook,
  mirrorFootprint,
  paintMappingLook,
  skinApplicationProduct,
  catalogEntry,
  skinWidthLook,
  withProductLayers,
  type BrushStroke,
  type MakeupLook,
  type SkinFootprint,
} from '../packages/domain/src';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { parseLook } from '../packages/domain/src/parse-look';
import { FiniteBrushPlan } from '../packages/paint-engine/src/brush-transfer';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { contactArea } from '../packages/paint-engine/src/contact';
import { toolAmount } from '../packages/paint-engine/src/pickup';
import { strokeStamps } from '../packages/paint-engine/src/stamps';
import { followsDepositEdge } from '../apps/web-studio/src/coach-edge';
import { buildMirrorStroke, pickPaintedProduct } from '../apps/web-studio/src/brush-assist';
import { createPointerStroke } from '../apps/web-studio/src/pointer-stroke';
import { SKIN_WIDTH_MAP, SkinWidthTable, skinWidths } from '../apps/web-studio/src/skin-width';
import type { StudioOptions } from '../apps/web-studio/src/studio-types';
import { sameBits } from './same-bits';

const product = skinApplicationProduct(catalogEntry('fond-teint-dore')!.product),
  empty = paintMappingLook(wideBrowsLook(deferredLayersLook(createStudyLook([product]))), 'p1-regions-v9'),
  look = withProductLayers(skinWidthLook(empty), product, ['faceSkin']),
  layer = look.layers.find(entry => entry.region === 'faceSkin')!,
  SIZE = 1024,
  mask = new Uint8Array(SIZE * SIZE).fill(7);
/** Trait vertical de 0,2 à 0,2 + `length` ; `footprint` l'inscrit sur une peau étirée d'autant. */
const stroke = (footprint?: SkinFootprint, more: Partial<BrushStroke> = {}): BrushStroke => {
  const length = 0.2 * (footprint?.[2] ?? 1);
  return {
    id: 'trait',
    layerId: layer.id,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: 0.03,
    load: 0.65,
    seed: 3,
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v2', flow: 1 },
    contact: { model: footprint ? 'brush-contact-v4' : 'brush-contact-v2', brush: 'kabuki', target: 'all' },
    surface: { model: 'continuous-skin-v1', response: 'cosmetic-surface-v1', layerIds: [layer.id] },
    samples: Array.from({ length: 21 }, (_, i) => ({
      uv: { u: 0.5, v: 0.4 + (length * i) / 20 },
      ...(footprint && { footprint }),
      pressure: 0.6,
      angleRad: 0,
      tMs: i * 16,
      simulationTick: 0,
    })),
    ...more,
  };
};
const atlasFor = () => {
  const atlas = new PaintAtlas(SIZE, mask);
  const { atlasDensity: _, ...uniform } = look as MakeupLook & { atlasDensity?: unknown };
  atlas.configureSimulation(uniform as MakeupLook);
  return atlas;
};
/** Matière au milieu du trait et largeur à mi-hauteur, en cellules. */
function profile(atlas: PaintAtlas, v: number) {
  const film = atlas.materialFields.get(layer.id)!,
    row = Math.floor((1 - v) * SIZE),
    line = Array.from({ length: SIZE }, (_, x) => film[(row * SIZE + x) * 4]!),
    peak = Math.max(...line);
  let total = 0;
  for (let i = 0; i < film.length; i += 4) total += film[i]!;
  // Bords à mi-hauteur interpolés : compter des cellules entières ferait 1 sur 15 d'erreur sur un trait étroit.
  const left = line.findIndex(value => value >= peak / 2),
    right = SIZE - 1 - [...line].reverse().findIndex(value => value >= peak / 2),
    edge = (inner: number, outer: number) => (line[inner]! - peak / 2) / (line[inner]! - line[outer]!);
  return { peak, width: right - left + edge(left, left - 1) + edge(right, right + 1), total };
}
const paint = (value: BrushStroke) => {
  const atlas = atlasFor();
  atlas.applyStroke(value, product, layer);
  return atlas;
};

describe('brush-contact-v4 : largeur constante sur la peau', () => {
  it('sur une peau étirée, garde l’épaisseur, la réserve et la largeur au millimètre', () => {
    const round = paint(stroke()),
      reference = profile(round, 0.5);
    for (const [uu, vv] of [
      [0.5, 1],
      [1, 0.5],
      [0.6, 0.4],
      [1.4, 0.8],
    ] as const) {
      const shaped = paint(stroke([uu, 0, vv])),
        found = profile(shaped, 0.4 + 0.1 * vv);
      expect(Math.abs(found.width / uu / reference.width - 1)).toBeLessThan(0.03);
      expect(Math.abs(found.peak / reference.peak - 1)).toBeLessThan(0.02);
      expect(Math.abs(found.total / (uu * vv) / reference.total - 1)).toBeLessThan(0.02);
      expect(Math.abs(shaped.lastTransfer!.remaining / round.lastTransfer!.remaining - 1)).toBeLessThan(0.005);
      expect(shaped.lastTransfer!.stamps).toBe(round.lastTransfer!.stamps);
    }
  });
  it('suit un ovale incliné', () => {
    const angle = Math.PI / 4,
      long = 1.2,
      thin = 0.4,
      m: SkinFootprint = [(long + thin) / 2, ((long - thin) / 2) * Math.sin(2 * angle), (long + thin) / 2],
      once = stroke(m, { contact: { model: 'brush-contact-v4', brush: 'sponge', target: 'all' } });
    once.samples = once.samples.slice(0, 1);
    once.contact!.brush = 'kabuki';
    const film = paint(once).materialFields.get(layer.id)!,
      extent = (x: number, y: number) => {
        let last = 0;
        for (let k = 0; k < 80; k++)
          if (film[(Math.round(0.6 * SIZE - y * k) * SIZE + Math.round(0.5 * SIZE + x * k)) * 4]! > 0) last = k;
        return last / (0.03 * SIZE);
      };
    expect(extent(Math.SQRT1_2, Math.SQRT1_2)).toBeGreaterThan(1);
    expect(extent(Math.SQRT1_2, -Math.SQRT1_2)).toBeLessThan(0.45);
  });
  it('un ovale rond redonne la même matière qu’un contact v2', () => {
    const a = profile(paint(stroke()), 0.5),
      b = profile(paint(stroke([1, 0, 1])), 0.5);
    expect(b.width).toBeCloseTo(a.width, 3);
    expect(b.total).toBeCloseTo(a.total, 3);
  });
  it('sans ovale, espacement et budget gardent leurs bits', () => {
    const samples = stroke().samples,
      stamps = strokeStamps(samples, 0.03, { model: 'brush-contact-v2', brush: 'kabuki', target: 'all' });
    expect(stamps.every(stamp => !('footprint' in stamp))).toBe(true);
    const plan = () => new FiniteBrushPlan(SIZE, mask, 7, stroke(), product).append(stamps);
    expect(
      sameBits(
        Float64Array.from(plan(), p => p.scale),
        Float64Array.from(plan(), p => p.scale),
      ),
    ).toBe(true);
  });
  it('l’estompe prélève et rend la même quantité de peau', () => {
    const run = (m?: SkinFootprint) => {
      const atlas = paint(stroke(m)),
        before = profile(atlas, 0.45).total;
      atlas.applyStroke(
        stroke(m, { id: 'estompe', mode: 'smudge', transfer: undefined, pickup: { model: 'brush-pickup-v2' } }),
        product,
        layer,
      );
      const film = atlas.materialFields.get(layer.id)!;
      let matter = 0;
      for (let i = 0; i < film.length; i += 4) matter += film[i]! + film[i + 1]! + film[i + 2]!;
      const area = m ? footprintArea({ footprint: m }) : 1;
      return {
        before: before / area,
        carried: toolAmount(atlas.tool(product.id)),
        matter: matter / area / SIZE ** 2,
      };
    };
    const round = run(),
      shaped = run([0.6, 0, 0.5]);
    expect(shaped.carried / round.carried).toBeCloseTo(1, 1);
    expect(Math.abs((shaped.matter + shaped.carried) / (round.matter + round.carried) - 1)).toBeLessThan(0.02);
    expect(contactArea({ ...strokeStamps(stroke([0.6, 0, 0.5]).samples, 0.03)[0]! }, 0.03)).toBe(
      contactArea(strokeStamps(stroke().samples, 0.03)[0]!, 0.03),
    );
  });
});

describe('MakeupLook v0.26', () => {
  const saved = (value: BrushStroke): MakeupLook => ({ ...look, strokes: [value] }) as MakeupLook;
  it('seule une étude vide v0.24 y passe', () => {
    expect(empty.schemaVersion).toBe('0.24.0');
    expect(skinWidthLook(empty)).toMatchObject({ schemaVersion: '0.26.0', faceGems: [], shadeSwaps: [] });
    const painted = { ...withProductLayers(empty, product, ['faceSkin']), strokes: [stroke()] } as MakeupLook;
    expect(skinWidthLook(painted)).toBe(painted);
    expect(hasMakeupFx(look)).toBe(true);
    expect(makeupFxLook(look)).toBe(look);
  });
  it('se relit à l’identique, et refuse un ovale déplacé ou démesuré', () => {
    const good = saved(stroke([0.6, 0.1, 0.5]));
    expect(parseLook(JSON.stringify(good))).toEqual(good);
    expect(() => parseLook(JSON.stringify(saved(stroke([0.1, 0, 0.5]))))).toThrow(/hors limites/);
    expect(() => parseLook(JSON.stringify(saved(stroke([1, 0.9, 1]))))).toThrow(/hors limites/);
    const old = stroke([0.6, 0, 0.5]);
    old.contact!.model = 'brush-contact-v2';
    expect(() => parseLook(JSON.stringify(saved(old)))).toThrow(/sans contact/);
    expect(() => parseLook(JSON.stringify({ ...good, schemaVersion: '0.24.0', faceGems: undefined }))).toThrow();
  });
  it('un nouveau geste prend le contact en mm, sauf sans table ou dans une étude v0.24', () => {
    const options = { tool: 'deposit', brush: 'liner', pressure: 1 } as unknown as StudioOptions,
      open = (from: MakeupLook, skinWidth: boolean) =>
        createPointerStroke(from, options, {
          product,
          layer,
          radius: 0.006,
          supply: 0.5,
          continuous: true,
          boundary: true,
          grooming: false,
          skinWidth,
          previous: { ...stroke([0.5, 0, 0.5]).samples[0]! },
        }).stroke;
    expect(open(look, true).contact!.model).toBe('brush-contact-v4');
    expect(open(look, true).samples[0]!.footprint).toEqual([0.5, 0, 0.5]);
    for (const other of [open(look, false), open(withProductLayers(empty, product, ['faceSkin']), true)]) {
      expect(other.contact!.model).toBe('brush-contact-v2');
      expect(other.samples[0]!.footprint).toBeUndefined();
    }
  });
  it('la pipette et le coach suivent l’ovale, pas le rond', () => {
    const narrow = stroke([0.5, 0, 1]),
      painted = { ...look, strokes: [narrow] } as MakeupLook,
      pick = (u: number) => pickPaintedProduct(painted, { u, v: 0.5 }, 'faceSkin');
    expect(pick(0.5 + 0.03 * 0.45)?.id).toBe(product.id);
    expect(pick(0.5 + 0.03 * 0.8)).toBeNull();
    // Le bord d'un trait deux fois plus étroit est deux fois plus près de son centre.
    const along = (u: number) =>
      followsDepositEdge(
        {
          ...painted,
          strokes: [
            narrow,
            {
              ...stroke(),
              id: 'estompe',
              mode: 'smudge',
              samples: stroke().samples.map(s => ({ ...s, uv: { u, v: s.uv.v } })),
            },
          ],
        } as MakeupLook,
        1,
      );
    expect(along(0.5 + 0.03 * 0.5 * 0.8)).toBe(true);
    expect(along(0.5 + 0.03 * 0.8)).toBe(false);
  });
  it('le miroir retourne l’ovale', () => {
    expect(mirrorFootprint([0.6, 0.1, 0.5])).toEqual([0.6, -0.1, 0.5]);
    expect(Object.is(mirrorFootprint([1, 0, 1])[1], 0)).toBe(true);
    const plan = buildMirrorStroke(stroke([0.6, 0.1, 0.5]), look, product, () => 'faceSkin', 'all', 0, 0.5);
    expect(plan.kind === 'ready' && plan.stroke.samples.every(s => s.footprint![1] === -0.1)).toBe(true);
  });
});

describe('skin-width-v1 : lecture de la peau', () => {
  /** Plan de 200 mm sur 100, incliné dans l'espace. */
  const coords = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
    ids = [0, 1, 2, 0, 2, 3],
    bounds = { min: 0.2, max: 3 };
  it('rend un rond de la taille annoncée sur un plan étiré', () => {
    const plane = skinWidths({ ids, coords }, [0, 0, 0, 0, 20, 0, 0, 20, 10, 0, 0, 10], 10, () => 1 / 4096, bounds),
      [uu, uv, vv] = plane.at(0.4, 0.6, 0.02)!;
    expect(uu).toBeCloseTo(SKIN_WIDTH_MAP.mmPerUnit / 200, 2);
    expect(vv).toBeCloseTo(SKIN_WIDTH_MAP.mmPerUnit / 100, 2);
    expect(uv).toBeCloseTo(0, 3);
  });
  it('sur un plan cisaillé, l’ovale redonne un cercle', () => {
    const position = [0, 0, 0, 20, 0, 0, 30, 10, 0, 10, 10, 0],
      m = skinWidths({ ids, coords }, position, 10, () => 1 / 4096, bounds).at(0.5, 0.5, 0.02)!;
    for (let a = 0; a < 6; a++) {
      const x = Math.cos(a),
        y = Math.sin(a),
        du = m[0] * x + m[1] * y,
        dv = m[1] * x + m[2] * y;
      expect(Math.hypot(200 * du + 100 * dv, 100 * dv) / 210).toBeCloseTo(1, 2);
    }
  });
  it('ne descend pas sous deux cellules de peinture, et n’élargit jamais pour cela', () => {
    const wide = skinWidths({ ids, coords }, [0, 0, 0, 90, 0, 0, 90, 90, 0, 0, 90, 0], 10, () => 1 / 512, bounds);
    expect(wide.at(0.5, 0.5, 0.05)![0]).toBeCloseTo(210 / 900, 2);
    expect(wide.at(0.5, 0.5, 0.006)![0]).toBeCloseTo(2 / 512 / 0.006, 2);
    expect(wide.at(0.5, 0.5, 0.002)![0]).toBeCloseTo(1, 3);
  });
  it('ne se refait que si la forme change, pas quand la tête tourne', () => {
    const position = { array: new Float32Array([0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0]), itemSize: 3, version: 1 },
      lidUV = { array: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), itemSize: 2, version: 0 },
      geometry = {
        index: { array: ids },
        userData: {},
        getAttribute: (name: string) => ({ position, lidUV })[name],
      },
      table = new SkinWidthTable(),
      first = table.of(geometry, 10, () => 1 / 1024, bounds);
    expect(first).not.toBeNull();
    expect(table.of(geometry, 10.00001, () => 1 / 1024, bounds)).toBe(first);
    position.version++;
    expect(table.of(geometry, 10, () => 1 / 1024, bounds)).not.toBe(first);
    // Un autre visage a la même topologie et les mêmes numéros de version.
    const now = table.of(geometry, 10, () => 1 / 1024, bounds);
    expect(table.of({ ...geometry }, 10, () => 1 / 1024, bounds)).not.toBe(now);
    expect(table.of({ ...geometry, index: null }, 10, () => 1 / 1024, bounds)).toBeNull();
  });
});
