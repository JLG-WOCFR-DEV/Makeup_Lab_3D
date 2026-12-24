import { blockCoverage, type ScalpCards, type ScalpCoverage } from './hair-scalp-map';

/**
 * hair-volume-v1 (part of hair-shading-v10) : display-only directional occlusion of one style, measured once in a worker.
 * The deep opacity map only sees the key light, while most of the light on the hair comes from the environment. A
 * grid therefore stores, per voxel, how many card layers a ray crosses toward each of the six axis directions (ambient
 * cube): any direction reads the same two texels, with no pass per frame. Cards deposit their covered area projected on
 * each axis; the skin is a dense shell that blocks rays through the head. Hair bends stay below 3 mm, far under a voxel,
 * so the grid is not rebuilt with the motion. This module is pure (no three.js), for the worker and the tests.
 * Not measured: constants are versioned visual choices, in studio units (about 1.1 cm).
 */
export const HAIR_VOLUME = {
  model: 'hair-volume-v1',
  /** Smallest voxel side; the longest side of the grid never exceeds `maxSide` voxels. */
  cell: 0.55,
  maxSide: 64,
  /** Empty voxels kept around the cards, so that clamped reads give an open sky. */
  margin: 2,
  /** Spacing of the deposits on a triangle, their maximum per triangle side, atlas block read by each deposit. */
  sampling: { spacing: 0.3, maxPerEdge: 8, coverageBlock: 8 },
  /** Layers deposited per skin area: dense enough to stop a ray in one voxel. */
  skinLayers: 8,
  /** Layers are stored as n / (n + encoding), so that 8 bits resolve the first layers finely. */
  encoding: 4,
} as const;

export interface HairVolumeSkin {
  positions: Float32Array;
  index: ArrayLike<number>;
}
/** `positive` and `negative`: RGBA8 layers crossed along +x +y +z and −x −y −z, encoded; alpha unused. */
export interface HairVolume {
  size: [number, number, number];
  origin: [number, number, number];
  cell: number;
  positive: Uint8Array;
  negative: Uint8Array;
  ms?: Record<'deposit' | 'sweep', number>;
}

export const encodeLayers = (layers: number) => layers / (layers + HAIR_VOLUME.encoding);
export const decodeLayers = (value: number) => (HAIR_VOLUME.encoding * value) / Math.max(1 / 255, 1 - value);

function bounds(cards: ScalpCards[]) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of cards)
    for (let i = 0; i < positions.length; i++) {
      const axis = i % 3,
        value = positions[i]!;
      if (value < min[axis]!) min[axis] = value;
      if (value > max[axis]!) max[axis] = value;
    }
  return { min, max, empty: !(min[0]! <= max[0]!) };
}

/**
 * Chaque axe résume un sixième du ciel. Par défaut, il n'est suivi que tout droit : une tête éclairée de face est alors
 * coupée net entre clair et noir. Avec un cône, il l'est dans neuf directions penchées de `tilt` (tangente), et ce sont
 * les transmittances qu'on moyenne, d'extinction `extinction` par couche.
 */
export interface HairVolumeCone {
  tilt: number;
  extinction: number;
}

/** Regular barycentric deposits of a triangle: `edges` per side, weights summing to one. */
function eachDeposit(edges: number, visit: (a: number, b: number, weight: number) => void) {
  const weight = 2 / (edges * (edges + 1));
  for (let i = 0; i < edges; i++)
    for (let j = 0; j < edges - i; j++) visit((i + 1 / 3) / edges, (j + 1 / 3) / edges, weight);
}

/** Tent filter along each axis: cards are thin compared to a voxel. */
function blur(field: Float32Array, [nx, ny, nz]: readonly [number, number, number]) {
  const strides = [1, nx, nx * ny],
    lengths = [nx, ny, nz];
  const copy = new Float32Array(field.length);
  for (let axis = 0; axis < 3; axis++) {
    const stride = strides[axis]!,
      length = lengths[axis]!;
    copy.set(field);
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const at = x + nx * (y + ny * z),
            step = [x, y, z][axis]!;
          field[at] =
            (copy[step > 0 ? at - stride : at]! + 2 * copy[at]! + copy[step < length - 1 ? at + stride : at]!) / 4;
        }
  }
}

/** Grid of the visible style, in world units, after the face fit; bends are left at rest. */
export function computeHairVolume(
  skin: HairVolumeSkin,
  cards: ScalpCards[],
  coverage: ScalpCoverage,
  cone: HairVolumeCone | null = null,
): HairVolume {
  const { min, max, empty } = bounds(cards);
  if (empty)
    return { size: [1, 1, 1], origin: [0, 0, 0], cell: 1, positive: new Uint8Array(4), negative: new Uint8Array(4) };
  const started = performance.now();
  const { margin, maxSide, sampling, skinLayers, encoding } = HAIR_VOLUME;
  const longest = Math.max(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!);
  const cell = Math.max(HAIR_VOLUME.cell, longest / (maxSide - 2 * margin));
  const size = [0, 1, 2].map(axis => Math.min(maxSide, Math.ceil((max[axis]! - min[axis]!) / cell) + 2 * margin)) as [
    number,
    number,
    number,
  ];
  const origin = [0, 1, 2].map(axis => min[axis]! - margin * cell) as [number, number, number];
  const [nx, ny, nz] = size,
    voxels = nx * ny * nz;
  const fields = [new Float32Array(voxels), new Float32Array(voxels), new Float32Array(voxels)] as const;
  const voxel = (x: number, y: number, z: number) => {
    const i = Math.floor((x - origin[0]) / cell),
      j = Math.floor((y - origin[1]) / cell),
      k = Math.floor((z - origin[2]) / cell);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
  };
  const cross = [0, 0, 0];
  const triangle = (p: Float32Array, a: number, b: number, c: number) => {
    const ax = p[a * 3]!,
      ay = p[a * 3 + 1]!,
      az = p[a * 3 + 2]!;
    const ux = p[b * 3]! - ax,
      uy = p[b * 3 + 1]! - ay,
      uz = p[b * 3 + 2]! - az,
      vx = p[c * 3]! - ax,
      vy = p[c * 3 + 1]! - ay,
      vz = p[c * 3 + 2]! - az;
    cross[0] = uy * vz - uz * vy;
    cross[1] = uz * vx - ux * vz;
    cross[2] = ux * vy - uy * vx;
    const reach = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz));
    return {
      ax,
      ay,
      az,
      ux,
      uy,
      uz,
      vx,
      vy,
      vz,
      edges: Math.min(sampling.maxPerEdge, Math.max(1, Math.ceil(reach / sampling.spacing))),
    };
  };

  const atlas = blockCoverage(coverage, sampling.coverageBlock),
    area = cell * cell;
  for (const part of cards) {
    const count = part.index ? part.index.length : part.positions.length / 3,
      uv = part.uv;
    for (let t = 0; t + 2 < count; t += 3) {
      const a = part.index ? part.index[t]! : t,
        b = part.index ? part.index[t + 1]! : t + 1,
        c = part.index ? part.index[t + 2]! : t + 2;
      const { ax, ay, az, ux, uy, uz, vx, vy, vz, edges } = triangle(part.positions, a, b, c);
      const projected = [
        Math.abs(cross[0]!) / 2 / area,
        Math.abs(cross[1]!) / 2 / area,
        Math.abs(cross[2]!) / 2 / area,
      ];
      eachDeposit(edges, (s, t2, weight) => {
        const at = voxel(ax + s * ux + t2 * vx, ay + s * uy + t2 * vy, az + s * uz + t2 * vz);
        if (at < 0) return;
        const w = 1 - s - t2,
          cu = w * uv[a * 2]! + s * uv[b * 2]! + t2 * uv[c * 2]!,
          cv = w * uv[a * 2 + 1]! + s * uv[b * 2 + 1]! + t2 * uv[c * 2 + 1]!;
        const column = Math.min(atlas.width - 1, Math.max(0, Math.floor(cu * atlas.width))),
          row = Math.min(atlas.height - 1, Math.max(0, Math.floor(cv * atlas.height)));
        const fraction = (atlas.red[row * atlas.width + column]! / 255) * weight;
        for (let axis = 0; axis < 3; axis++) fields[axis]![at]! += fraction * projected[axis]!;
      });
    }
  }
  for (let t = 0; t + 2 < skin.index.length; t += 3) {
    const a = skin.index[t]!,
      b = skin.index[t + 1]!,
      c = skin.index[t + 2]!;
    const { ax, ay, az, ux, uy, uz, vx, vy, vz, edges } = triangle(skin.positions, a, b, c);
    const layers = (skinLayers * Math.hypot(cross[0]!, cross[1]!, cross[2]!)) / 2 / area;
    eachDeposit(
      Math.min(sampling.maxPerEdge, Math.max(1, Math.ceil((edges * sampling.spacing) / (cell * 0.5)))),
      (s, t2, weight) => {
        const at = voxel(ax + s * ux + t2 * vx, ay + s * uy + t2 * vy, az + s * uz + t2 * vz);
        if (at >= 0) for (let axis = 0; axis < 3; axis++) fields[axis]![at]! += layers * weight;
      },
    );
  }
  for (const field of fields) blur(field, size);
  const deposited = performance.now();

  const positive = new Uint8Array(voxels * 4),
    negative = new Uint8Array(voxels * 4);
  const store = (out: Uint8Array, at: number, axis: number, layers: number) => {
    out[at * 4 + axis] = Math.round((layers / (layers + encoding)) * 255);
  };
  const strides = [1, nx, nx * ny],
    lengths = [nx, ny, nz];
  for (let axis = 0; axis < 3; axis++) {
    const stride = strides[axis]!,
      length = lengths[axis]!,
      field = fields[axis]!;
    const [a1, a2] = [
        [1, 2],
        [0, 2],
        [0, 1],
      ][axis]!,
      n1 = lengths[a1!]!,
      n2 = lengths[a2!]!,
      s1 = strides[a1!]!,
      s2 = strides[a2!]!;
    if (cone) {
      const slice = n1 * n2,
        light = new Float32Array(slice),
        next = new Float32Array(slice),
        mean = new Float32Array(voxels);
      for (const [out, from, by] of [
        [negative, 0, 1],
        [positive, length - 1, -1],
      ] as const) {
        mean.fill(0);
        for (const t1 of [-1, 0, 1])
          for (const t2 of [-1, 0, 1]) {
            const weight = ((t1 ? 1 : 2) * (t2 ? 1 : 2)) / 16,
              // Tranche précédente, lue en bilinéaire à l'endroit d'où vient le rayon ; dehors, ciel ouvert.
              a = t1 * cone.tilt,
              b = t2 * cone.tilt,
              i0 = Math.floor(a),
              j0 = Math.floor(b),
              fa = a - i0,
              fb = b - j0;
            const read = (i: number, j: number) => (i < 0 || j < 0 || i >= n1 || j >= n2 ? 1 : light[j * n1 + i]!);
            light.fill(1);
            for (let k = from; k >= 0 && k < length; k += by) {
              for (let j = 0; j < n2; j++)
                for (let i = 0; i < n1; i++) {
                  const at = i * s1 + j * s2 + k * stride,
                    x = i + i0,
                    y = j + j0,
                    through = Math.exp((-cone.extinction * field[at]!) / 2),
                    arrives =
                      ((read(x, y) * (1 - fa) + read(x + 1, y) * fa) * (1 - fb) +
                        (read(x, y + 1) * (1 - fa) + read(x + 1, y + 1) * fa) * fb) *
                      through;
                  mean[at]! += weight * arrives;
                  next[j * n1 + i] = arrives * through;
                }
              light.set(next);
            }
          }
        for (let at = 0; at < voxels; at++)
          store(out, at, axis, Math.max(0, -Math.log(Math.max(1e-9, mean[at]!)) / cone.extinction));
      }
      continue;
    }
    for (let j = 0; j < n2; j++)
      for (let i = 0; i < n1; i++) {
        const line = i * s1 + j * s2;
        let sum = 0;
        for (let k = 0; k < length; k++) {
          const at = line + k * stride;
          store(negative, at, axis, sum + field[at]! / 2);
          sum += field[at]!;
        }
        sum = 0;
        for (let k = length - 1; k >= 0; k--) {
          const at = line + k * stride;
          store(positive, at, axis, sum + field[at]! / 2);
          sum += field[at]!;
        }
      }
  }
  for (let i = 3; i < voxels * 4; i += 4) positive[i] = negative[i] = 255;
  return {
    size,
    origin,
    cell,
    positive,
    negative,
    ms: { deposit: deposited - started, sweep: performance.now() - deposited },
  };
}
