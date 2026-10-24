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

export const REGION_IDS: FaceRegion[] = ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip'];
// Anatomical left is +X in this unmirrored canonical model, on the viewer's right.
export const REGION_LANDMARKS: Record<string, number[]> = {
  rightCheek: [117, 101, 205, 187, 147, 123],
  leftCheek: [346, 330, 425, 411, 376, 352],
  upperLip: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191, 78],
  lowerLip: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78],
};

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

export function regionPolygons(face: CanonicalFace): Map<FaceRegion, CanonicalUV[]> {
  return new Map(REGION_IDS.map(region => [region, REGION_LANDMARKS[region]!.map(i => landmarkUV(face, i))]));
}

export function regionAt(face: CanonicalFace, uv: CanonicalUV): FaceRegion | null {
  for (const [region, polygon] of regionPolygons(face)) if (inPolygon(uv, polygon)) return region;
  return null;
}

export function buildMask(face: CanonicalFace, size: number): Uint8Array {
  const mask = new Uint8Array(size * size), polygons = regionPolygons(face);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const p = { u: (x + .5) / size, v: 1 - (y + .5) / size };
    for (let i = 0; i < REGION_IDS.length; i++) if (inPolygon(p, polygons.get(REGION_IDS[i]!)!)) { mask[y * size + x] = i + 1; break; }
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
