import { createFilmLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { FiniteBrushPlan } from '../packages/paint-engine/src/brush-transfer';
import { strokeStamps } from '../packages/paint-engine/src/stamps';
import { REGION_IDS } from '../packages/face-canonical/src/model';

/** Explicit synthetic input, including four historical strokes and sixteen new ones. */
export function projectFixture(mask: Uint8Array) {
  const look = createFilmLook();
  look.title = 'Vérification de persistance · 20 gestes';
  for (let i = 0; i < 20; i++) {
    const layer = look.layers[i % 6]!,
      product = look.products.find(p => p.id === layer.productId)!;
    const u = layer.region === 'leftCheek' ? 0.73 : layer.region === 'rightCheek' ? 0.27 : 0.5;
    const v = layer.region.includes('Cheek') ? 0.47 : layer.region === 'upperLip' ? 0.335 : 0.28;
    const stroke: BrushStroke = {
      id: `project-proof-${i}`,
      layerId: layer.id,
      radiusUV: 0.025,
      load: i >= 4 ? look.brushReserves[product.id]! : 0.65,
      mode: 'deposit',
      seed: product.parameters.seed,
      applicator: 'precision-tip',
      samples: [0, 1].map(n => ({
        uv: { u: u + n * 0.01, v },
        pressure: 0.6,
        tMs: n * 50,
        angleRad: 0,
        ...(i >= 4 ? { simulationTick: i * 6 + n } : {}),
      })),
      ...(i >= 4 ? { material: { model: 'surface-film-v1' }, transfer: { model: 'finite-brush-v1', flow: 1 } } : {}),
    };
    look.strokes.push(stroke);
    if (stroke.transfer) {
      const budget = new FiniteBrushPlan(1024, mask, REGION_IDS.indexOf(layer.region) + 1, stroke, product);
      budget.append(strokeStamps(stroke.samples, stroke.radiusUV), 0);
      look.brushReserves[product.id] = budget.report.remaining;
    }
  }
  look.simulation.tick = 600;
  return parseLook(JSON.stringify(look));
}
