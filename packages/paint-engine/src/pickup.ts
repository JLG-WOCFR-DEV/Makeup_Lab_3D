import type { BrushContact } from '../../domain/src/brush-contact';
import { footprintArea, footprintReach } from '../../domain/src/skin-width';
import { contactKernel, contactArea } from './contact';
import type { CosmeticProduct } from '../../domain/src';
import { uniformGrid, type LayerGrid } from './grid';
import { brushCapacity } from './brush-transfer';
import { filmProfile, wetFraction } from './film';
import { micellarProfile } from './micellar-cotton';
import type { Stamp } from './stamps';

export type PickupModel = 'brush-pickup-v1' | 'brush-pickup-v2' | 'micellar-cotton-v1';

/** Normalized UV-area quantities: carried L/P/B/V then removed L/P/B/V. */
export const TOOL_CHANNELS = [
  'legacy',
  'pigment',
  'binder',
  'vehicle',
  'removedLegacy',
  'removedPigment',
  'removedBinder',
  'removedVehicle',
] as const;
export const toolAmount = (values: ArrayLike<number>, from = 0) =>
  values[from]! + values[from + 1]! + values[from + 2]! + values[from + 3]!;
export function pickupProfile(
  product: CosmeticProduct,
  model: 'brush-pickup-v1' | 'brush-pickup-v2' = 'brush-pickup-v1',
) {
  const powder = product.family === 'powder',
    gloss = product.family === 'gloss';
  if (model === 'brush-pickup-v2')
    return {
      pickupRate: (powder ? 12 : 10) * (1 - 0.35 * product.parameters.adhesion),
      releaseRate: 9 * (0.5 + 0.5 * product.parameters.spread) * (1 - 0.35 * product.parameters.viscosity),
      dryMobility: 0.65,
    };
  return {
    dryMobility: 0.1,
    pickupRate: (powder ? 6 : gloss ? 5 : 3) * (1 - 0.65 * product.parameters.adhesion),
    releaseRate:
      (powder ? 8 : gloss ? 8 : 5) * (0.5 + 0.5 * product.parameters.spread) * (1 - 0.6 * product.parameters.viscosity),
  };
}
export const pickupDuration = (stamps: Stamp[], index: number) =>
  index === 0 ? 1 / 60 : Math.min(0.05, Math.max(1 / 240, (stamps[index]!.tMs - stamps[index - 1]!.tMs) / 1000));
export function cleanTool(values: Float32Array) {
  for (let c = 0; c < 4; c++) {
    values[c + 4] = values[c + 4]! + values[c]!;
    values[c] = 0;
  }
}

/** Three local passes, no neighboring reads. The retained tool survives stroke boundaries. */
export function pickupStamp(
  legacy: Float32Array | undefined,
  material: Float32Array | undefined,
  tool: Float32Array,
  size: number,
  mask: Uint8Array,
  region: number,
  stamp: Stamp,
  radiusUV: number,
  product: CosmeticProduct,
  dt: number,
  grid?: LayerGrid,
  contact?: BrushContact,
  model: PickupModel = 'brush-pickup-v1',
) {
  // A layer grid at its own resolution (atlas-density-v1), or the whole uniform atlas.
  const g = grid ?? uniformGrid(size, mask),
    resolution = g.resolution;
  const area = resolution * resolution,
    radius = radiusUV * resolution,
    cx = stamp.uv.u * resolution,
    cy = (1 - stamp.uv.v) * resolution;
  if ((tool[0]! > 0 && !legacy) || (tool[1]! + tool[2]! + tool[3]! > 0 && !material))
    throw new Error('Champ de destination absent pour la matière de l’estompeur.');
  const powder = product.family === 'powder',
    cotton = model === 'micellar-cotton-v1',
    micellar = cotton ? micellarProfile(product) : null,
    profile = micellar ?? pickupProfile(product),
    film = filmProfile(product);
  const releaseFraction = Math.min(0.5, 1 - Math.exp(-profile.releaseRate * stamp.pressure * dt));
  const pickupFraction = 1 - Math.exp(-profile.pickupRate * stamp.pressure * dt);
  const kernel = contact && contactKernel(contact, stamp, radiusUV, g);
  const visit = (work: (i: number, weight: number) => void) => {
    for (
      let y = Math.max(g.y0, Math.floor(cy - radius));
      y <= Math.min(g.y0 + g.height - 1, Math.ceil(cy + radius));
      y++
    ) {
      for (
        let x = Math.max(g.x0, Math.floor(cx - radius));
        x <= Math.min(g.x0 + g.width - 1, Math.ceil(cx + radius));
        x++
      ) {
        const i = (y - g.y0) * g.width + x - g.x0;
        if (g.mask[i] !== region) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
        if (d < 1) work(i, kernel ? kernel(x, y) : Math.pow(1 - d * d, powder ? 2.8 : 0.7));
      }
    }
  };
  let weightSum = 0;
  visit((_i, weight) => {
    weightSum += weight;
  });
  if (!weightSum) return;
  const released = Array.from({ length: 4 }, (_, c) => tool[c]! * releaseFraction),
    requested = [0, 0, 0, 0];
  const carried = Array.from({ length: 4 }, (_, c) => tool[c]! - released[c]!);
  const fractionAt = (i: number, weight: number) => {
    const at = i * 4,
      p = material?.[at] ?? 0,
      b = material?.[at + 1] ?? 0,
      v = material?.[at + 2] ?? 0;
    const wet = wetFraction(v, p + b + v, film.vehicle);
    // Historical scalar paint has no recorded drying state; use its original mobility.
    return {
      legacy: pickupFraction * weight,
      film:
        pickupFraction *
        weight *
        (micellar ? micellar.mobility : film.smudgeMobility) *
        (powder ? 1 : micellar ? micellar.dryMobility + (1 - micellar.dryMobility) * wet : 0.1 + 0.9 * wet),
    };
  };
  visit((i, weight) => {
    const at = i * 4,
      scale = (weight * area) / weightSum;
    if (legacy) legacy[i] = legacy[i]! + released[0]! * scale;
    if (material) {
      for (let c = 0; c < 3; c++) material[at + c] = material[at + c]! + released[c + 1]! * scale;
      material[at + 3] = material[at + 3]! + released[3]! * scale;
    }
    const fraction = fractionAt(i, weight);
    requested[0] = requested[0]! + ((legacy?.[i] ?? 0) * fraction.legacy) / area;
    for (let c = 0; c < 3; c++)
      requested[c + 1] = requested[c + 1]! + ((material?.[at + c] ?? 0) * fraction.film) / area;
  });
  const capacity = Math.max(0, (micellar ? micellar.capacity : brushCapacity(product)) - toolAmount(carried));
  const ratio = Math.min(1, capacity / Math.max(toolAmount(requested), 1e-20));
  visit((i, weight) => {
    const at = i * 4,
      fraction = fractionAt(i, weight);
    if (legacy) legacy[i] = legacy[i]! - legacy[i]! * fraction.legacy * ratio;
    if (material) {
      const movedVehicle = material[at + 2]! * fraction.film * ratio;
      for (let c = 0; c < 3; c++) material[at + c] = material[at + c]! - material[at + c]! * fraction.film * ratio;
      material[at + 3] = material[at + 3]! - movedVehicle;
    }
  });
  for (let c = 0; c < 4; c++) tool[c] = carried[c]! + requested[c]! * ratio;
}

export interface PickupSurface {
  legacy: Float32Array;
  material: Float32Array;
  region: number;
  grid: LayerGrid;
}
/** continuous-skin-v1: one UV-normalized weight and one finite budget across all region grids. */
export function pickupSurfaceStamp(
  surfaces: PickupSurface[],
  tool: Float32Array,
  stamp: Stamp,
  radiusUV: number,
  product: CosmeticProduct,
  dt: number,
  contact?: BrushContact,
  model: PickupModel = 'brush-pickup-v1',
) {
  const cotton = model === 'micellar-cotton-v1',
    micellar = cotton ? micellarProfile(product) : null,
    profile = micellar ?? pickupProfile(product, model === 'micellar-cotton-v1' ? 'brush-pickup-v2' : model),
    film = filmProfile(product),
    powder = product.family === 'powder';
  const releaseFraction = Math.min(0.5, 1 - Math.exp(-profile.releaseRate * stamp.pressure * dt));
  const pickupFraction = 1 - Math.exp(-profile.pickupRate * stamp.pressure * dt);
  const visit = (work: (surface: PickupSurface, i: number, weight: number, area: number) => void) => {
    for (const surface of surfaces) {
      const g = surface.grid,
        // brush-contact-v4 : quantités comptées dans le repère de la peau, comme la réserve de dépôt.
        area = g.resolution ** 2 * footprintArea(stamp),
        radius = radiusUV * g.resolution,
        cx = stamp.uv.u * g.resolution,
        cy = (1 - stamp.uv.v) * g.resolution;
      const [reachX, reachY] = footprintReach(stamp, radius);
      const kernel = contact && contactKernel(contact, stamp, radiusUV, g);
      for (
        let y = Math.max(g.y0, Math.floor(cy - reachY));
        y <= Math.min(g.y0 + g.height - 1, Math.ceil(cy + reachY));
        y++
      )
        for (
          let x = Math.max(g.x0, Math.floor(cx - reachX));
          x <= Math.min(g.x0 + g.width - 1, Math.ceil(cx + reachX));
          x++
        ) {
          const i = (y - g.y0) * g.width + x - g.x0;
          if (g.mask[i] !== surface.region) continue;
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
          if (d < 1 || stamp.footprint)
            work(surface, i, kernel ? kernel(x, y) : Math.pow(1 - d * d, powder ? 2.8 : 0.7), area);
        }
    }
  };
  let weightArea = 0;
  visit((_s, _i, w, area) => {
    weightArea += w / area;
  });
  if (!weightArea) return;
  const footprint =
    model === 'brush-pickup-v2' || cotton
      ? Math.max(weightArea, contactArea(stamp, radiusUV, contact, powder))
      : weightArea;
  const contactFraction = weightArea / footprint;
  const released = Array.from({ length: 4 }, (_, c) => tool[c]! * releaseFraction * contactFraction),
    requested = [0, 0, 0, 0];
  const remaining = Array.from({ length: 4 }, (_, c) => tool[c]! - released[c]!);
  const fractions = (s: PickupSurface, i: number, weight: number) => {
    const a = i * 4,
      total = s.material[a]! + s.material[a + 1]! + s.material[a + 2]!;
    const wet = wetFraction(s.material[a + 2]!, total, film.vehicle);
    const baseMobility = micellar
      ? micellar.mobility
      : model === 'brush-pickup-v2'
        ? Math.max(0.6, film.smudgeMobility)
        : film.smudgeMobility;
    return [
      pickupFraction * weight,
      pickupFraction * weight * baseMobility * (powder ? 1 : profile.dryMobility + (1 - profile.dryMobility) * wet),
    ];
  };
  visit((s, i, weight, area) => {
    const a = i * 4,
      scale = weight / weightArea;
    s.legacy[i] = s.legacy[i]! + released[0]! * scale;
    for (let c = 0; c < 3; c++) s.material[a + c] = s.material[a + c]! + released[c + 1]! * scale;
    s.material[a + 3] = s.material[a + 3]! + released[3]! * scale;
    const [legacy, film] = fractions(s, i, weight);
    requested[0]! += (s.legacy[i]! * legacy!) / area;
    for (let c = 0; c < 3; c++) requested[c + 1]! += (s.material[a + c]! * film!) / area;
  });
  const ratio = Math.min(
    1,
    Math.max(0, (micellar ? micellar.capacity : brushCapacity(product)) - toolAmount(remaining)) /
      Math.max(toolAmount(requested), 1e-20),
  );
  visit((s, i, weight) => {
    const a = i * 4,
      [legacy, film] = fractions(s, i, weight),
      movedVehicle = s.material[a + 2]! * film! * ratio;
    s.legacy[i] = s.legacy[i]! * (1 - legacy! * ratio);
    for (let c = 0; c < 3; c++) s.material[a + c] = s.material[a + c]! * (1 - film! * ratio);
    s.material[a + 3] = s.material[a + 3]! - movedVehicle;
  });
  for (let c = 0; c < 4; c++) tool[c] = remaining[c]! + requested[c]! * ratio;
}
