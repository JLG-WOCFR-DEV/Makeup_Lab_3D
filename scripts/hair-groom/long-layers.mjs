// Long dégradé : longueurs souples sous les épaules, une part devant, le reste dans le dos ; étages longs, mèches du
// visage étagées de la joue à la clavicule. Même générateur que le « Rachel » (falls.mjs), posé sur le buste.
import { bustField, drapeStrands } from '../../apps/web-studio/src/hair-drape.ts';
import { falls } from './falls.mjs';
import { mesh } from './head.mjs';
import { HAIRLINE } from './swept.mjs';

export const LONG_LAYERS = {
  model: 'atelier-long-layers-v1',
  seed: 20261248,
  line: HAIRLINE,
  tolerance: 0.0006,
  back: 0.3,
  forward: 0.32,
  ahead: [3.1, 0.9],
  inner: 0.2,
  lift: 0.3,
  layerAt: 0.034,
  supple: 0.036,
  split: 0.7,
  group: 0.82,
  width: 0.005,
  loose: 0.01,
  thin: 0.35,
  locks: 380,
  count: 14_600,
  crown: { polar: 0.75, extra: 1_100, most: 0.02 },
  ears: { azimuth: 92, half: 24, polar: 0.95, extra: 800 },
  fill: 1_700,
  baby: 420,
  steady: true,
  part: { front: [8, 0.93], crown: [176, 0.32] },
  hem: [
    [-180, 1.275],
    [-120, 1.29],
    [-75, 1.315],
    [0, 1.33],
    [75, 1.315],
    [120, 1.29],
    [180, 1.275],
  ],
  drape: {
    field: bustField(mesh.positions, mesh.index),
    front: 110,
    steer: 0.5,
    most: 116,
    span: 3,
    thin: 0.11,
    width: 1,
  },
  layers: { top: 0.4, side: 0.43, front: 0.95, free: [1.0, 1.4], taper: 0.26, flick: 0.05, span: 0.08 },
  fringe: {
    half: 88,
    depth: 0.32,
    open: 2,
    turn: 0.4,
    span: 0.09,
    knot: { polar: 0.6, radius: 0.17, count: 380 },
    shell: 0.018,
    extra: 1_500,
    hem: [
      [-90, 1.36],
      [-75, 1.4],
      [-58, 1.46],
      [-42, 1.535],
      [0, 1.59],
      [42, 1.535],
      [58, 1.46],
      [75, 1.4],
      [90, 1.36],
    ],
  },
  shell: { top: 0.02, side: 0.033, behind: 0.033 },
  ragged: 0.03,
  wave: { size: 0.011, length: 0.2, from: 0.1, sheet: 0.75 },
};
/** Un cheveu court de la lisière peut replier sa pointe contre l'oreille : il est écarté. */
const folded = ({ path }) =>
  path.some((q, k) => {
    if (k < 2) return false;
    const [a, b] = [k - 1, k].map(i => path[i].map((v, c) => v - path[i - 1][c])),
      [la, lb] = [Math.hypot(...a), Math.hypot(...b)];
    return la > 0.002 && lb > 0.002 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < -0.15 * la * lb;
  });
/** Posée deux fois sur son propre buste : le studio, qui refait la pose, ne la déplace alors plus. */
export function build(P = LONG_LAYERS) {
  const strands = falls(P).filter(strand => !folded(strand)),
    starts = [0];
  for (const { path } of strands) starts.push(starts.at(-1) + path.length);
  const points = Float32Array.from(strands.flatMap(({ path }) => path.flat())),
    set = { count: strands.length, starts };
  for (let pass = 0; pass < (P.drape.passes ?? 2); pass++)
    drapeStrands(set, points, P.drape.field, undefined, P.drape.model);
  return strands.map((strand, s) => ({
    ...strand,
    path: strand.path.map((_, i) => [0, 1, 2].map(c => points[(starts[s] + i) * 3 + c])),
  }));
}
