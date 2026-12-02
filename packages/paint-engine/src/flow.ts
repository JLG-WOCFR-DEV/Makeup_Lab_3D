import type { CosmeticProduct, FlowEvent, MakeupLook } from '../../domain/src';
import { uniformGrid, type LayerGrid } from './grid';
import { hasFlow } from '../../domain/src';
import { FILM_HZ, filmProfile, wetFraction } from './film';
import type { LayerTile } from './layout';
export const FLOW_NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/** Frozen normalized UV²/s, not measured cosmetic coefficients. */
export function flowProfile(product: CosmeticProduct) {
  return {
    diffusivity:
      product.family === 'powder'
        ? 0
        : (product.family === 'gloss' ? 8e-6 : 2e-6) *
          product.parameters.spread *
          (1 - 0.8 * product.parameters.viscosity),
  };
}
export const flowEvents = (look: MakeupLook): FlowEvent[] => (hasFlow(look) ? look.simulation.flowEvents : []);
export const flowEnabled = (events: FlowEvent[], tick: number) =>
  events.filter(event => event.tick <= tick).at(-1)?.enabled ?? false;

/** Contiguous intervals at the same setting, bounded by the recorded changes. */
export function* flowSpans(from: number, target: number, events: FlowEvent[]) {
  let cursor = from;
  while (cursor < target) {
    const end = Math.min(target, events.find(event => event.tick > cursor)?.tick ?? target);
    yield { tick: end, flow: flowEnabled(events, cursor) };
    cursor = end;
  }
}

/** Inactive intervals keep the historical analytical drying; active steps are fixed at 1/30 s. */
export function* flowIntervals(from: number, target: number, events: FlowEvent[]) {
  let tick = from;
  for (const span of flowSpans(from, target, events)) {
    if (span.flow) {
      while (tick < span.tick) yield { tick: ++tick, flow: true };
    } else {
      tick = span.tick;
      yield span;
    }
  }
}

export function flowCoefficients(product: CosmeticProduct, size: number) {
  const film = filmProfile(product);
  return {
    k: (flowProfile(product).diffusivity * size * size) / FILM_HZ,
    decay: Math.exp(-film.dryingRate / FILM_HZ),
    initialVehicle: film.vehicle,
  };
}

/** Synchronous conservative donor flux: all neighbors read the immutable old field. */
export function flowLayer(
  data: Float32Array,
  scratch: Float32Array,
  tile: LayerTile,
  size: number,
  mask: Uint8Array,
  product: CosmeticProduct,
) {
  flowGrid(data, scratch, tile, uniformGrid(size, mask), product);
}
/** Same donor flux on a layer grid: `tile` bounds the update, the grid gives storage, mask and resolution. */
export function flowGrid(
  data: Float32Array,
  scratch: Float32Array,
  tile: LayerTile,
  g: LayerGrid,
  product: CosmeticProduct,
) {
  const mask = g.mask;
  const { k, decay, initialVehicle } = flowCoefficients(product, g.resolution);
  const rowEnd = tile.x + tile.width;
  if (k === 0 && decay === 1) return;
  for (let y = tile.y; y < tile.y + tile.height; y++)
    for (let x = tile.x; x < rowEnd; x++) {
      const cell = (y - g.y0) * g.width + x - g.x0,
        at = cell * 4;
      let p = data[at]!,
        b = data[at + 1]!,
        v = data[at + 2]!,
        ledger = data[at + 3]!;
      if (k > 0 && mask[cell] === tile.regionCode) {
        const ownH = p + b + v;
        for (const [dx, dy] of FLOW_NEIGHBORS) {
          const nx = x + dx!,
            ny = y + dy!;
          if (
            nx < g.x0 ||
            nx >= g.x0 + g.width ||
            ny < g.y0 ||
            ny >= g.y0 + g.height ||
            mask[(ny - g.y0) * g.width + nx - g.x0] !== tile.regionCode
          )
            continue;
          const neighbor = ((ny - g.y0) * g.width + nx - g.x0) * 4,
            neighborH = data[neighbor]! + data[neighbor + 1]! + data[neighbor + 2]!;
          const outgoing = ownH >= neighborH,
            donor = outgoing ? at : neighbor,
            donorH = outgoing ? ownH : neighborH;
          const wet = wetFraction(data[donor + 2]!, donorH, initialVehicle);
          // Four outgoing faces each remove at most 24% of the donor amount.
          const fraction =
            ((Math.min(0.24, k * wet * wet) * Math.abs(ownH - neighborH)) / Math.max(donorH, 1e-20)) *
            (outgoing ? -1 : 1);
          p += data[donor]! * fraction;
          b += data[donor + 1]! * fraction;
          const vehicle = data[donor + 2]! * fraction;
          v += vehicle;
          ledger += vehicle;
        }
      }
      scratch[at] = p;
      scratch[at + 1] = b;
      scratch[at + 2] = v * decay;
      scratch[at + 3] = ledger;
    }
  for (let y = tile.y; y < tile.y + tile.height; y++) {
    const from = ((y - g.y0) * g.width + tile.x - g.x0) * 4;
    data.set(scratch.subarray(from, from + tile.width * 4), from);
  }
}
