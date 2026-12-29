import { REGION_IDS } from '../../face-canonical/src/model';
import { contactProfile, profileWeight, type BrushContact } from '../../domain/src/brush-contact';
import { APPLICATION_SUBZONES, faceTarget } from '../../domain/src/face-subzones';
import { stencilWeight } from '../../domain/src/brush-stencil';
import type { LayerGrid } from './grid';
import type { Stamp } from './stamps';
import { footprintInverse } from '../../domain/src/skin-width';

const cache = new WeakMap<LayerGrid, Uint32Array>();
/** Scanline raster, shared integer membership by CPU/GPU; no float boundary disagreement. */
export function subzoneCells(
  g: Pick<LayerGrid, 'resolution' | 'x0' | 'y0' | 'width' | 'height'> & { mask?: Uint8Array },
): Uint32Array {
  const result = new Uint32Array(g.width * g.height);
  for (const zone of APPLICATION_SUBZONES)
    for (let y = g.y0; y < g.y0 + g.height; y++) {
      const v = 1 - (y + 0.5) / g.resolution,
        crossings: number[] = [];
      for (let i = 0, j = zone.polygon.length - 1; i < zone.polygon.length; j = i++) {
        const [u, b] = zone.polygon[i]!,
          [a, d] = zone.polygon[j]!;
        if (b! > v !== d! > v) crossings.push(((a! - u!) * (v - b!)) / (d! - b!) + u!);
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const left = Math.max(g.x0, Math.ceil(crossings[i]! * g.resolution - 0.5));
        const right = Math.min(g.x0 + g.width, Math.ceil(crossings[i + 1]! * g.resolution - 0.5));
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
  if (target && !cells) {
    cells = subzoneCells(g);
    cache.set(g, cells);
  }
  const radius = radiusUV * g.resolution,
    cx = stamp.uv.u * g.resolution,
    cy = (1 - stamp.uv.v) * g.resolution;
  const profile = contactProfile(contact),
    stencil =
      contact.model === 'brush-contact-v3' || contact.model === 'brush-contact-v4' ? contact.stencil : undefined,
    c = Math.cos(stamp.angleRad),
    s = Math.sin(stamp.angleRad),
    skin = stamp.footprint && footprintInverse(stamp.footprint);
  return (x: number, y: number) => {
    if (target && !(cells![(y - g.y0) * g.width + x - g.x0]! & target)) return 0;
    let dx = (x + 0.5 - cx) / radius,
      dy = -(y + 0.5 - cy) / radius;
    // brush-contact-v4 : l'écart se lit dans le repère de la peau, où l'empreinte est ronde.
    if (skin) {
      [dx, dy] = [skin[0] * dx + skin[1] * dy, skin[1] * dx + skin[2] * dy];
      if (dx * dx + dy * dy >= 1) return 0;
    }
    const weight = profileWeight(profile, dx, dy, c, s);
    // brush-stencil-v1 : seulement pour brush-contact-v3 ; les contacts v1/v2 gardent leurs bits.
    return stencil ? stencilWeight(stencil, dx, dy, weight) : weight;
  };
}

/** Full brush footprint, including the area outside the paintable mask. Fixed UV grid, no field reads.
 * Aire dans le repère de la peau : un ovale brush-contact-v4 n'y change rien. */
export function contactArea(stamp: Stamp, radiusUV: number, contact?: BrushContact, powder = false) {
  const resolution = 1024,
    radius = radiusUV * resolution,
    cx = stamp.uv.u * resolution,
    cy = (1 - stamp.uv.v) * resolution;
  const profile = contact && contactProfile(contact),
    stencil =
      contact?.model === 'brush-contact-v3' || contact?.model === 'brush-contact-v4' ? contact.stencil : undefined,
    c = Math.cos(stamp.angleRad),
    s = Math.sin(stamp.angleRad);
  let sum = 0;
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++)
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      const dx = (x + 0.5 - cx) / radius,
        dy = -(y + 0.5 - cy) / radius,
        d2 = dx * dx + dy * dy;
      if (d2 >= 1) continue;
      const weight = profile ? profileWeight(profile, dx, dy, c, s) : Math.pow(1 - d2, powder ? 2.8 : 0.7);
      sum += stencil ? stencilWeight(stencil, dx, dy, weight) : weight;
    }
  return sum / resolution ** 2;
}
