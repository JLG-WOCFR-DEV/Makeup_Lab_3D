/**
 * Where a layer's cells live. A historical look keeps the whole atlas grid (global indices);
 * atlas-density-v1 stores a layer on its tile, at its region's resolution, with a local mask.
 */
export interface LayerGrid { resolution: number; x0: number; y0: number; width: number; height: number; mask: Uint8Array }
export const uniformGrid = (size: number, mask: Uint8Array): LayerGrid => ({ resolution: size, x0: 0, y0: 0, width: size, height: size, mask });
