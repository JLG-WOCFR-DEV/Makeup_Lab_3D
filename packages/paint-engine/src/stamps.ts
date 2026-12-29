import { BRUSH_CONTACTS, type BrushContact } from '../../domain/src/brush-contact';
import type { BrushSample } from '../../domain/src';
import { footprintInverse, type SkinFootprint } from '../../domain/src/skin-width';

export interface Stamp extends BrushSample {
  weight: number;
}

const ROUND: SkinFootprint = [1, 0, 1];
const between = (a: SkinFootprint, b: SkinFootprint, t: number): SkinFootprint => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Fixed UV spacing makes replay independent of pointer event density. */
export function strokeStamps(samples: BrushSample[], radius: number, contact?: BrushContact): Stamp[] {
  if (!samples.length) return [];
  const spacing = Math.max(radius * (contact ? BRUSH_CONTACTS[contact.brush].spacing : 0.22), 1 / 4096);
  const stamps: Stamp[] = [{ ...samples[0]!, weight: 1 }];
  let remaining = spacing;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!,
      b = samples[i]!;
    // brush-contact-v4 : espacement constant sur la peau, donc autant de matière au millimètre partout.
    const from = a.footprint ?? ROUND,
      to = b.footprint ?? ROUND,
      shaped = !!(a.footprint || b.footprint),
      du = b.uv.u - a.uv.u,
      dv = b.uv.v - a.uv.v;
    let length = Math.hypot(du, dv);
    if (shaped) {
      const skin = footprintInverse(between(from, to, 0.5));
      length = Math.hypot(skin[0] * du + skin[1] * dv, skin[1] * du + skin[2] * dv);
    }
    if (length === 0) continue;
    let distance = remaining;
    while (distance <= length + 1e-10) {
      const t = distance / length;
      stamps.push({
        uv: { u: a.uv.u + (b.uv.u - a.uv.u) * t, v: a.uv.v + (b.uv.v - a.uv.v) * t },
        pressure: a.pressure + (b.pressure - a.pressure) * t,
        tMs: a.tMs + (b.tMs - a.tMs) * t,
        angleRad: b.angleRad,
        weight: 1,
        ...(shaped ? { footprint: between(from, to, t) } : {}),
        ...(b.simulationTick !== undefined ? { simulationTick: b.simulationTick } : {}),
      });
      distance += spacing;
    }
    remaining = distance - length;
  }
  return stamps;
}

export function grainNoise(x: number, y: number, seed: number) {
  let n = Math.imul(x ^ seed, 374761393) ^ Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
