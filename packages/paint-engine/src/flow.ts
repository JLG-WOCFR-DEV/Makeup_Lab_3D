import type { CosmeticProduct, FlowEvent, MakeupLook } from '../../domain/src';
import { FILM_HZ, filmProfile, wetFraction } from './film';
import type { LayerTile } from './layout';
export const FLOW_NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

/** Frozen normalized UV²/s, not measured cosmetic coefficients. */
export function flowProfile(product: CosmeticProduct) {
  return { diffusivity: product.family === 'powder' ? 0 : (product.family === 'gloss' ? 8e-6 : 2e-6) *
    product.parameters.spread * (1 - .8 * product.parameters.viscosity) };
}
export const flowEvents = (look: MakeupLook): FlowEvent[] => look.schemaVersion === '0.4.0' || look.schemaVersion === '0.5.0' ? look.simulation.flowEvents : [];
export const flowEnabled = (events: FlowEvent[], tick: number) => events.filter(event => event.tick <= tick).at(-1)?.enabled ?? false;

/** Inactive intervals keep the historical analytical drying; active steps are fixed at 1/30 s. */
export function* flowIntervals(from: number, target: number, events: FlowEvent[]) {
  let cursor = from;
  while (cursor < target) {
    const enabled = flowEnabled(events, cursor), end = Math.min(target, events.find(event => event.tick > cursor)?.tick ?? target);
    if (enabled) { while (cursor < end) { cursor++; yield { tick: cursor, flow: true }; } }
    else { cursor = end; yield { tick: cursor, flow: false }; }
  }
}

/** Synchronous conservative donor flux: all neighbors read the immutable old field. */
export function flowLayer(data: Float32Array, scratch: Float32Array, tile: LayerTile, size: number, mask: Uint8Array, product: CosmeticProduct) {
  const profile = filmProfile(product), k = flowProfile(product).diffusivity * size * size / FILM_HZ;
  const decay = Math.exp(-profile.dryingRate / FILM_HZ), rowEnd = tile.x + tile.width;
  if (k === 0 && decay === 1) return;
  for (let y = tile.y; y < tile.y + tile.height; y++) for (let x = tile.x; x < rowEnd; x++) {
    const cell = y * size + x, at = cell * 4;
    let p = data[at]!, b = data[at + 1]!, v = data[at + 2]!, ledger = data[at + 3]!;
    if (k > 0 && mask[cell] === tile.regionCode) {
      const ownH = p + b + v;
      for (const [dx, dy] of FLOW_NEIGHBORS) {
        const nx = x + dx!, ny = y + dy!;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size || mask[ny * size + nx] !== tile.regionCode) continue;
        const neighbor = (ny * size + nx) * 4, neighborH = data[neighbor]! + data[neighbor + 1]! + data[neighbor + 2]!;
        const outgoing = ownH >= neighborH, donor = outgoing ? at : neighbor, donorH = outgoing ? ownH : neighborH;
        const wet = wetFraction(data[donor + 2]!, donorH, profile.vehicle);
        // Four outgoing faces each remove at most 24% of the donor amount.
        const fraction = Math.min(.24, k * wet * wet) * Math.abs(ownH - neighborH) / Math.max(donorH, 1e-20) * (outgoing ? -1 : 1);
        p += data[donor]! * fraction; b += data[donor + 1]! * fraction;
        const vehicle = data[donor + 2]! * fraction; v += vehicle; ledger += vehicle;
      }
    }
    scratch[at] = p; scratch[at + 1] = b; scratch[at + 2] = v * decay; scratch[at + 3] = ledger;
  }
  for (let y = tile.y; y < tile.y + tile.height; y++) {
    const from = (y * size + tile.x) * 4; data.set(scratch.subarray(from, from + tile.width * 4), from);
  }
}
