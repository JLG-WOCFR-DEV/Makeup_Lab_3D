import type { BrushSample, CanonicalUV, FaceRegion } from '../../domain/src';
import { REGION_IDS } from '../../face-canonical/src/model';
import type { LayerGrid } from './grid';

export interface SurfaceGrid {
  region: number;
  grid: LayerGrid;
}
/** Conservative disk intersection on the immutable mask. Contact shapes fit inside this disk. */
export function touchedSurfaceRegions(
  size: number,
  mask: Uint8Array,
  sample: Pick<BrushSample, 'uv'>,
  radiusUV: number,
  allowed: readonly FaceRegion[],
  previousUV?: CanonicalUV,
): FaceRegion[] {
  const found = new Set<FaceRegion>(),
    radius = radiusUV * size,
    cx = sample.uv.u * size,
    cy = (1 - sample.uv.v) * size;
  const ax = previousUV ? previousUV.u * size : cx,
    ay = previousUV ? (1 - previousUV.v) * size : cy;
  const dx = cx - ax,
    dy = cy - ay,
    length2 = dx * dx + dy * dy;
  for (
    let y = Math.max(0, Math.floor(Math.min(ay, cy) - radius));
    y <= Math.min(size - 1, Math.ceil(Math.max(ay, cy) + radius));
    y++
  )
    for (
      let x = Math.max(0, Math.floor(Math.min(ax, cx) - radius));
      x <= Math.min(size - 1, Math.ceil(Math.max(ax, cx) + radius));
      x++
    ) {
      const t = length2 ? Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / length2)) : 0;
      if ((x + 0.5 - ax - t * dx) ** 2 + (y + 0.5 - ay - t * dy) ** 2 >= (radius + Math.SQRT1_2) ** 2) continue;
      const region = REGION_IDS[mask[y * size + x]! - 1];
      if (region && allowed.includes(region)) found.add(region);
    }
  return allowed.filter(region => found.has(region));
}
