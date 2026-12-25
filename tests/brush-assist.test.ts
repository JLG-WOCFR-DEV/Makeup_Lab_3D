import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  REGION_IDS,
  buildMask,
  parseCanonicalOBJ,
  regionAt,
  type RegionMaskVersion,
} from '../packages/face-canonical/src/model';
import {
  catalogEntry,
  cosmeticSurfaceLook,
  createStudyLook,
  skinApplicationProduct,
  type BrushStroke,
  type CanonicalUV,
  type FaceRegion,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { outerSkinUV } from '../packages/domain/src/outer-skin';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import {
  StrokeStabilizer,
  buildMirrorStroke,
  formatBrushDiameter,
  mirrorBrushAngle,
  mirrorCanonicalUV,
  pickPaintedProduct,
  preferredBrushStabilization,
  preferredBrushSymmetry,
  rememberBrushStabilization,
  rememberBrushSymmetry,
} from '../apps/web-studio/src/brush-assist';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

/** Trouve un vrai point UV appartenant à `region` dans le masque canonique. */
function sampleUVInRegion(region: FaceRegion, version: RegionMaskVersion = 'p1-regions-v5'): CanonicalUV {
  const size = 256,
    m = buildMask(face, size, version),
    code = REGION_IDS.indexOf(region) + 1;
  let sx = 0,
    sy = 0,
    n = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (m[y * size + x] === code) {
        sx += x;
        sy += y;
        n++;
      }
  const cx = sx / n,
    cy = sy / n;
  let best = Infinity,
    bx = 0,
    by = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (m[y * size + x] === code) {
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < best) {
          best = d;
          bx = x;
          by = y;
        }
      }
  return { u: (bx + 0.5) / size, v: 1 - (by + 0.5) / size };
}

describe('brush-assist (Lot 2)', () => {
  it('miroite les UV canoniques autour de u = 0,5 et écarte la peau périphérique', () => {
    const mirrored = mirrorCanonicalUV({ u: 0.32, v: 0.54 })!;
    expect(mirrored.u).toBeCloseTo(0.68, 12);
    expect(mirrored.v).toBe(0.54);
    expect(mirrorCanonicalUV({ u: 0.5, v: 0.3 })).toEqual({ u: 0.5, v: 0.3 });
    // Îlot périphérique (outerSkin) : pas de miroir naïf autour de u = 0,5.
    expect(mirrorCanonicalUV(outerSkinUV(0.2, 0.5)!)).toBeNull();
    expect(mirrorBrushAngle(0.4)).toBe(-0.4);
    expect(mirrorBrushAngle(0)).toBe(0);
  });

  it('stabilise une trajectoire bruitée sans modifier le mode direct ni tirer à travers un saut', () => {
    const direct = new StrokeStabilizer();
    expect(direct.step({ u: 0.3, v: 0.5 }, 'off')).toEqual({ u: 0.3, v: 0.5 });
    expect(direct.step({ u: 0.31, v: 0.52 }, 'off')).toEqual({ u: 0.31, v: 0.52 });

    const soft = new StrokeStabilizer();
    expect(soft.step({ u: 0.3, v: 0.5 }, 'soft')).toEqual({ u: 0.3, v: 0.5 });
    const p1 = soft.step({ u: 0.32, v: 0.52 }, 'soft')!;
    expect(p1.u).toBeGreaterThan(0.3);
    expect(p1.u).toBeLessThan(0.32);
    expect(p1.v).toBeGreaterThan(0.5);
    expect(p1.v).toBeLessThan(0.52);

    const steady = new StrokeStabilizer();
    expect(steady.step({ u: 0.4, v: 0.5 }, 'steady')).toEqual({ u: 0.4, v: 0.5 });
    // Sous le rayon de corde (0,0035) : aucun point supplémentaire empilé sur place.
    expect(steady.step({ u: 0.401, v: 0.501 }, 'steady')).toBeNull();
    // Au-delà de la corde : avance doucement vers la cible.
    const pulled = steady.step({ u: 0.42, v: 0.5 }, 'steady')!;
    expect(pulled.u).toBeGreaterThan(0.4);
    expect(pulled.u).toBeLessThan(0.42);
    // Saut d'îlot (> 0,045) : réinitialisation immédiate sans segment fantôme.
    expect(steady.step({ u: 0.7, v: 0.5 }, 'steady')).toEqual({ u: 0.7, v: 0.5 });
  });

  it('finit le trait stabilisé où le pointeur s’est arrêté, au pas du geste', () => {
    for (const mode of ['soft', 'steady'] as const) {
      const stabilizer = new StrokeStabilizer();
      let last = { u: 0.3, v: 0.5 };
      for (let i = 0; i <= 20; i++) last = stabilizer.step({ u: 0.3 + i * 0.002, v: 0.5 }, mode) ?? last;
      const late = 0.34 - last.u;
      expect(late).toBeGreaterThan(mode === 'soft' ? 0.002 : 0.009);
      const tail = stabilizer.settle();
      expect(tail.at(-1)).toEqual({ u: 0.3 + 20 * 0.002, v: 0.5 });
      const steps = [last, ...tail].slice(1).map((point, i) => point.u - [last, ...tail][i]!.u);
      expect(Math.min(...steps)).toBeGreaterThan(0.0008 - 1e-9);
      expect(Math.max(...steps)).toBeLessThan(0.0045);
      // Rattrapé une seule fois.
      expect(stabilizer.settle()).toEqual([]);
    }
  });

  it('laisse une touche être une touche, et le mode direct sans reste', () => {
    const steady = new StrokeStabilizer();
    expect(steady.settle()).toEqual([]);
    steady.step({ u: 0.4, v: 0.5 }, 'steady');
    steady.step({ u: 0.4008, v: 0.5 }, 'steady');
    expect(steady.settle()).toEqual([]);
    const direct = new StrokeStabilizer();
    direct.step({ u: 0.4, v: 0.5 }, 'off');
    direct.step({ u: 0.42, v: 0.5 }, 'off');
    expect(direct.settle()).toEqual([]);
  });

  it('suit un geste rapide sans se recaler d’un coup sur le pointeur', () => {
    const stabilizer = new StrokeStabilizer(),
      points: CanonicalUV[] = [];
    // 0,018 UV par échantillon : le retard dépasserait 0,07 sans borne.
    for (let i = 0; i <= 16; i++) {
      const point = stabilizer.step({ u: 0.3 + i * 0.018, v: 0.5 }, 'steady');
      if (point) points.push(point);
    }
    const steps = points.slice(1).map((point, i) => point.u - points[i]!.u);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan(0.0181);
    expect(0.588 - points.at(-1)!.u).toBeLessThan(0.0451);
  });

  it('reconnaît le bord de la peau et un changement d’îlot', () => {
    const stabilizer = new StrokeStabilizer();
    expect(stabilizer.leaves(null)).toBe(false);
    stabilizer.step({ u: 0.4, v: 0.5 }, 'steady');
    expect(stabilizer.leaves({ u: 0.41, v: 0.5 })).toBe(false);
    expect(stabilizer.leaves(null)).toBe(true);
    expect(stabilizer.leaves({ u: 0.09, v: 0.13 })).toBe(true);
  });

  it('construit un geste miroir valide selon parseLook() et symétrique au rejeu CPU', () => {
    const blush = skinApplicationProduct(catalogEntry('blush-rose')!.product);
    const look = cosmeticSurfaceLook(createStudyLook([blush]));
    const rightUV = sampleUVInRegion('rightCheek');
    const rightLayer = look.layers.find(l => l.productId === blush.id && l.region === 'rightCheek')!;
    const source: BrushStroke = {
      id: 'stroke-right',
      layerId: rightLayer.id,
      mode: 'deposit',
      applicator: 'soft-brush',
      radiusUV: 0.04,
      load: 0.65,
      seed: blush.parameters.seed,
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v2', flow: 1 },
      surface: { model: 'continuous-skin-v1', response: 'cosmetic-surface-v1', layerIds: look.layers.map(l => l.id) },
      samples: [
        { uv: rightUV, pressure: 0.6, angleRad: 0.3, tMs: 0, simulationTick: 0 },
        { uv: { u: rightUV.u + 0.01, v: rightUV.v + 0.01 }, pressure: 0.6, angleRad: 0.3, tMs: 16, simulationTick: 0 },
      ],
    };
    look.strokes.push(source);
    const plan = buildMirrorStroke(source, look, blush, uv => regionAt(face, uv, 'p1-regions-v5'), 'all', 0, 0.65);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.layer.region).toBe('leftCheek');
    expect(plan.stroke.samples[0]!.uv.u).toBeCloseTo(1 - rightUV.u, 6);
    expect(plan.stroke.samples[0]!.angleRad).toBe(-0.3);
    expect(plan.stroke.samples[0]!.tMs).toBe(0);
    expect(plan.stroke.samples[1]!.tMs).toBe(16);

    look.strokes.push(plan.stroke);
    // Validation complète du schéma et de la chronologie.
    const parsed = parseLook(JSON.stringify(look));
    expect(parsed.strokes).toHaveLength(2);

    // Rejeu CPU : les deux joues reçoivent de la matière symétrique.
    const regions = new RegionMasks(face);
    const atlas = new PaintAtlas(1024, regions.mask(parsed), regions.gridsFor(parsed));
    atlas.replay(parsed);
    const leftLayer = parsed.layers.find(l => l.region === 'leftCheek')!;
    const pigmentSum = (id: string) => {
      const buf = atlas.materialFields.get(id);
      if (!buf) return 0;
      let sum = 0;
      for (let i = 0; i < buf.length; i += 4) sum += buf[i]!;
      return sum;
    };
    const rightPigment = pigmentSum(rightLayer.id),
      leftPigment = pigmentSum(leftLayer.id);
    expect(rightPigment).toBeGreaterThan(0);
    expect(leftPigment).toBeGreaterThan(0);
    expect(Math.abs(rightPigment - leftPigment) / Math.max(rightPigment, leftPigment)).toBeLessThan(0.25);
  });

  it('signale les couches manquantes côté miroir sur une étude à allocation différée', () => {
    const fard = skinApplicationProduct(catalogEntry('fard-prune')!.product);
    const base = cosmeticSurfaceLook(createStudyLook([fard]));
    const rightLid = base.layers.find(l => l.region === 'rightEyelid')!;
    const lidUV = sampleUVInRegion('rightEyelid');
    const look = { ...base, layers: [rightLid] };
    const source: BrushStroke = {
      id: 'stroke-lid',
      layerId: rightLid.id,
      mode: 'deposit',
      applicator: 'soft-brush',
      radiusUV: 0.02,
      load: 0.65,
      seed: fard.parameters.seed,
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v2', flow: 1 },
      samples: [{ uv: lidUV, pressure: 0.6, angleRad: 0, tMs: 0, simulationTick: 0 }],
    };
    const plan = buildMirrorStroke(source, look, fard, uv => regionAt(face, uv, 'p1-regions-v5'), 'all', 0, 0.65);
    expect(plan.kind).toBe('missing');
    if (plan.kind === 'missing') expect(plan.regions).toContain('leftEyelid');
  });

  it('formate le diamètre du pinceau en millimètres lisibles', () => {
    expect(formatBrushDiameter(0.006)).toBe('~2,5 mm');
    expect(formatBrushDiameter(0.045)).toBe('~19 mm');
    expect(formatBrushDiameter(0.09)).toBe('~38 mm');
  });

  it('retrouve le dernier produit déposé visible à la pipette et ignore les calques masqués ou gommes', () => {
    const blush = skinApplicationProduct(catalogEntry('blush-rose')!.product);
    const foundation = skinApplicationProduct(catalogEntry('fond-teint-dore')!.product);
    const look = createStudyLook([blush, foundation]);
    const blushCheek = look.layers.find(l => l.productId === blush.id && l.region === 'rightCheek')!;
    const foundationCheek = look.layers.find(l => l.productId === foundation.id && l.region === 'rightCheek')!;
    const pt = sampleUVInRegion('rightCheek');
    look.strokes.push(
      {
        id: 's1',
        layerId: blushCheek.id,
        mode: 'deposit',
        applicator: 'soft-brush',
        radiusUV: 0.04,
        load: 0.65,
        seed: 1,
        samples: [{ uv: pt, pressure: 0.6, angleRad: 0, tMs: 0 }],
      },
      {
        id: 's2',
        layerId: foundationCheek.id,
        mode: 'deposit',
        applicator: 'soft-brush',
        radiusUV: 0.04,
        load: 0.65,
        seed: 2,
        samples: [{ uv: pt, pressure: 0.6, angleRad: 0, tMs: 0 }],
      },
      {
        id: 's3',
        layerId: blushCheek.id,
        mode: 'erase',
        applicator: 'soft-brush',
        radiusUV: 0.04,
        load: 0.65,
        seed: 1,
        samples: [{ uv: pt, pressure: 0.6, angleRad: 0, tMs: 0 }],
      },
    );
    expect(pickPaintedProduct(look, pt, 'rightCheek')?.id).toBe(foundation.id);
    // Calque masqué : la pipette retombe sur le produit visible dessous.
    foundationCheek.visible = false;
    expect(pickPaintedProduct(look, pt, 'rightCheek')?.id).toBe(blush.id);
    // Loin de tout geste : null.
    expect(pickPaintedProduct(look, { u: 0.8, v: 0.8 }, 'leftCheek')).toBeNull();
  });

  describe('préférences locales', () => {
    beforeEach(() => {
      const store = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('désactivées par défaut, mémorisées et tolérantes aux valeurs inconnues', () => {
      expect(preferredBrushSymmetry()).toBe(false);
      expect(preferredBrushStabilization()).toBe('off');
      rememberBrushSymmetry(true);
      rememberBrushStabilization('steady');
      expect(preferredBrushSymmetry()).toBe(true);
      expect(preferredBrushStabilization()).toBe('steady');
      localStorage.setItem('makeup-lab.brush-stabilization.v1', 'invalid');
      expect(preferredBrushStabilization()).toBe('off');
    });
  });
});
