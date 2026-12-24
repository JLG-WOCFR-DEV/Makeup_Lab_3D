// Ondulations Hollywood : raie de côté profonde, dessus lisse, puis de grands crans brillants qui font le tour de la tête
// en lignes continues. Longueurs du long dégradé (long-layers.mjs), posées sur le buste par hair-drape-fit-v2.
import { HAIR_DRAPE_WAVES } from '../../apps/web-studio/src/hair-drape.ts';
import { LONG_LAYERS, build as drape } from './long-layers.mjs';

export const HOLLYWOOD = {
  ...LONG_LAYERS,
  model: 'atelier-hollywood-v1',
  seed: 20261251,
  count: 14_400,
  tolerance: 0.001,
  part: { front: [34, 0.9], crown: [168, 0.3] },
  back: 0.5,
  supple: 0.03,
  clear: 0.06,
  ears: { azimuth: 62, half: 52, polar: 0.62, extra: 3_000 },
  forward: 0.5,
  split: 0.35,
  group: 0.4,
  width: 0.009,
  crown: { polar: 0.75, extra: 900, most: 0.022 },
  loose: 0.006,
  layers: undefined,
  fringe: undefined,
  ragged: 0.012,
  drape: { ...LONG_LAYERS.drape, front: [260, 120], thin: 0.05, passes: 4, model: HAIR_DRAPE_WAVES },
  shell: { top: 0.013, side: 0.012, behind: 0.028 },
  wave: {
    size: 0.016,
    length: 0.105,
    from: 0.04,
    crest: { high: [1.72, 1.62], lean: 1, phase: 1.4, depth: 0.016, fill: 0, stray: 0.25 },
  },
};
/** Un cheveu seul devant le visage se voit comme un fil : il lui faut des voisins à hauteur d'œil, de bouche et de cou. */
const LEVELS = [1.66, 1.6, 1.54, 1.48],
  CELL = 0.005,
  LEAST = 14,
  /** Un cheveu retombé de l'épaule après la coupe dépasserait du trait. */
  LOW = 1.24;
export function build(P = HOLLYWOOD) {
  const strands = drape(P).filter(({ path }) => path.at(-1)[1] > LOW),
    crowd = new Map(),
    cells = strands.map(({ path }) =>
      LEVELS.flatMap((y, level) => {
        const k = path.findIndex((q, i) => i && path[i - 1][1] >= y && q[1] < y);
        return k > 0 && path[k][2] > 0.03
          ? [[level, Math.round(path[k][0] / CELL), Math.round(path[k][2] / CELL)]]
          : [];
      }),
    );
  for (const cell of cells.flat()) crowd.set(cell.join(), (crowd.get(cell.join()) ?? 0) + 1);
  return strands.filter((_, s) =>
    cells[s].every(([level, i, j]) => {
      let near = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) near += crowd.get([level, i + a, j + b].join()) ?? 0;
      return near > LEAST;
    }),
  );
}
