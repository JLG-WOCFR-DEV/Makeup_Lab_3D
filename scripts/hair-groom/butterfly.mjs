// Papillon : un étage court, gonflé, qui s'arrête à la mâchoire et rebique comme deux ailes, sur des longueurs gardées
// du long dégradé. Mêmes longueurs posées sur le buste (long-layers.mjs), mêmes cheveux qui tombent (falls.mjs).
import { LONG_LAYERS, build as drape } from './long-layers.mjs';

export const BUTTERFLY = {
  ...LONG_LAYERS,
  model: 'atelier-butterfly-v1',
  seed: 20261249,
  lift: 0.42,
  back: 0,
  ears: { azimuth: 92, half: 24, polar: 0.95, extra: 1_600 },
  forward: 0.42,
  count: 15_600,
  group: 0.9,
  loose: 0.006,
  ragged: 0.02,
  drape: { ...LONG_LAYERS.drape, front: 125 },
  layers: {
    top: 0.325,
    side: 0.24,
    front: 0.95,
    free: [0.78, 1.15],
    taper: 0.22,
    flick: 0.72,
    span: 0.12,
    above: [1.46, 1.54],
  },
  wave: { size: 0.017, length: 0.24, from: 0.1, sheet: 0.85 },
  fringe: {
    ...LONG_LAYERS.fringe,
    half: 100,
    depth: 0.3,
    turn: 0.3,
    span: 0.1,
    flick: { turn: 0.56, span: 0.085 },
    shell: 0.024,
    hem: [
      [-90, 1.47],
      [-75, 1.485],
      [-58, 1.515],
      [-42, 1.56],
      [0, 1.62],
      [42, 1.56],
      [58, 1.515],
      [75, 1.485],
      [90, 1.47],
    ],
  },
  shell: { top: 0.028, side: 0.034, behind: 0.036 },
};
export const build = (P = BUTTERFLY) => drape(P);
