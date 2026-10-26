import type { FaceRegion, MakeupLook } from '../../domain/src';
import type { RegionGrid } from '../../face-canonical/src/model';

/**
 * atlas-density-v1 : resolution of each region relative to the 1024² canonical atlas. Fine strokes
 * (lips, eyelids) get twice the density, the large face-skin region half. Every solver runs on a
 * layer exactly as on a uniform atlas of that resolution; quantities stay normalized UV integrals.
 */
export const ATLAS_DENSITY_V1 = {
  model: 'atlas-density-v1',
  scale: { rightCheek: 1, leftCheek: 1, upperLip: 2, lowerLip: 2, rightEyelid: 2, leftEyelid: 2, faceSkin: .5 } satisfies Record<FaceRegion, number>,
} as const;
export type AtlasDensityModel = typeof ATLAS_DENSITY_V1.model;

/** Grids at other resolutions than the atlas, supplied by the caller (they need the canonical face). */
export type RegionGridSource = (region: FaceRegion, resolution: number) => RegionGrid;
/** The anatomical masks a solver needs: the atlas mask, and the density when the look has one. */
export interface AtlasMasks { size: number; mask: Uint8Array; density?: { resolutionOf(region: FaceRegion): number; grid: RegionGridSource } }

export const lookDensity = (look: MakeupLook): AtlasDensityModel | null =>
  'atlasDensity' in look && look.atlasDensity?.model === ATLAS_DENSITY_V1.model ? ATLAS_DENSITY_V1.model : null;

/** Masks for a look: uniform for every historical look, adaptive for atlas-density-v1. */
export function atlasMasks(look: MakeupLook, size: number, mask: Uint8Array, grid: RegionGridSource): AtlasMasks {
  if (!lookDensity(look)) return { size, mask };
  return { size, mask, density: { resolutionOf: region => Math.round(size * ATLAS_DENSITY_V1.scale[region]), grid } };
}
