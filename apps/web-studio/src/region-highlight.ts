import { subzoneCells } from '../../../packages/paint-engine/src/contact';
import { faceTarget } from '../../../packages/domain/src/face-subzones';
import type { FaceRegion } from '../../../packages/domain/src';
import { REGION_IDS } from '../../../packages/face-canonical/src/model';

/**
 * Soft coverage of the regions a product may touch, from the immutable atlas mask
 * (code = index in REGION_IDS + 1). Two separable box blurs approximate a Gaussian,
 * so the shader can draw a ring at the boundary (value ≈ 0.5) and a faint fill inside.
 * Display only: the painting mask and its hard boundary are unchanged.
 */
export function allowedCoverage(
  mask: Uint8Array,
  size: number,
  regions: readonly FaceRegion[],
  radius = 5,
  target = 'all',
): Uint8Array {
  const codes = new Set(regions.map(region => REGION_IDS.indexOf(region) + 1).filter(code => code > 0));
  const bits = faceTarget(target).bits,
    cells = bits ? subzoneCells({ resolution: size, x0: 0, y0: 0, width: size, height: size, mask }) : null;
  let field = new Float32Array(size * size);
  for (let i = 0; i < field.length; i++) field[i] = codes.has(mask[i]!) && (!cells || cells[i]! & bits) ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) field = boxBlur(boxBlur(field, size, radius, 1, size), size, radius, size, 1);
  return Uint8Array.from(field, v => Math.round(Math.min(1, Math.max(0, v)) * 255));
}

/** One-dimensional running-sum blur along `step`, lines separated by `lineStep`. */
function boxBlur(source: Float32Array, size: number, radius: number, step: number, lineStep: number) {
  const out = new Float32Array(source.length),
    width = radius * 2 + 1;
  for (let line = 0; line < size; line++) {
    const base = line * lineStep;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += source[base + Math.min(size - 1, Math.max(0, k)) * step]!;
    for (let i = 0; i < size; i++) {
      out[base + i * step] = sum / width;
      const add = Math.min(size - 1, i + radius + 1),
        remove = Math.max(0, i - radius);
      sum += source[base + add * step]! - source[base + remove * step]!;
    }
  }
  return out;
}

/** Approach the target exponentially, independent of the frame rate. */
export function easeHighlight(current: number, target: number, dtMs: number, timeConstantMs = 120) {
  return target + (current - target) * Math.exp(-Math.max(0, dtMs) / timeConstantMs);
}
