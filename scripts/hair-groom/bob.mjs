// Carrés : six réglages du même générateur (falls.mjs). Hauteurs en mètres ; sur la tête neutre, bas des lèvres ≈ 1,55,
// menton ≈ 1,53, angle de la mâchoire ≈ 1,545, épaules sous 1,49.
import { falls } from './falls.mjs';
import { HAIRLINE } from './swept.mjs';

const level = y => [
  [-180, y],
  [0, y],
  [180, y],
];
/** Trait symétrique, de la nuque au visage. */
const slope = points =>
  [...points.map(([a, y]) => [-a, y]).reverse(), ...points].filter(([a], i, all) => !i || a > all[i - 1][0]);
const COMMON = {
  line: HAIRLINE,
  back: 0.7,
  inner: 0.25,
  lift: 0.2,
  layerAt: 0.03,
  supple: 0.03,
  split: 0.45,
  group: 0.6,
  width: 0.003,
  loose: 0.02,
  thin: 0.08,
  locks: 420,
  count: 17_400,
  fill: 1_700,
  baby: 420,
  tolerance: 0.00028,
};
/** Carré droit : une seule ligne nette au menton, raie presque au milieu, lisse. */
export const BOB = {
  ...COMMON,
  model: 'atelier-bob-v1',
  seed: 20261227,
  part: { front: [4, 0.93], crown: [180, 0.3] },
  hem: level(1.522),
  shell: { top: 0.01, side: 0.017, behind: 0.018 },
  under: { span: 0.055, turn: 0.4 },
  ragged: 0.0025,
  wave: { size: 0.0006, length: 0.09, from: 0.05 },
};
/** Carré français : au bas des lèvres, frange souple aux sourcils, texture ondulée. */
export const FRENCH_BOB = {
  ...COMMON,
  model: 'atelier-bob-french-v1',
  seed: 20261228,
  // Les côtés retombent contre la frange au lieu de filer vers l'arrière.
  back: 0.22,
  part: { front: [-6, 0.93], crown: [175, 0.32] },
  hem: level(1.542),
  fringe: {
    half: 56,
    depth: 0.4,
    shell: 0.006,
    extra: 1_500,
    hem: [
      [-60, 1.628],
      [-40, 1.638],
      [0, 1.647],
      [40, 1.638],
      [60, 1.628],
    ],
  },
  shell: { top: 0.013, side: 0.021, behind: 0.02 },
  under: { span: 0.05, turn: 0.3 },
  split: 0.75,
  group: 0.75,
  ragged: 0.006,
  loose: 0.035,
  wave: { size: 0.0042, length: 0.062, from: 0.02 },
};
/** Carré plongeant : nuque courte et bombée, pointes longues devant. */
export const ANGLED_BOB = {
  ...COMMON,
  model: 'atelier-bob-angled-v1',
  seed: 20261229,
  part: { front: [22, 0.95], crown: [165, 0.34] },
  hem: slope([
    [0, 1.496],
    [55, 1.5],
    [90, 1.518],
    [130, 1.543],
    [180, 1.553],
  ]),
  shell: { top: 0.012, side: 0.017, behind: 0.027 },
  under: { span: 0.06, turn: 0.55 },
  back: 0.5,
  ragged: 0.003,
  wave: { size: 0.0008, length: 0.09, from: 0.05 },
};
/** Carré italien : sous le menton, plein, raie de côté marquée, grandes ondulations souples. */
export const ITALIAN_BOB = {
  ...COMMON,
  model: 'atelier-bob-italian-v1',
  seed: 20261230,
  tolerance: 0.0005,
  part: { front: [30, 0.96], crown: [160, 0.36] },
  hem: level(1.508),
  shell: { top: 0.02, side: 0.027, behind: 0.027 },
  under: { span: 0.06, turn: 0.5 },
  lift: 0.5,
  split: 0.7,
  group: 0.72,
  ragged: 0.005,
  wave: { size: 0.0062, length: 0.095, from: 0.03 },
};
/** Micro-carré : à hauteur des lèvres, raie au milieu, trait net, nuque rase dessous. */
export const MICRO_BOB = {
  ...COMMON,
  model: 'atelier-bob-micro-v1',
  seed: 20261231,
  part: { front: [0, 0.93], crown: [180, 0.3] },
  hem: level(1.561),
  shell: { top: 0.01, side: 0.017, behind: 0.018 },
  under: { span: 0.045, turn: 0.35 },
  ragged: 0.0018,
  wave: { size: 0.0004, length: 0.09, from: 0.05 },
};
/** Lob, carré long : frôle les épaules, un peu plus long devant, raie décalée, ondulations souples et pointes légères. */
export const LOB = {
  ...COMMON,
  model: 'atelier-lob-v1',
  seed: 20261232,
  tolerance: 0.0005,
  part: { front: [16, 0.95], crown: [170, 0.32] },
  hem: slope([
    [0, 1.452],
    [60, 1.455],
    [100, 1.468],
    [140, 1.476],
    [180, 1.476],
  ]),
  shell: { top: 0.015, side: 0.021, behind: 0.022 },
  under: { span: 0.05, turn: 0.15 },
  steady: true,
  lift: 0.35,
  split: 0.5,
  group: 0.7,
  ragged: 0.005,
  width: 0.0038,
  thin: 0.12,
  loose: 0.02,
  wave: { size: 0.0085, length: 0.125, from: 0.07, sheet: 0.8 },
};
const CUTS = {
  lob: LOB,
  bob: BOB,
  'bob-french': FRENCH_BOB,
  'bob-angled': ANGLED_BOB,
  'bob-italian': ITALIAN_BOB,
  'bob-micro': MICRO_BOB,
};
/** Modèle et mèches d'un carré ; `options` remplace des réglages (essais allégés). */
export const cut = name => ({
  model: CUTS[name].model,
  build: (options = {}) => falls({ ...CUTS[name], ...options }),
});
