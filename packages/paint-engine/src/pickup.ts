import type { BrushContact } from '../../domain/src/brush-contact';
import { contactKernel } from './contact';
import type { CosmeticProduct } from '../../domain/src';
import { uniformGrid, type LayerGrid } from './grid';
import { brushCapacity } from './brush-transfer';
import { filmProfile, wetFraction } from './film';
import type { Stamp } from './stamps';

/** Normalized UV-area quantities: carried L/P/B/V then removed L/P/B/V. */
export const TOOL_CHANNELS = ['legacy', 'pigment', 'binder', 'vehicle', 'removedLegacy', 'removedPigment', 'removedBinder', 'removedVehicle'] as const;
export const toolAmount = (values: ArrayLike<number>, from = 0) => values[from]! + values[from + 1]! + values[from + 2]! + values[from + 3]!;
export function pickupProfile(product: CosmeticProduct) {
  const powder = product.family === 'powder', gloss = product.family === 'gloss';
  return { pickupRate: (powder ? 6 : gloss ? 5 : 3) * (1 - .65 * product.parameters.adhesion),
    releaseRate: (powder ? 8 : gloss ? 8 : 5) * (.5 + .5 * product.parameters.spread) * (1 - .6 * product.parameters.viscosity) };
}
export const pickupDuration = (stamps: Stamp[], index: number) => index === 0 ? 1 / 60 : Math.min(.05, Math.max(1 / 240, (stamps[index]!.tMs - stamps[index - 1]!.tMs) / 1000));
export function cleanTool(values: Float32Array) {
  for (let c = 0; c < 4; c++) { values[c + 4] = values[c + 4]! + values[c]!; values[c] = 0; }
}

/** Three local passes, no neighboring reads. The retained tool survives stroke boundaries. */
export function pickupStamp(legacy: Float32Array | undefined, material: Float32Array | undefined, tool: Float32Array,
  size: number, mask: Uint8Array, region: number, stamp: Stamp, radiusUV: number, product: CosmeticProduct, dt: number, grid?: LayerGrid, contact?: BrushContact) {
  // A layer grid at its own resolution (atlas-density-v1), or the whole uniform atlas.
  const g = grid ?? uniformGrid(size, mask), resolution = g.resolution;
  const area = resolution * resolution, radius = radiusUV * resolution, cx = stamp.uv.u * resolution, cy = (1 - stamp.uv.v) * resolution;
  if (tool[0]! > 0 && !legacy || tool[1]! + tool[2]! + tool[3]! > 0 && !material) throw new Error('Champ de destination absent pour la matière de l’estompeur.');
  const powder = product.family === 'powder', profile = pickupProfile(product), film = filmProfile(product);
  const releaseFraction = Math.min(.5, 1 - Math.exp(-profile.releaseRate * stamp.pressure * dt));
  const pickupFraction = 1 - Math.exp(-profile.pickupRate * stamp.pressure * dt);
  const kernel = contact && contactKernel(contact, stamp, radiusUV, g);
  const visit = (work: (i: number, weight: number) => void) => {
    for (let y = Math.max(g.y0, Math.floor(cy - radius)); y <= Math.min(g.y0 + g.height - 1, Math.ceil(cy + radius)); y++) {
      for (let x = Math.max(g.x0, Math.floor(cx - radius)); x <= Math.min(g.x0 + g.width - 1, Math.ceil(cx + radius)); x++) {
        const i = (y - g.y0) * g.width + x - g.x0; if (g.mask[i] !== region) continue;
        const d = Math.hypot(x + .5 - cx, y + .5 - cy) / radius;
        if (d < 1) work(i, (kernel ? kernel(x, y) : Math.pow(1 - d * d, powder ? 2.8 : .7)));
      }
    }
  };
  let weightSum = 0; visit((_i, weight) => { weightSum += weight; });
  if (!weightSum) return;
  const released = Array.from({ length: 4 }, (_, c) => tool[c]! * releaseFraction), requested = [0, 0, 0, 0];
  const carried = Array.from({ length: 4 }, (_, c) => tool[c]! - released[c]!);
  const fractionAt = (i: number, weight: number) => {
    const at = i * 4, p = material?.[at] ?? 0, b = material?.[at + 1] ?? 0, v = material?.[at + 2] ?? 0;
    const wet = wetFraction(v, p + b + v, film.vehicle);
    // Historical scalar paint has no recorded drying state; use its original mobility.
    return { legacy: pickupFraction * weight, film: pickupFraction * weight * film.smudgeMobility * (powder ? 1 : .1 + .9 * wet) };
  };
  visit((i, weight) => {
    const at = i * 4, scale = weight * area / weightSum;
    if (legacy) legacy[i] = legacy[i]! + released[0]! * scale;
    if (material) {
      for (let c = 0; c < 3; c++) material[at + c] = material[at + c]! + released[c + 1]! * scale;
      material[at + 3] = material[at + 3]! + released[3]! * scale;
    }
    const fraction = fractionAt(i, weight);
    requested[0] = requested[0]! + (legacy?.[i] ?? 0) * fraction.legacy / area;
    for (let c = 0; c < 3; c++) requested[c + 1] = requested[c + 1]! + (material?.[at + c] ?? 0) * fraction.film / area;
  });
  const capacity = Math.max(0, brushCapacity(product) - toolAmount(carried));
  const ratio = Math.min(1, capacity / Math.max(toolAmount(requested), 1e-20));
  visit((i, weight) => {
    const at = i * 4, fraction = fractionAt(i, weight);
    if (legacy) legacy[i] = legacy[i]! - legacy[i]! * fraction.legacy * ratio;
    if (material) {
      const movedVehicle = material[at + 2]! * fraction.film * ratio;
      for (let c = 0; c < 3; c++) material[at + c] = material[at + c]! - material[at + c]! * fraction.film * ratio;
      material[at + 3] = material[at + 3]! - movedVehicle;
    }
  });
  for (let c = 0; c < 4; c++) tool[c] = carried[c]! + requested[c]! * ratio;
}
