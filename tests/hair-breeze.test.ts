import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { HAIR_BREEZE, HairBreeze, eddyTile, setHairBreeze } from '../apps/web-studio/src/hair-breeze';
import {
  HAIR_AIR,
  HAIR_DYNAMICS,
  HairDynamics,
  type HairDrive,
  type HairRig,
} from '../apps/web-studio/src/hair-dynamics';

const P = HAIR_DYNAMICS.nodes,
  GUIDES = 24;
/** Rideau de 24 guides de 30 cm autour de la tête, sans peau à toucher. */
function rig(): HairRig {
  const total = GUIDES * P,
    rest = new Float32Array(total * 3),
    free = new Float32Array(total),
    size = [4, 4, 4];
  for (let g = 0; g < GUIDES; g++)
    for (let i = 0; i < P; i++) {
      const n = g * P + i,
        a = (g / GUIDES) * 2 * Math.PI;
      rest.set([Math.sin(a) * 0.1, 1.65 - i * 0.02, Math.cos(a) * 0.1], n * 3);
      free[n] = i * 0.02;
    }
  return {
    guides: GUIDES,
    rest,
    free,
    gap: new Float32Array(total).fill(1),
    slack: new Float32Array(total).fill(1),
    neighbours: Uint8Array.from({ length: GUIDES * HAIR_DYNAMICS.neighbours }, (_, k) => {
      const g = Math.floor(k / HAIR_DYNAMICS.neighbours);
      return (g + [1, GUIDES - 1, 2, GUIDES - 2][k % 4]!) % GUIDES;
    }),
    skinVertex: new Int32Array(total).fill(-1),
    outward: new Float32Array(total * 3),
    bind: new Uint16Array(0),
    field: { origin: [-1, 0, -1], cell: 1, size, distance: new Float32Array(64).fill(1), stretch: 1 } as never,
  };
}
const drive = (breeze: number): HairDrive => ({
    spin: [0, 0, 0],
    down: [0, -1, 0],
    pivot: [0, 1.54, 0.005],
    breeze,
  }),
  print = (values: Float32Array) => createHash('sha256').update(Buffer.from(values.buffer)).digest('hex').slice(0, 16);

afterEach(() => setHairBreeze(false));

/** Accélération de l'air au même endroit au fil du temps : `points × instants × 3`. */
function record(points: [number, number, number][], seconds = 120, every = 0.1) {
  const air = new HairBreeze(),
    rest = Float32Array.from(points.flat()),
    free = new Float32Array(points.length).fill(0.2),
    out = new Float32Array(rest.length);
  return Array.from({ length: seconds / every }, (_, i) => {
    air.fill(rest, free, i * every, 1, out);
    return out.slice();
  });
}
const correlation = (rows: Float32Array[], a: number, b: number, lag = 0) => {
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i + lag < rows.length; i++)
    for (let c = 0; c < 3; c++) {
      const u = rows[i]![a * 3 + c]!,
        v = rows[i + lag]![b * 3 + c]!;
      ab += u * v;
      aa += u * u;
      bb += v * v;
    }
  return ab / Math.sqrt(aa * bb);
};

describe('hair-breeze-v1', () => {
  it('laisse la brise d’origine au bit près quand elle est éteinte, même après un passage', () => {
    const run = () => {
      const motion = new HairDynamics(rig());
      for (let f = 0; f < 600; f++) motion.step(1 / 60, drive(1));
      return print(motion.shift);
    };
    // Empreinte relevée avant l'ajout du courant d'air.
    expect(run()).toBe('d6a4f7a81985e842');
    setHairBreeze(true);
    expect(run()).not.toBe('d6a4f7a81985e842');
    setHairBreeze(false);
    expect(HAIR_AIR.current).toBeNull();
    expect(run()).toBe('d6a4f7a81985e842');
  });
  it('décrit un air qui tourne sans sortir de nulle part', () => {
    const tile = eddyTile(),
      N = HAIR_BREEZE.size,
      at = (x: number, y: number, z: number, c: number) =>
        tile[(((z + N) % N) * N * N + ((y + N) % N) * N + ((x + N) % N)) * 3 + c]!;
    let worst = 0,
      energy = 0;
    for (let z = 0; z < N; z++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const out =
            at(x + 1, y, z, 0) -
            at(x - 1, y, z, 0) +
            at(x, y + 1, z, 1) -
            at(x, y - 1, z, 1) +
            at(x, y, z + 1, 2) -
            at(x, y, z - 1, 2);
          worst = Math.max(worst, Math.abs(out));
          energy += at(x, y, z, 0) ** 2 + at(x, y, z, 1) ** 2 + at(x, y, z, 2) ** 2;
        }
    expect(worst).toBeLessThan(1e-5);
    expect(energy / N ** 3).toBeCloseTo(1, 4);
  });
  it('garde la force de la brise d’origine, sans pousser la coupe d’un côté', () => {
    const rows = record(
      [
        [0, 1.5, 0.1],
        [0.1, 1.45, 0],
        [-0.1, 1.4, -0.05],
      ],
      600,
    );
    let energy = 0;
    const mean = new Float64Array(9);
    for (const row of rows)
      row.forEach((v, i) => {
        energy += v * v;
        mean[i]! += v / rows.length;
      });
    // La brise d'origine : 0,46 fois le gain, en moyenne quadratique.
    const level = Math.sqrt(energy / rows.length / 3);
    expect(level).toBeGreaterThan(0.46 * 0.85);
    expect(level).toBeLessThan(0.46 * 1.15);
    for (const v of mean) expect(Math.abs(v)).toBeLessThan(0.12);
  });
  it('fait bouger ensemble deux mèches voisines, pas deux mèches éloignées, et traverse la chevelure', () => {
    const [x, y, z] = HAIR_BREEZE.toward,
      length = Math.hypot(x, y, z),
      along = (d: number): [number, number, number] => [(x / length) * d, 1.5 + (y / length) * d, (z / length) * d],
      rows = record([along(0), along(0.01), along(0.2)], 600),
      lag = Math.round(0.2 / HAIR_BREEZE.speed / 0.1);
    expect(correlation(rows, 0, 1)).toBeGreaterThan(0.95);
    expect(correlation(rows, 0, 2)).toBeLessThan(0.6);
    expect(correlation(rows, 0, 2, lag)).toBeGreaterThan(correlation(rows, 0, 2) + 0.2);
  });
  it('bouge aussi de haut en bas, reste borné et revient au repos exact', () => {
    setHairBreeze(true);
    const motion = new HairDynamics(rig());
    let most = 0;
    for (let f = 0; f < 60 * 60; f++) {
      motion.step(1 / 60, drive(1));
      most = Math.max(most, motion.stats.maximum);
    }
    expect(motion.shift.every(Number.isFinite)).toBe(true);
    expect(most).toBeGreaterThan(0.001);
    expect(most).toBeLessThan(0.02);
    motion.reset();
    expect(motion.shift.every(v => v === 0)).toBe(true);
  });
});
