import type { CanonicalUV, FaceRegion } from '../../domain/src';

export interface CanonicalFace { positions: Float32Array; uv: Float32Array; indices: Uint16Array }

/** Preserves landmark indices. OBJ texture indices are NOT vertex indices. */
export function parseCanonicalOBJ(text: string): CanonicalFace {
  const positions: number[] = [], texcoords: number[][] = [], indices: number[] = [], mapping = new Map<number, number>();
  for (const row of text.split(/\r?\n/)) {
    const [tag, ...parts] = row.trim().split(/\s+/);
    if (tag === 'v') positions.push(...parts.map(Number));
    if (tag === 'vt') texcoords.push(parts.map(Number));
    if (tag === 'f') {
      if (parts.length !== 3) throw new Error('Le canonique doit être triangulé.');
      for (const part of parts) {
        const [v, t] = part.split('/').map(n => Number(n) - 1);
        if (v === undefined || t === undefined || !Number.isInteger(v) || !texcoords[t]) throw new Error('Index OBJ invalide.');
        if (mapping.has(v) && mapping.get(v) !== t) throw new Error('Correspondance UV ambiguë.');
        mapping.set(v, t); indices.push(v);
      }
    }
  }
  if (positions.length !== 468 * 3 || mapping.size !== 468 || indices.length !== 898 * 3 || !positions.every(Number.isFinite)) throw new Error('Topologie canonique 468/898 inattendue.');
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
export const REGION_IDS: FaceRegion[] = ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip', 'rightEyelid', 'leftEyelid', 'faceSkin'];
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
  // MediaPipe face oval; the eye and mouth openings are holes, never skin.
  faceSkin: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
};
const OPENINGS = [
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95],
];
export type RegionMaskVersion = 'p0-polygons-v1' | 'p1-regions-v2';
/** Regions of each mask version, in test order (first match wins), and whether openings are holes. */
export const MASK_VERSIONS: Record<RegionMaskVersion, { regions: FaceRegion[]; openings: boolean }> = {
  'p0-polygons-v1': { regions: ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip'], openings: false },
  'p1-regions-v2': { regions: ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip', 'rightEyelid', 'leftEyelid', 'faceSkin'], openings: true },
};
export const isMaskVersion = (value: unknown): value is RegionMaskVersion => typeof value === 'string' && Object.hasOwn(MASK_VERSIONS, value);

export function landmarkUV(face: CanonicalFace, index: number): CanonicalUV {
  return { u: face.uv[index * 2]!, v: face.uv[index * 2 + 1]! };
}

export function inPolygon(point: CanonicalUV, polygon: CanonicalUV[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if (((a.v > point.v) !== (b.v > point.v)) && point.u < (b.u - a.u) * (point.v - a.v) / (b.v - a.v) + a.u) inside = !inside;
  }
  return inside;
}

export function regionPolygons(face: CanonicalFace, version: RegionMaskVersion = 'p0-polygons-v1'): Map<FaceRegion, CanonicalUV[]> {
  return new Map(MASK_VERSIONS[version].regions.map(region => [region, REGION_LANDMARKS[region]!.map(i => landmarkUV(face, i))]));
}

/** Point classifier of a mask version; polygons are prepared once. */
export function regionClassifier(face: CanonicalFace, version: RegionMaskVersion = 'p0-polygons-v1') {
  const polygons = [...regionPolygons(face, version)];
  const openings = MASK_VERSIONS[version].openings ? OPENINGS.map(ids => ids.map(i => landmarkUV(face, i))) : [];
  return (uv: CanonicalUV): FaceRegion | null => {
    for (const [region, polygon] of polygons) {
      if (region === 'faceSkin' && openings.some(opening => inPolygon(uv, opening))) return null;
      if (inPolygon(uv, polygon)) return region;
    }
    return null;
  };
}

export function regionAt(face: CanonicalFace, uv: CanonicalUV, version: RegionMaskVersion = 'p0-polygons-v1'): FaceRegion | null {
  return regionClassifier(face, version)(uv);
}

export function buildMask(face: CanonicalFace, size: number, version: RegionMaskVersion = 'p0-polygons-v1'): Uint8Array {
  const mask = new Uint8Array(size * size), classify = regionClassifier(face, version);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const region = classify({ u: (x + .5) / size, v: 1 - (y + .5) / size });
    if (region) mask[y * size + x] = regionCode(region);
  }
  return mask;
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
    return [0, 1, 2].map(axis => ids.reduce((sum, id, j) => sum + face.positions[id * 3 + axis]! * [w0, w1, w2][j]!, 0)) as [number, number, number];
  }
  return null;
}
