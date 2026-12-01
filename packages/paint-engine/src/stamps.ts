import { BRUSH_CONTACTS, type BrushContact } from '../../domain/src/brush-contact';
import type { BrushSample } from '../../domain/src';

export interface Stamp extends BrushSample {
  weight: number;
}

/** Fixed UV spacing makes replay independent of pointer event density. */
export function strokeStamps(samples: BrushSample[], radius: number, contact?: BrushContact): Stamp[] {
  if (!samples.length) return [];
  const spacing = Math.max(radius * (contact ? BRUSH_CONTACTS[contact.brush].spacing : 0.22), 1 / 4096);
  const stamps: Stamp[] = [{ ...samples[0]!, weight: 1 }];
  let remaining = spacing;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!,
      b = samples[i]!;
    const length = Math.hypot(b.uv.u - a.uv.u, b.uv.v - a.uv.v);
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
