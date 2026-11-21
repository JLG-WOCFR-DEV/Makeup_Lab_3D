import { ATLAS, type MakeupLook } from '../../../packages/domain/src';
import { buildMask, isMaskVersion, regionGrid, type CanonicalFace, type RegionGrid, type RegionMaskVersion } from '../../../packages/face-canonical/src/model';
import type { RegionGridSource } from '../../../packages/paint-engine/src/density';

/** Immutable anatomical masks and region grids of the canonical face, built once each on demand. */
export class RegionMasks {
  private masks = new Map<RegionMaskVersion, Uint8Array>();
  /** Regions at other resolutions (atlas-density-v1), keyed by version, region and resolution. */
  private grids = new Map<string, RegionGrid>();
  constructor(private face: CanonicalFace) {}
  version(look: MakeupLook): RegionMaskVersion {
    return isMaskVersion(look.atlas.regionMaskVersion) ? look.atlas.regionMaskVersion : 'p0-polygons-v1';
  }
  /** The mask of a look's version (p0-polygons-v1 or p1-regions-v2). */
  mask(look: MakeupLook) {
    const version = this.version(look);
    let mask = this.masks.get(version);
    if (!mask) { mask = buildMask(this.face, ATLAS.width, version); this.masks.set(version, mask); }
    return mask;
  }
  /** Region grids of a look's mask version at any resolution. */
  gridsFor(look: MakeupLook): RegionGridSource {
    const version = this.version(look);
    return (region, resolution) => {
      const key = `${version}|${region}|${resolution}`;
      let grid = this.grids.get(key);
      if (!grid) { grid = regionGrid(this.face, version, region, resolution); this.grids.set(key, grid); }
      return grid;
    };
  }
}

/** RGBA pixels of the region (mask palette) or UV checker debug views. */
export function regionDebugPixels(mask: Uint8Array, view: 'regions' | 'uv') {
  const bytes = new Uint8Array(ATLAS.width * ATLAS.height * 4);
  const palette = [[.55, .55, .52], [.19, .42, .53], [.55, .3, .22], [.5, .18, .27], [.63, .3, .38], [.36, .3, .55], [.48, .36, .62], [.66, .6, .5], [.33, .25, .15], [.43, .33, .2], [.54, .45, .34], [.18, .19, .23], [.25, .22, .26], [.63, .47, .34]];
  for (let y = 0; y < ATLAS.height; y++) for (let x = 0; x < ATLAS.width; x++) {
    const i = y * ATLAS.width + x, c = view === 'uv' ? [x / ATLAS.width, 1 - y / ATLAS.height, ((x >> 6) + (y >> 6)) % 2 ? .25 : .65] : palette[mask[i]!]!;
    bytes.set([Math.round(c[0]! * 255), Math.round(c[1]! * 255), Math.round(c[2]! * 255), 255], i * 4);
  }
  return bytes;
}
