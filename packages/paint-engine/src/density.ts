import type { FaceRegion, MakeupLook } from '../../domain/src';
import type { RegionGrid } from '../../face-canonical/src/model';

/**
 * atlas-density-v1 : resolution of each region relative to the 1024² canonical atlas. Fine strokes
 * (lips, eyelids) get twice the density, the large face-skin region half. Every solver runs on a
 * layer exactly as on a uniform atlas of that resolution; quantities stay normalized UV integrals.
 */
export const ATLAS_DENSITY_V1 = {
  model: 'atlas-density-v1',
  scale: {
    rightCheek: 1,
    leftCheek: 1,
    upperLip: 2,
    lowerLip: 2,
    rightEyelid: 2,
    leftEyelid: 2,
    faceSkin: 0.5,
  } satisfies Partial<Record<FaceRegion, number>>,
} as const;
/** Extension pour les nouvelles études sourcils ; les résolutions des sept régions restent identiques. */
export const ATLAS_DENSITY_V2 = {
  model: 'atlas-density-v2',
  scale: { ...ATLAS_DENSITY_V1.scale, rightEyebrow: 2, leftEyebrow: 2 } satisfies Partial<Record<FaceRegion, number>>,
} as const;
export const ATLAS_DENSITY_V3 = {
  model: 'atlas-density-v3',
  scale: { ...ATLAS_DENSITY_V2.scale, neck: 2, outerSkin: 2, rightEyelashes: 2, leftEyelashes: 2 } satisfies Record<
    FaceRegion,
    number
  >,
} as const;
/** Joues du masque v5 : six fois plus d'aire, un fard diffus n'a pas besoin de la pleine résolution. */
export const ATLAS_DENSITY_V4 = {
  model: 'atlas-density-v4',
  scale: { ...ATLAS_DENSITY_V3.scale, rightCheek: 0.75, leftCheek: 0.75 } satisfies Record<FaceRegion, number>,
} as const;
export type AtlasDensityModel =
  | typeof ATLAS_DENSITY_V4.model
  | typeof ATLAS_DENSITY_V3.model
  | typeof ATLAS_DENSITY_V1.model
  | typeof ATLAS_DENSITY_V2.model;

/** Grids at other resolutions than the atlas, supplied by the caller (they need the canonical face). */
export type RegionGridSource = (region: FaceRegion, resolution: number) => RegionGrid;
/** The anatomical masks a solver needs: the atlas mask, and the density when the look has one. */
export interface AtlasMasks {
  size: number;
  mask: Uint8Array;
  density?: { resolutionOf(region: FaceRegion): number; grid: RegionGridSource };
}

export const lookDensity = (look: MakeupLook): AtlasDensityModel | null =>
  'atlasDensity' in look && look.atlasDensity ? look.atlasDensity.model : null;

/** Même résolution au solveur et au validateur de projet, sans élargir le modèle v1. */
export function densityResolution(look: MakeupLook, size: number, region: FaceRegion): number {
  const model = lookDensity(look);
  if (!model) return size;
  const scale: Partial<Record<FaceRegion, number>> =
    model === ATLAS_DENSITY_V4.model
      ? ATLAS_DENSITY_V4.scale
      : model === ATLAS_DENSITY_V3.model
        ? ATLAS_DENSITY_V3.scale
        : model === ATLAS_DENSITY_V2.model
          ? ATLAS_DENSITY_V2.scale
          : ATLAS_DENSITY_V1.scale;
  const factor = scale[region];
  if (factor === undefined) throw new Error(`Région ${region} absente de ${model}.`);
  return Math.round(size * factor);
}

/** Masks for a look: uniform for every historical look, adaptive for atlas-density-v1. */
export function atlasMasks(look: MakeupLook, size: number, mask: Uint8Array, grid: RegionGridSource): AtlasMasks {
  if (!lookDensity(look)) return { size, mask };
  return { size, mask, density: { resolutionOf: region => densityResolution(look, size, region), grid } };
}
