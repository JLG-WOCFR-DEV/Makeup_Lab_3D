import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { EYE_SURROUND, shellOcclusion } from '../apps/web-studio/src/eye-surround';

/** A 5 × 5 grid of 1 mm cells per eye, the second eye mirrored in x, split along a UV seam (duplicated column). */
function shell() {
  const positions: number[] = [],
    index: number[] = [];
  for (const side of [1, -1]) {
    const base = positions.length / 3,
      columns = [0, 1, 2, 2, 3, 4, 5];
    for (let y = 0; y <= 5; y++) for (const x of columns) positions.push(side * (0.03 + x * 0.001), 1.6 + y * 0.001, 0);
    const row = columns.length;
    for (let y = 0; y < 5; y++)
      for (let c = 0; c < row - 1; c++) {
        if (c === 2) continue; // the seam: columns 2 and 3 share positions
        const a = base + y * row + c;
        index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
  }
  return { positions: new Float32Array(positions), index };
}

it('assombrit le bord de la coque, pas son centre, et davantage sous la paupière supérieure', () => {
  const { positions, index } = shell();
  const occlusion = shellOcclusion(positions, index, new THREE.Matrix4());
  const at = (side: number, x: number, y: number) => {
    for (let i = 0; i < positions.length / 3; i++) {
      if (
        Math.abs(positions[i * 3]! - side * (0.03 + x * 0.001)) < 1e-7 &&
        Math.abs(positions[i * 3 + 1]! - (1.6 + y * 0.001)) < 1e-7
      )
        return occlusion[i]!;
    }
    throw new Error('sommet absent');
  };
  const { strength, lower } = EYE_SURROUND.occlusion;
  expect(at(1, 0, 5)).toBeCloseTo(strength, 5);
  expect(at(1, 0, 0)).toBeCloseTo(strength * lower, 5);
  // The duplicated seam vertices are not a border: the centre stays clear.
  expect(at(1, 2, 2)).toBeLessThan(at(1, 1, 2));
  expect(Math.max(...occlusion)).toBeLessThanOrEqual(strength + 1e-6);
  // Both eyes get the same profile.
  expect(at(-1, 0, 5)).toBeCloseTo(at(1, 0, 5), 6);
});

it('mesure la largeur dans l’espace fourni, pas dans l’échelle du studio', () => {
  const { positions, index } = shell();
  const metres = shellOcclusion(positions, index, new THREE.Matrix4());
  const scaled = new Float32Array(positions.map(v => v * 50));
  const back = shellOcclusion(scaled, index, new THREE.Matrix4().makeScale(1 / 50, 1 / 50, 1 / 50));
  for (let i = 0; i < metres.length; i++) expect(back[i]).toBeCloseTo(metres[i]!, 5);
});
