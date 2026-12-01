import { describe, expect, it } from 'vitest';
import {
  HAIR_FLOW,
  atlasDirection,
  computeHairFlow,
  principalAxis,
  type HairFlowCards,
  type HairTangentAtlas,
} from '../apps/web-studio/src/hair-flow-map';
import { computeHairVolume } from '../apps/web-studio/src/hair-volume-map';

const coverage = { width: 8, height: 8, red: new Uint8Array(64).fill(255) };
/** Atlas uniforme : direction (x, y) en espace tangent, encodée comme l'atlas Epic (G inversé pour glTF). */
const atlas = (x: number, y: number, size = 4): HairTangentAtlas => {
  const rg = new Uint8Array(size * size * 2);
  for (let i = 0; i < size * size; i++) {
    rg[i * 2] = Math.round((x + 1) * 127.5);
    rg[i * 2 + 1] = Math.round((1 - y) * 127.5);
  }
  return { width: size, height: size, rg };
};
/** Carte dans le plan z (normale +z, tangente +x), quads d'une unité ; `tilt` tourne la tangente autour de z. */
const card = (z: number, tilt = 0, half = 8): HairFlowCards => {
  const side = half * 2 + 1,
    count = side * side,
    positions = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    index: number[] = [];
  const normals = new Float32Array(count * 3),
    tangents = new Float32Array(count * 4);
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const at = i + j * side;
      positions.set([i - half, j - half, z], at * 3);
      uv.set([i / (side - 1), j / (side - 1)], at * 2);
      normals.set([0, 0, 1], at * 3);
      tangents.set([Math.cos(tilt), Math.sin(tilt), 0, 1], at * 4);
      if (i < side - 1 && j < side - 1) index.push(at, at + 1, at + side + 1, at, at + side + 1, at + side);
    }
  return { positions, uv, index: new Uint32Array(index), normals, tangents };
};
const grid = (cards: HairFlowCards[]) =>
  computeHairVolume({ positions: new Float32Array(0), index: new Uint32Array(0) }, cards, coverage);
const read = (flow: Uint8Array, volume: ReturnType<typeof grid>, point: [number, number, number]) => {
  const [nx, ny] = volume.size,
    cell = point.map((v, axis) => Math.floor((v - volume.origin[axis]!) / volume.cell));
  const at = (cell[0]! + nx * (cell[1]! + ny * cell[2]!)) * 4;
  return { axis: [0, 1, 2].map(k => flow[at + k]! / 127.5 - 1), confidence: flow[at + 3]! / 255 };
};

describe('hair-flow-v1', () => {
  it('lit la direction de l’atlas comme le shader et ignore les texels vides', () => {
    const [x, y] = atlasDirection(atlas(0, 1), 0.5, 0.5)!;
    expect(x).toBeCloseTo(0, 2);
    expect(y).toBeCloseTo(1, 2);
    expect(atlasDirection(atlas(0, 0), 0.5, 0.5)).toBeNull();
  });
  it('trouve l’axe principal et sa valeur propre', () => {
    const { axis, value } = principalAxis([0.1, 0, 0, 0.8, 0, 0.1]);
    expect(Math.abs(axis[1])).toBeCloseTo(1, 6);
    expect(value).toBeCloseTo(0.8, 6);
  });
  it('donne la direction des cartes, sur le plan de la carte, avec une forte cohérence', () => {
    // Direction atlas (0, 1) : la bitangente, donc +y monde pour T = +x, N = +z.
    const cards = [card(0), card(0.6)],
      volume = grid(cards),
      flow = computeHairFlow(cards, atlas(0, 1), coverage, volume);
    const { axis, confidence } = read(flow, volume, [0, 0, 0.3]);
    expect(Math.abs(axis[1]!)).toBeGreaterThan(0.98);
    expect(confidence).toBeGreaterThan(0.9);
  });
  it('lisse deux cartes voisines d’orientations différentes vers leur moyenne', () => {
    const cards = [card(0, 0.35), card(0.6, -0.35)],
      volume = grid(cards),
      flow = computeHairFlow(cards, atlas(1, 0), coverage, volume);
    const { axis } = read(flow, volume, [0, 0, 0.3]);
    expect(Math.abs(axis[0]!)).toBeGreaterThan(0.97);
    expect(Math.abs(axis[1]!)).toBeLessThan(0.15);
  });
  it('baisse la cohérence quand les directions se croisent (boucles serrées) et loin des cartes', () => {
    const cards = [card(0, 0), card(0.3, Math.PI / 3), card(0.6, -Math.PI / 3)],
      volume = grid(cards);
    const flow = computeHairFlow(cards, atlas(1, 0), coverage, volume);
    expect(read(flow, volume, [0, 0, 0.3]).confidence).toBeLessThan(0.3);
    const aligned = [card(0), card(0.6)],
      around = grid(aligned),
      field = computeHairFlow(aligned, atlas(0, 1), coverage, around);
    expect(read(field, around, [0, 0, around.origin[2] + 0.5 * around.cell]).confidence).toBeLessThan(
      read(field, around, [0, 0, 0.3]).confidence * 0.6,
    );
  });
  it('propage un signe cohérent pour que l’interpolation trilinéaire ne s’annule pas', () => {
    const cards = [card(0), card(0.6)],
      volume = grid(cards),
      flow = computeHairFlow(cards, atlas(0, 1), coverage, volume);
    const [nx, ny, nz] = volume.size;
    let opposed = 0;
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x + 1 < nx; x++) {
          const a = (x + nx * (y + ny * z)) * 4,
            b = a + 4;
          if (!flow[a + 3] || !flow[b + 3]) continue;
          if (
            (flow[a]! - 127.5) * (flow[b]! - 127.5) +
              (flow[a + 1]! - 127.5) * (flow[b + 1]! - 127.5) +
              (flow[a + 2]! - 127.5) * (flow[b + 2]! - 127.5) <
            0
          )
            opposed++;
        }
    expect(opposed).toBe(0);
  });
  it('est déterministe et ne lit rien sans cartes', () => {
    const cards = [card(0), card(0.6)],
      volume = grid(cards);
    expect(computeHairFlow(cards, atlas(0, 1), coverage, volume)).toEqual(
      computeHairFlow(cards, atlas(0, 1), coverage, volume),
    );
    const empty = grid([]),
      none = computeHairFlow([], atlas(0, 1), coverage, empty);
    expect([...none]).toEqual([128, 128, 128, 0]);
    expect(HAIR_FLOW.strength).toBeLessThan(1);
  });
});
