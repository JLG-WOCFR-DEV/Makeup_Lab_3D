import { REGION_IDS } from '../../face-canonical/src/model';
import { contactWeight, type BrushContact } from '../../domain/src/brush-contact';
import { APPLICATION_SUBZONES, faceTarget } from '../../domain/src/face-subzones';
import type { LayerGrid } from './grid';
import type { Stamp } from './stamps';

const cache = new WeakMap<LayerGrid, Uint32Array>();
/** Scanline raster, shared integer membership by CPU/GPU; no float boundary disagreement. */
export function subzoneCells(g: Pick<LayerGrid, 'resolution' | 'x0' | 'y0' | 'width' | 'height'> & { mask?: Uint8Array }): Uint32Array {
  const result = new Uint32Array(g.width * g.height);
  for (const zone of APPLICATION_SUBZONES) for (let y = g.y0; y < g.y0 + g.height; y++) {
    const v = 1 - (y + .5) / g.resolution, crossings: number[] = [];
    for (let i = 0, j = zone.polygon.length - 1; i < zone.polygon.length; j = i++) {
      const [u, b] = zone.polygon[i]!, [a, d] = zone.polygon[j]!;
      if ((b! > v) !== (d! > v)) crossings.push((a! - u!) * (v - b!) / (d! - b!) + u!);
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const left = Math.max(g.x0, Math.ceil(crossings[i]! * g.resolution - .5));
      const right = Math.min(g.x0 + g.width, Math.ceil(crossings[i + 1]! * g.resolution - .5));
      for (let x = left; x < right; x++) {
        const index = (y - g.y0) * g.width + x - g.x0;
        if (!g.mask || zone.regions.includes(REGION_IDS[g.mask[index]! - 1]!)) result[index]! |= zone.bit;
      }
    }
  }
  return result;
}
export function contactKernel(contact: BrushContact, stamp: Stamp, radiusUV: number, g: LayerGrid) {
  const target = faceTarget(contact.target).bits;
  let cells = target ? cache.get(g) : undefined;
  if (target && !cells) { cells = subzoneCells(g); cache.set(g, cells); }
  const radius = radiusUV * g.resolution, cx = stamp.uv.u * g.resolution, cy = (1 - stamp.uv.v) * g.resolution;
  return (x: number, y: number) => {
    if (target && !(cells![(y - g.y0) * g.width + x - g.x0]! & target)) return 0;
    return contactWeight(contact.brush, (x + .5 - cx) / radius, -(y + .5 - cy) / radius, stamp.angleRad);
  };
}
