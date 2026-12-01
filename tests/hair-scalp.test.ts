import { describe, expect, it } from 'vitest';
import {
  HAIR_SCALP,
  computeScalpMap,
  type ScalpCards,
  type ScalpCoverage,
  type ScalpSkin,
} from '../apps/web-studio/src/hair-scalp-map';
import { sameBits } from './same-bits';

/** Flat skin z = 0 over [-5, 5]², normals +z, UV0 = the square mapped onto [0, 1]² (glTF image coordinates). */
function flatSkin(steps = 20): ScalpSkin {
  const positions: number[] = [],
    normals: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= steps; j++)
    for (let i = 0; i <= steps; i++) {
      positions.push(-5 + (10 * i) / steps, -5 + (10 * j) / steps, 0);
      normals.push(0, 0, 1);
      uv.push(i / steps, j / steps);
    }
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < steps; i++) {
      const a = j * (steps + 1) + i,
        b = a + 1,
        c = a + steps + 1,
        d = c + 1;
      index.push(a, b, d, a, d, c);
    }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uv, index };
}
/** One card over [-1, 1]² (shifted by `x` along x) at height `z`, its UVs covering the whole atlas. */
function card(z: number, x = 0): ScalpCards {
  return {
    positions: Float32Array.from([x - 1, -1, z, x + 1, -1, z, x + 1, 1, z, x - 1, 1, z]),
    uv: [0, 0, 1, 0, 1, 1, 0, 1],
    index: [0, 1, 2, 0, 2, 3],
  };
}
const full: ScalpCoverage = { width: 16, height: 16, red: new Uint8Array(256).fill(255) };
const empty: ScalpCoverage = { width: 16, height: 16, red: new Uint8Array(256) };
const SIZE = 64;
/** Texel of the map under the skin point (x, y). */
const texelAt = (x: number, y: number) => Math.floor(((y + 5) / 10) * SIZE) * SIZE + Math.floor(((x + 5) / 10) * SIZE);

describe('hair-scalp-v1 : racines et occlusion mesurées sur les cartes', () => {
  it('fige le modèle versionné', () => {
    expect(HAIR_SCALP.model).toBe('hair-scalp-v1');
    expect(HAIR_SCALP.roots).toEqual({ below: -0.2, above: 0.35, sigma: 0.15, cell: 0.1, gain: 1.5 });
    expect(HAIR_SCALP.occlusion).toEqual({ above: 2.5, nearest: 0.3, cell: 0.5, gain: 0.8, stride: 2 });
  });
  it('compte des racines sous une carte posée sur la peau, aucune loin d’elle', () => {
    const map = computeScalpMap(flatSkin(), [card(0.1)], full, SIZE);
    // One opaque layer of coverage per skin area: density 1 − e^(−gain).
    expect(map.roots[texelAt(0, 0)]!).toBeCloseTo(1 - Math.exp(-HAIR_SCALP.roots.gain), 1);
    expect(map.roots[texelAt(4, 4)]!).toBe(0);
    // The hairline is gradual: the density falls off across the card edge, not in one texel.
    const inside = map.roots[texelAt(0.8, 0)]!,
      edge = map.roots[texelAt(1, 0)]!,
      outside = map.roots[texelAt(1.4, 0)]!;
    expect(inside).toBeGreaterThan(edge);
    expect(edge).toBeGreaterThan(outside);
    expect(edge).toBeGreaterThan(0.05);
    expect(map.occlusion[texelAt(0, 0)]!).toBeGreaterThan(0);
  });
  it('sépare les racines de l’occlusion : une carte haute assombrit sans racines', () => {
    const map = computeScalpMap(flatSkin(), [card(1)], full, SIZE);
    expect(map.roots[texelAt(0, 0)]!).toBe(0);
    expect(map.occlusion[texelAt(0, 0)]!).toBeGreaterThan(0.2);
    // Less hidden sky farther from the card; nothing below the skin counts.
    expect(map.occlusion[texelAt(3, 0)]!).toBeLessThan(map.occlusion[texelAt(0, 0)]!);
    const below = computeScalpMap(flatSkin(), [card(-1)], full, SIZE);
    expect(Math.max(...below.roots, ...below.occlusion)).toBe(0);
  });
  it('suit la couverture de l’atlas : des cartes vides ne laissent rien', () => {
    const map = computeScalpMap(flatSkin(), [card(0.1)], empty, SIZE);
    expect(Math.max(...map.roots, ...map.occlusion)).toBe(0);
  });
  it('donne exactement la même carte à chaque mesure', () => {
    const a = computeScalpMap(flatSkin(), [card(0.1), card(0.8)], full, SIZE),
      b = computeScalpMap(flatSkin(), [card(0.1), card(0.8)], full, SIZE);
    expect(sameBits(a.roots, b.roots) && sameBits(a.occlusion, b.occlusion)).toBe(true);
  });
  it('déborde de deux texels autour d’une île UV pour le filtrage bilinéaire', () => {
    // Same skin squeezed into the left half of UV0: texels just right of the island copy their neighbours.
    const skin = flatSkin();
    skin.uv = Array.from(skin.uv as number[], (value, i) => (i % 2 === 0 ? value * 0.5 : value));
    const map = computeScalpMap(skin, [card(0.1, 4)], full, SIZE),
      row = (SIZE / 2) * SIZE;
    const last = row + SIZE / 2 - 1;
    expect(map.occlusion[last + 1]!).toBeGreaterThan(0);
    expect(map.occlusion[last + 2]!).toBeGreaterThan(0);
    expect(map.occlusion[last + 4]!).toBe(0);
  });
});
