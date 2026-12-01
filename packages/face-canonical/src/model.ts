import { OUTER_SKIN, inOuterSkinIsland } from '../../domain/src/outer-skin';
import { SURFACE_ISLANDS, isSurfaceIsland } from '../../domain/src/surface-cosmetics';
import type { CanonicalUV, FaceRegion } from '../../domain/src';

export interface CanonicalFace {
  positions: Float32Array;
  uv: Float32Array;
  indices: Uint16Array;
}

/** Preserves landmark indices. OBJ texture indices are NOT vertex indices. */
export function parseCanonicalOBJ(text: string): CanonicalFace {
  const positions: number[] = [],
    texcoords: number[][] = [],
    indices: number[] = [],
    mapping = new Map<number, number>();
  for (const row of text.split(/\r?\n/)) {
    const [tag, ...parts] = row.trim().split(/\s+/);
    if (tag === 'v') positions.push(...parts.map(Number));
    if (tag === 'vt') texcoords.push(parts.map(Number));
    if (tag === 'f') {
      if (parts.length !== 3) throw new Error('Le canonique doit être triangulé.');
      for (const part of parts) {
        const [v, t] = part.split('/').map(n => Number(n) - 1);
        if (v === undefined || t === undefined || !Number.isInteger(v) || !texcoords[t])
          throw new Error('Index OBJ invalide.');
        if (mapping.has(v) && mapping.get(v) !== t) throw new Error('Correspondance UV ambiguë.');
        mapping.set(v, t);
        indices.push(v);
      }
    }
  }
  if (
    positions.length !== 468 * 3 ||
    mapping.size !== 468 ||
    indices.length !== 898 * 3 ||
    !positions.every(Number.isFinite)
  )
    throw new Error('Topologie canonique 468/898 inattendue.');
  const uv = new Float32Array(468 * 2);
  for (const [v, t] of mapping) {
    const p = texcoords[t]!;
    if (p.length !== 2 || p.some(n => !Number.isFinite(n) || n < 0 || n > 1)) throw new Error('UV canonique invalide.');
    uv.set(p, v * 2);
  }
  return { positions: new Float32Array(positions), uv, indices: new Uint16Array(indices) };
}

/**
 * Region codes are global: code = index + 1, identical in every mask version. The first four keep
 * the p0-polygons-v1 codes, so a v1 field stays valid under the v2 mask.
 */
export const REGION_IDS: FaceRegion[] = [
  'rightCheek',
  'leftCheek',
  'upperLip',
  'lowerLip',
  'rightEyelid',
  'leftEyelid',
  'faceSkin',
  'rightEyebrow',
  'leftEyebrow',
  'neck',
  'rightEyelashes',
  'leftEyelashes',
  'outerSkin',
];
export const regionCode = (region: FaceRegion) => REGION_IDS.indexOf(region) + 1;
// Anatomical left is +X in this unmirrored canonical model, on the viewer's right.
export const REGION_LANDMARKS: Record<string, number[]> = {
  rightCheek: [117, 101, 205, 187, 147, 123],
  leftCheek: [346, 330, 425, 411, 376, 352],
  upperLip: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191, 78],
  lowerLip: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78],
  // Upper lid contour from the outer to the inner corner, then the lower brow line back.
  rightEyelid: [33, 246, 161, 160, 159, 158, 157, 173, 133, 55, 65, 52, 53, 46],
  leftEyelid: [263, 466, 388, 387, 386, 385, 384, 398, 362, 285, 295, 282, 283, 276],
  // Sourcils MediaPipe : ligne supérieure externe → interne, retour par la ligne inférieure.
  rightEyebrow: [70, 63, 105, 66, 107, 55, 65, 52, 53, 46],
  leftEyebrow: [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
  // MediaPipe face oval; the eye and mouth openings are holes, never skin.
  faceSkin: [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150,
    136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  ],
};
/**
 * p1-regions-v5 : joues d'un seul tenant, du sillon du nez à la tempe et du dessous de l'œil au coin de la
 * bouche. Un dépôt reste borné à sa région : sur les anciennes joues, un blush s'arrêtait net à mi-pommette.
 */
export const WIDE_CHEEKS: Record<'rightCheek' | 'leftCheek', number[]> = {
  rightCheek: [34, 143, 111, 117, 118, 119, 120, 100, 142, 36, 203, 206, 216, 212, 214, 138, 58, 132, 93, 234, 127],
  leftCheek: [264, 372, 340, 346, 347, 348, 349, 329, 371, 266, 423, 426, 436, 432, 434, 367, 288, 361, 323, 454, 356],
};
const regionLandmarks = (region: FaceRegion, version: RegionMaskVersion) =>
  (version === 'p1-regions-v5' ||
    version === 'p1-regions-v6' ||
    version === 'p1-regions-v7' ||
    version === 'p1-regions-v8' ||
    version === 'p1-regions-v9') &&
  (region === 'rightCheek' || region === 'leftCheek')
    ? WIDE_CHEEKS[region]
    : REGION_LANDMARKS[region];
const OPENINGS = [
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95],
];
export type RegionMaskVersion =
  | 'p0-polygons-v1'
  | 'p1-regions-v2'
  | 'p1-regions-v3'
  | 'p1-regions-v4'
  | 'p1-regions-v5'
  | 'p1-regions-v6'
  | 'p1-regions-v7'
  | 'p1-regions-v8'
  | 'p1-regions-v9';
const extendedRegions: FaceRegion[] = [
  'outerSkin',
  'neck',
  'rightEyelashes',
  'leftEyelashes',
  'rightCheek',
  'leftCheek',
  'upperLip',
  'lowerLip',
  'rightEyebrow',
  'leftEyebrow',
  'rightEyelid',
  'leftEyelid',
  'faceSkin',
];
/** Regions of each mask version, in test order (first match wins), and whether openings are holes. */
export const MASK_VERSIONS: Record<
  RegionMaskVersion,
  { regions: FaceRegion[]; openings: boolean; outerSkinDomain?: true; wideBrows?: true }
> = {
  'p0-polygons-v1': { regions: ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip'], openings: false },
  'p1-regions-v2': {
    regions: ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip', 'rightEyelid', 'leftEyelid', 'faceSkin'],
    openings: true,
  },
  'p1-regions-v3': {
    regions: [
      'rightCheek',
      'leftCheek',
      'upperLip',
      'lowerLip',
      'rightEyebrow',
      'leftEyebrow',
      'rightEyelid',
      'leftEyelid',
      'faceSkin',
    ],
    openings: true,
  },
  'p1-regions-v4': {
    regions: [
      'neck',
      'rightEyelashes',
      'leftEyelashes',
      'rightCheek',
      'leftCheek',
      'upperLip',
      'lowerLip',
      'rightEyebrow',
      'leftEyebrow',
      'rightEyelid',
      'leftEyelid',
      'faceSkin',
    ],
    openings: true,
  },
  'p1-regions-v5': {
    regions: [
      'neck',
      'rightEyelashes',
      'leftEyelashes',
      'rightCheek',
      'leftCheek',
      'upperLip',
      'lowerLip',
      'rightEyebrow',
      'leftEyebrow',
      'rightEyelid',
      'leftEyelid',
      'faceSkin',
    ],
    openings: true,
  },
  'p1-regions-v6': {
    regions: [
      'outerSkin',
      'neck',
      'rightEyelashes',
      'leftEyelashes',
      'rightCheek',
      'leftCheek',
      'upperLip',
      'lowerLip',
      'rightEyebrow',
      'leftEyebrow',
      'rightEyelid',
      'leftEyelid',
      'faceSkin',
    ],
    openings: true,
  },
  'p1-regions-v7': {
    regions: [
      'outerSkin',
      'neck',
      'rightEyelashes',
      'leftEyelashes',
      'rightCheek',
      'leftCheek',
      'upperLip',
      'lowerLip',
      'rightEyebrow',
      'leftEyebrow',
      'rightEyelid',
      'leftEyelid',
      'faceSkin',
    ],
    openings: true,
    outerSkinDomain: true,
  },
  'p1-regions-v8': { regions: extendedRegions, openings: true, outerSkinDomain: true, wideBrows: true },
  'p1-regions-v9': { regions: extendedRegions, openings: true, outerSkinDomain: true, wideBrows: true },
};
export const isMaskVersion = (value: unknown): value is RegionMaskVersion =>
  typeof value === 'string' && Object.hasOwn(MASK_VERSIONS, value);

export function landmarkUV(face: CanonicalFace, index: number): CanonicalUV {
  return { u: face.uv[index * 2]!, v: face.uv[index * 2 + 1]! };
}

export function inPolygon(point: CanonicalUV, polygon: CanonicalUV[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!,
      b = polygon[j]!;
    if (a.v > point.v !== b.v > point.v && point.u < ((b.u - a.u) * (point.v - a.v)) / (b.v - a.v) + a.u)
      inside = !inside;
  }
  return inside;
}

function islandPolygon(region: keyof typeof SURFACE_ISLANDS | 'outerSkin'): CanonicalUV[] {
  const { u0, v0, width, height } =
    region === 'outerSkin'
      ? { ...OUTER_SKIN, width: OUTER_SKIN.size, height: OUTER_SKIN.size }
      : SURFACE_ISLANDS[region];
  return [
    { u: u0, v: v0 },
    { u: u0 + width, v: v0 },
    { u: u0 + width, v: v0 + height },
    { u: u0, v: v0 + height },
  ];
}

/**
 * p1-regions-v8 : queue de sourcil prolongée vers la tempe. Les repères MediaPipe s'arrêtent au repère 70,
 * avant la queue des sourcils Epic ; au-delà, le crayon tombait dans le teint (grille 512) et s'arrêtait net.
 * Points UV du sourcil droit, insérés entre le repère 46 et le repère 70 ; le gauche est leur miroir.
 */
export const BROW_TAIL_V8: readonly CanonicalUV[] = [
  { u: 0.215, v: 0.68 },
  { u: 0.193, v: 0.688 },
  { u: 0.203, v: 0.697 },
];
function regionPolygon(face: CanonicalFace, region: FaceRegion, version: RegionMaskVersion): CanonicalUV[] | undefined {
  if (region === 'outerSkin' || isSurfaceIsland(region)) return islandPolygon(region);
  // Aux commissures, la fente canonique traverse le vermillon supérieur des MetaHuman.
  // Les deux derniers segments de chaque côté rejoignent le bord interne inférieur.
  // Les repères centraux et tout le contour extérieur restent ceux du canonique.
  if (version === 'p1-regions-v9' && region === 'upperLip')
    return [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 308, 324, 318, 311, 312, 13, 82, 81, 88, 95, 78].map(id =>
      landmarkUV(face, id),
    );
  const polygon = regionLandmarks(region, version)?.map(i => landmarkUV(face, i));
  if (!polygon || !MASK_VERSIONS[version].wideBrows || (region !== 'rightEyebrow' && region !== 'leftEyebrow'))
    return polygon;
  const tail = region === 'rightEyebrow' ? BROW_TAIL_V8 : BROW_TAIL_V8.map(({ u, v }) => ({ u: 1 - u, v }));
  return [...polygon, ...tail];
}

export function regionPolygons(
  face: CanonicalFace,
  version: RegionMaskVersion = 'p0-polygons-v1',
): Map<FaceRegion, CanonicalUV[]> {
  return new Map(MASK_VERSIONS[version].regions.map(region => [region, regionPolygon(face, region, version)!]));
}

/** Point classifier of a mask version; polygons are prepared once. */
export function regionClassifier(face: CanonicalFace, version: RegionMaskVersion = 'p0-polygons-v1') {
  const polygons = [...regionPolygons(face, version)];
  const openings = MASK_VERSIONS[version].openings ? OPENINGS.map(ids => ids.map(i => landmarkUV(face, i))) : [];
  const domain = !!MASK_VERSIONS[version].outerSkinDomain;
  return (uv: CanonicalUV): FaceRegion | null => {
    for (const [region, polygon] of polygons) {
      if (region === 'faceSkin' && openings.some(opening => inPolygon(uv, opening))) return null;
      if (region === 'outerSkin' && domain && !inOuterSkinIsland(uv)) continue;
      if (inPolygon(uv, polygon)) return region;
    }
    return null;
  };
}

export function regionAt(
  face: CanonicalFace,
  uv: CanonicalUV,
  version: RegionMaskVersion = 'p0-polygons-v1',
): FaceRegion | null {
  return regionClassifier(face, version)(uv);
}

/**
 * Region codes of the cell centres of rows y0…y1, columns x0…x1, on a grid of `resolution`. Each polygon's
 * crossings are computed once per row with the exact expression of `inPolygon`, so the result matches the
 * point classifier bit for bit, in O(cells + edges) per row instead of O(cells × edges).
 */
function classifyCells(
  face: CanonicalFace,
  version: RegionMaskVersion,
  resolution: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  out: (x: number, y: number, code: number) => void,
) {
  const domain = !!MASK_VERSIONS[version].outerSkinDomain;
  const polygons = [...regionPolygons(face, version)].map(([region, polygon]) => ({
    code: regionCode(region),
    skin: region === 'faceSkin',
    outer: domain && region === 'outerSkin',
    polygon,
  }));
  const openings = MASK_VERSIONS[version].openings ? OPENINGS.map(ids => ids.map(i => landmarkUV(face, i))) : [];
  const crossings = (polygon: CanonicalUV[], v: number) => {
    const list: number[] = [];
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i]!,
        b = polygon[j]!;
      if (a.v > v !== b.v > v) list.push(((b.u - a.u) * (v - a.v)) / (b.v - a.v) + a.u);
    }
    return list.sort((p, q) => p - q);
  };
  // Inside when an odd number of crossings lie strictly beyond u, as in inPolygon.
  const inside = (list: number[], u: number) => {
    let beyond = 0;
    for (let k = list.length - 1; k >= 0 && u < list[k]!; k--) beyond++;
    return (beyond & 1) === 1;
  };
  for (let y = y0; y <= y1; y++) {
    const v = 1 - (y + 0.5) / resolution;
    const rows = polygons.map(polygon => crossings(polygon.polygon, v)),
      holes = openings.map(opening => crossings(opening, v));
    for (let x = x0; x <= x1; x++) {
      const u = (x + 0.5) / resolution;
      for (let p = 0; p < polygons.length; p++) {
        if (polygons[p]!.skin && holes.some(hole => inside(hole, u))) break;
        if (polygons[p]!.outer && !inOuterSkinIsland({ u, v })) continue;
        if (inside(rows[p]!, u)) {
          out(x, y, polygons[p]!.code);
          break;
        }
      }
    }
  }
}

export function buildMask(
  face: CanonicalFace,
  size: number,
  version: RegionMaskVersion = 'p0-polygons-v1',
): Uint8Array {
  const mask = new Uint8Array(size * size);
  classifyCells(face, version, size, 0, size - 1, 0, size - 1, (x, y, code) => {
    mask[y * size + x] = code;
  });
  return mask;
}

/** One region sampled on its own grid: tight bounds at `resolution`, region code per cell (0 outside). */
export interface RegionGrid {
  region: FaceRegion;
  resolution: number;
  x0: number;
  y0: number;
  width: number;
  height: number;
  mask: Uint8Array;
}

/**
 * A region of a mask version on a grid of any resolution, for the adaptive atlas. Cells keep the
 * first-match rule of the whole mask; only the polygon bounds are scanned, never the full atlas.
 */
export function regionGrid(
  face: CanonicalFace,
  version: RegionMaskVersion,
  region: FaceRegion,
  resolution: number,
): RegionGrid {
  const polygon = regionPolygon(face, region, version);
  if (!polygon || !MASK_VERSIONS[version].regions.includes(region))
    throw new Error(`Région ${region} absente du masque ${version}.`);
  const code = regionCode(region);
  const left = Math.max(0, Math.floor(Math.min(...polygon.map(p => p.u)) * resolution) - 1),
    right = Math.min(resolution - 1, Math.ceil(Math.max(...polygon.map(p => p.u)) * resolution) + 1);
  const top = Math.max(0, Math.floor((1 - Math.max(...polygon.map(p => p.v))) * resolution) - 1),
    bottom = Math.min(resolution - 1, Math.ceil((1 - Math.min(...polygon.map(p => p.v))) * resolution) + 1);
  let x0 = resolution,
    y0 = resolution,
    x1 = -1,
    y1 = -1;
  const scan = new Uint8Array((right - left + 1) * (bottom - top + 1));
  classifyCells(face, version, resolution, left, right, top, bottom, (x, y, found) => {
    if (found !== code) return;
    scan[(y - top) * (right - left + 1) + x - left] = code;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  });
  if (x1 < 0) throw new Error(`La région ${region} est vide à ${resolution}².`);
  const width = x1 - x0 + 1,
    height = y1 - y0 + 1,
    mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    mask.set(
      scan.subarray(
        (y0 - top + y) * (right - left + 1) + x0 - left,
        (y0 - top + y) * (right - left + 1) + x0 - left + width,
      ),
      y * width,
    );
  return { region, resolution, x0, y0, width, height, mask };
}

/** UV barycentric lookup: same atlas can address another face with this topology. */
export function canonicalPoint(face: CanonicalFace, p: CanonicalUV): [number, number, number] | null {
  for (let i = 0; i < face.indices.length; i += 3) {
    const ids = [face.indices[i]!, face.indices[i + 1]!, face.indices[i + 2]!];
    const [a, b, c] = ids.map(id => landmarkUV(face, id)) as [CanonicalUV, CanonicalUV, CanonicalUV];
    const den = (b.v - c.v) * (a.u - c.u) + (c.u - b.u) * (a.v - c.v);
    if (Math.abs(den) < 1e-12) continue;
    const w0 = ((b.v - c.v) * (p.u - c.u) + (c.u - b.u) * (p.v - c.v)) / den;
    const w1 = ((c.v - a.v) * (p.u - c.u) + (a.u - c.u) * (p.v - c.v)) / den;
    const w2 = 1 - w0 - w1;
    if (Math.min(w0, w1, w2) < -1e-6) continue;
    return [0, 1, 2].map(axis =>
      ids.reduce((sum, id, j) => sum + face.positions[id * 3 + axis]! * [w0, w1, w2][j]!, 0),
    ) as [number, number, number];
  }
  return null;
}
