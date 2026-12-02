import {
  CATALOG,
  createStudyLook,
  kitFrom,
  setLookFlow,
  type BrowLook,
  type BrushStroke,
  type CanonicalUV,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import {
  buildMask,
  landmarkUV,
  regionCode,
  regionGrid,
  REGION_LANDMARKS,
  type CanonicalFace,
} from '../packages/face-canonical/src/model';
import { FiniteBrushPlan } from '../packages/paint-engine/src/brush-transfer';
import { strokeStamps } from '../packages/paint-engine/src/stamps';

export type BrowRegion = 'rightEyebrow' | 'leftEyebrow';
export const BROW_FIXTURE_PRODUCTS = { pencil: 'crayon-sourcils-brun-fonce', gel: 'gel-sourcils-transparent' } as const;
export const BROW_FIXTURE_REGIONS = ['rightEyebrow', 'leftEyebrow'] as const;
/** Mean canonical UV, shared by node tests and browser proofs; no filesystem or saved-study access. */
export function browCentre(face: CanonicalFace, region: BrowRegion): CanonicalUV {
  const ids = REGION_LANDMARKS[region]!;
  return ids
    .map(id => landmarkUV(face, id))
    .reduce((sum, p) => ({ u: sum.u + p.u / ids.length, v: sum.v + p.v / ids.length }), { u: 0, v: 0 });
}
/** Interior centreline, from the outside to the inside of the anatomical brow. */
export function browPath(face: CanonicalFace, region: BrowRegion): CanonicalUV[] {
  const ids = REGION_LANDMARKS[region]!,
    centre = browCentre(face, region);
  return ids.slice(0, 5).map((id, index) => {
    const upper = landmarkUV(face, id),
      lower = landmarkUV(face, ids[9 - index]!);
    return { u: (upper.u + lower.u) * 0.425 + centre.u * 0.15, v: (upper.v + lower.v) * 0.425 + centre.v * 0.15 };
  });
}

/** Twelve deliberate deposits at tick 0; each recorded load follows the finite tool budget. */
export function browCosmeticsFixture(
  face: CanonicalFace,
  phase: 'empty' | 'pencil' | 'gel' = 'gel',
  size = 1024,
): BrowLook {
  const look = setLookFlow(createStudyLook(kitFrom(CATALOG, Object.values(BROW_FIXTURE_PRODUCTS))), false) as BrowLook;
  look.id = 'brow-cosmetics-fixture-v1';
  look.createdAt = '2026-11-02T12:00:00.000Z';
  look.title = 'Sourcils synthétiques · crayon et gel';
  for (const product of look.products) look.brushReserves[product.id] = 1;
  if (phase === 'empty') return look;
  const mask = buildMask(face, size, 'p1-regions-v3');
  const grids = new Map(
    BROW_FIXTURE_REGIONS.map(region => [region, regionGrid(face, 'p1-regions-v3', region, size * 2)]),
  );
  const add = (kind: 'pencil' | 'gel', region: BrowRegion, path: CanonicalUV[], index: number) => {
    const product = look.products.find(p => p.id === BROW_FIXTURE_PRODUCTS[kind])!,
      layer = look.layers.find(l => l.productId === product.id && l.region === region)!;
    const stroke: BrushStroke = {
      id: `brow-${kind}-${region}-${index}`,
      layerId: layer.id,
      mode: 'deposit',
      applicator: 'precision-tip',
      radiusUV: kind === 'pencil' ? 0.004 : 0.013,
      load: look.brushReserves[product.id]!,
      seed: product.parameters.seed,
      contact: { model: 'brush-contact-v1', brush: kind === 'pencil' ? 'brow-pencil' : 'spoolie', target: 'all' },
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v1', flow: 1 },
      samples: path.map((uv, i) => ({
        uv,
        pressure: 0.9,
        angleRad: kind === 'pencil' ? 0.8 : 0,
        tMs: i * (kind === 'pencil' ? 90 : 130),
        simulationTick: 0,
      })),
    };
    const plan = new FiniteBrushPlan(size, mask, regionCode(region), stroke, product, grids.get(region));
    plan.append(strokeStamps(stroke.samples, stroke.radiusUV, stroke.contact));
    look.brushReserves[product.id] = plan.report.remaining;
    look.strokes.push(stroke);
  };
  for (const region of BROW_FIXTURE_REGIONS) {
    const centre = browCentre(face, region);
    for (const [i, point] of browPath(face, region).entries()) {
      const u = point.u * 0.8 + centre.u * 0.2,
        v = point.v * 0.8 + centre.v * 0.2;
      add(
        'pencil',
        region,
        [
          { u: u - 0.002, v: v - 0.003 },
          { u: u + 0.002, v: v + 0.003 },
        ],
        i,
      );
    }
  }
  if (phase === 'gel') for (const region of BROW_FIXTURE_REGIONS) add('gel', region, browPath(face, region), 0);
  return parseLook(JSON.stringify(look)) as BrowLook;
}
