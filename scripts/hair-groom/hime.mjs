// Hime : trois lignes nettes, frange droite aux sourcils, mèches latérales coupées à la joue, longueurs lisses au même
// trait dans le dos. Longueurs posées sur le buste (long-layers.mjs), cheveux qui tombent (falls.mjs).
import { LONG_LAYERS, build as drape } from './long-layers.mjs';

const { line, drape: bust } = LONG_LAYERS;

export const HIME = {
  model: 'atelier-hime-v1',
  seed: 20261250,
  line,
  tolerance: 0.0004,
  back: 0,
  forward: 0.3,
  ahead: [3.1, 0.9],
  inner: 0.25,
  lift: 0.18,
  layerAt: 0.03,
  supple: 0.03,
  split: 0.35,
  group: 0.6,
  width: 0.0032,
  loose: 0.006,
  thin: 0.05,
  locks: 440,
  count: 17_400,
  fill: 1_700,
  baby: 380,
  steady: true,
  part: { front: [0, 0.93], crown: [180, 0.3] },
  // Au-dessus du bord du buste modélisé : plus bas, les pointes passeraient dessous et se froisseraient en bougeant.
  hem: LONG_LAYERS.hem,
  drape: { ...bust, front: 120, thin: 0.02 },
  fringe: {
    half: 66,
    depth: 0.42,
    shell: 0.007,
    extra: 1_900,
    knot: { polar: 0.52, radius: 0.14, count: 260 },
    hem: [
      [-70, 1.64],
      [0, 1.646],
      [70, 1.64],
    ],
  },
  sides: { to: 86, polar: 0.2, y: 1.557, ahead: 0.5, clear: 0.071 },
  shell: { top: 0.011, side: 0.018, behind: 0.02 },
  ragged: 0.0022,
  wave: { size: 0.0008, length: 0.14, from: 0.06, sheet: 0.8 },
};
export const build = (P = HIME) => drape(P);
