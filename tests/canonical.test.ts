import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  parseCanonicalOBJ,
  landmarkUV,
  canonicalPoint,
  regionAt,
  buildMask,
} from '../packages/face-canonical/src/model';
const source = readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8');
const face = parseCanonicalOBJ(source);

describe('Canonique officiel et conventions anatomiques', () => {
  it('conserve les 468 landmarks et les 898 triangles avec UV OBJ réindexés', () => {
    expect(face.positions.length).toBe(468 * 3);
    expect(face.indices.length).toBe(898 * 3);
    // Vertex 1 and texture coordinate 1 differ in this OBJ: detects the easy parser mistake.
    expect(landmarkUV(face, 1).u).toBeCloseTo(0.500026, 5);
    expect(landmarkUV(face, 1).v).toBeCloseTo(0.452513, 5);
  });
  it('place la joue gauche du sujet à +X, côté droit du spectateur', () => {
    const left = { u: 0.74, v: 0.47 },
      right = { u: 0.26, v: 0.47 };
    expect(regionAt(face, left)).toBe('leftCheek');
    expect(regionAt(face, right)).toBe('rightCheek');
    expect(canonicalPoint(face, left)![0]).toBeGreaterThan(0);
    expect(canonicalPoint(face, right)![0]).toBeLessThan(0);
  });
  it('laisse le nez, les yeux et l’ouverture de bouche hors maquillage', () => {
    for (const point of [
      { u: 0.5, v: 0.47 },
      { u: 0.3, v: 0.62 },
      { u: 0.5, v: 0.306 },
    ])
      expect(regionAt(face, point)).toBeNull();
    expect(regionAt(face, { u: 0.5, v: 0.335 })).toBe('upperLip');
    expect(regionAt(face, { u: 0.5, v: 0.28 })).toBe('lowerLip');
  });
  it('utilise le haut de l’image pour V=1 et vérifie le pont barycentrique sur un second visage', () => {
    const target = { ...face, positions: face.positions.map((n, i) => (i % 3 === 0 ? n * 1.15 : n)) };
    const point = { u: 0.74, v: 0.47 },
      a = canonicalPoint(face, point)!,
      b = canonicalPoint(target, point)!;
    expect(b[0]).toBeCloseTo(a[0] * 1.15, 5);
    expect(b[1]).toBeCloseTo(a[1], 5);
    const size = 128,
      mask = buildMask(face, size);
    expect(mask[Math.floor((1 - point.v) * size) * size + Math.floor(point.u * size)]).toBe(2);
  });
  it('refuse une topologie inattendue', () => {
    expect(() => parseCanonicalOBJ(source.replace('v 0.000000', 'v NaN'))).toThrow();
  });
});
