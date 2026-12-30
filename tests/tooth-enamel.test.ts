import { describe, expect, it } from 'vitest';
import { TOOTH_ENAMEL, toothEdges } from '../apps/web-studio/src/tooth-enamel';

/** Une arcade du haut et une du bas, en mm : colonnes de 1 mm, dents de 10 mm, bord libre à y = 0 et y = -1. */
const arch = () => {
  const points: number[] = [],
    uvs: number[] = [];
  for (const [v, free, way] of [
    [0.1, 0, 1],
    [0.3, -1, -1],
    [0.6, 0, 1],
  ] as const)
    for (let x = -25; x <= 25; x++)
      for (let up = 0; up <= 10; up++) {
        points.push(x, free + way * up, -(x * x) / 40);
        uvs.push(0.5, v);
      }
  return { points, uvs, at: (row: number, x: number, up: number) => (row * 51 + x + 25) * 11 + up };
};

describe('tooth-enamel-v1', () => {
  const { points, uvs, at } = arch(),
    edges = toothEdges(points, uvs);
  it('donne la distance au bord libre, vers le bas en haut et vers le haut en bas', () => {
    for (const row of [0, 1]) for (const up of [0, 1, 3, 8]) expect(edges[at(row, 0, up)]).toBeCloseTo(up, 5);
  });
  it('laisse canines, molaires, langue et gencives loin de tout bord', () => {
    const [, none] = TOOTH_ENAMEL.edge;
    for (const x of [-25, -18, 18, 25]) for (const row of [0, 1]) expect(edges[at(row, x, 0)]).toBeGreaterThan(none);
    for (let x = -25; x <= 25; x++) expect(edges[at(2, x, 0)]).toBeGreaterThan(none);
  });
  it('traite les deux côtés de la même façon', () => {
    for (let x = 0; x <= 25; x++) expect(edges[at(0, x, 2)]).toBeCloseTo(edges[at(0, -x, 2)]!, 5);
  });
  it('resserre le reflet et ne peut qu’assombrir le bord, moins dans le bleu', () => {
    const [red, green, blue] = TOOTH_ENAMEL.tint;
    expect(TOOTH_ENAMEL.roughness).toBeLessThan(TOOTH_ENAMEL.base);
    expect(red).toBeLessThan(green);
    expect(green).toBeLessThan(blue);
    expect(blue).toBeLessThan(1);
  });
});
