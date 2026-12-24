/**
 * hair-scalp-v1 (part of hair-shading-v2) : display-only scalp under the visible style, on the MetaHuman skin UV0.
 * The Epic cards come without their helmet or a scalp texture, so the skin between strands looked like bare forehead.
 * When a style is shown, a worker measures from its cards, per skin texel:
 * - R, roots: fibre coverage lying on the skin (within a few millimetres), as layers of coverage per skin area;
 * - G, occlusion: fibre coverage above the skin up to about 2.7 cm, weighted by the solid angle it hides.
 * `hair-scalp.ts` then darkens the skin through the fibres' colour where roots are dense, draws procedural follicles
 * whose presence thins out with the root density (a gradual hairline), roughens it, and removes ambient light under
 * the hair. Never part of a look or a project; painted fields and the canonical mapping are untouched.
 * This module is pure (no three.js), for the worker and the tests.
 * Not measured: constants are versioned visual choices, in studio units (about 1.1 cm).
 */
export const HAIR_SCALP = {
  model: 'hair-scalp-v1',
  /** Skin UV0 texels per side. */
  size: 256,
  /**
   * Sample spacing on the cards (studio units): fine on cards that come close to the skin, coarse elsewhere. Samples
   * read the coverage atlas averaged over `coverageBlock`² texels, so each carries a fraction instead of 0 or 1.
   */
  sampling: { fine: 0.12, coarse: 0.4, skinCell: 0.5, maxPerTriangle: 256, coverageBlock: 8 },
  /** Roots: heights above the skin counted, lateral Gaussian width, gain from coverage layers to density. */
  roots: { below: -0.2, above: 0.35, sigma: 0.15, cell: 0.1, gain: 1.5 },
  /** Occlusion: heights counted, nearest distance considered, gain from hidden solid angle to occlusion; one texel in `stride`² measured. */
  occlusion: { above: 2.5, nearest: 0.3, cell: 0.5, gain: 0.8, stride: 2 },
  /** Texels copied over UV seams so that bilinear filtering never reads an empty texel. */
  dilate: 2,
  /** Shading: tint through the fibres, follicles, roughness, ambient occlusion. */
  shading: {
    tint: 0.55,
    follicles: { frequency: 420, radius: 0.22, presence: 1.25, opacity: 0.8, fade: [0.35, 0.8] },
    roughness: 0.85,
    roughen: 0.7,
    occlusion: 0.75,
  },
} as const;

/**
 * hair-scalp-v2 (9 décembre 2026, à la demande de l'utilisateur : « densifie le dessus du carré court ») : sous-couche.
 * Les cartes du dessus d'une coupe volumineuse (carré court) passent à plus de 4 mm du crâne : v1 n'y voit aucune racine
 * et la peau nue du MetaHuman reste visible entre les mèches, vue de dessus. Une vraie chevelure montre là d'autres
 * cheveux, pas la peau. v2 ajoute un canal B, la sous-couche, mesuré dans le même worker :
 * - cuir chevelu = tout ce qui est au-dessus de la ligne d'implantation : autour du centre des racines (R ≥ seuil),
 *   chaque azimut garde l'angle polaire de ses racines les plus basses (quantile, puis minimum des azimuts voisins) ;
 *   le sommet sans racine se remplit, le front, les oreilles et la nuque sous la lisière ne reçoivent rien ;
 * - multiplié par le volume de cheveux au-dessus (occlusion v1 passée par `volume`).
 * Le shader y montre la peau vue à travers deux épaisseurs de fibres. Les constantes v1 restent inchangées ; seule la
 * sous-couche s'ajoute, à partir de hair-shading-v17. Unités du studio, comme v1.
 */
export const HAIR_SCALP_V2 = {
  model: 'hair-scalp-v2',
  underlayer: { rootThreshold: 0.3, bins: 48, quantile: 0.9, fade: 0.12, volume: [0.15, 0.6] },
  shading: { underlayer: 0.85 },
} as const;

/** Coverage atlas of the cards (Attribute R, glTF image coordinates), as kept for picking. */
export interface ScalpCoverage {
  width: number;
  height: number;
  red: Uint8Array;
}
/** Skin in world units: positions and normals per vertex, UV0 in glTF image coordinates. */
export interface ScalpSkin {
  positions: Float32Array;
  normals: Float32Array;
  uv: ArrayLike<number>;
  index: ArrayLike<number>;
}
/** One mesh of cards in world units, with its UVs into the coverage atlas (shared by every mesh of a style). */
export interface ScalpCards {
  positions: Float32Array;
  uv: ArrayLike<number>;
  index: ArrayLike<number> | null;
  /** Mèches : 1 par segment (deux triangles) qui pend loin de sa racine ; il ombre la peau sans y être planté. */
  hanging?: Uint8Array;
}
/** `ms`: CPU time per stage, for reports only. */
export interface ScalpMap {
  size: number;
  roots: Float32Array;
  occlusion: Float32Array;
  /** hair-scalp-v2 : sous-couche de cheveux sur le cuir chevelu (0 hors du crâne ou sans volume au-dessus). */
  underlayer: Float32Array;
  ms?: Record<'sampling' | 'skin' | 'roots' | 'occlusion' | 'underlayer' | 'dilate', number>;
}

/** Mean coverage over blocks of `block`² texels (the Epic atlas is binary: strands of 1 to 2 texels). */
export function blockCoverage(mask: ScalpCoverage, block: number): ScalpCoverage {
  const width = Math.ceil(mask.width / block),
    height = Math.ceil(mask.height / block),
    sums = new Uint32Array(width * height);
  for (let y = 0; y < mask.height; y++) {
    const row = Math.floor(y / block) * width,
      from = y * mask.width;
    for (let x = 0; x < mask.width; x++) sums[row + Math.floor(x / block)]! += mask.red[from + x]!;
  }
  const red = new Uint8Array(width * height);
  for (let i = 0; i < red.length; i++) red[i] = Math.round(sums[i]! / (block * block));
  return { width, height, red };
}

/** Axis-aligned box of the cards, grown by `margin`. */
function cardBounds(cards: ScalpCards[], margin: number) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const part of cards)
    for (let i = 0; i < part.positions.length; i++) {
      const axis = i % 3,
        value = part.positions[i]!;
      if (value < min[axis]!) min[axis] = value;
      if (value > max[axis]!) max[axis] = value;
    }
  return { min: min.map(v => v - margin), max: max.map(v => v + margin), empty: !(min[0]! <= max[0]!) };
}

/**
 * Coverage-weighted card area summed per voxel, with its centroid; then the voxels are bucketed by the query reach, so a
 * neighbourhood query reads 27 buckets (compressed rows, no dense voxel grid). Keys stay small integers for the map.
 */
class Voxels {
  private ids = new Map<number, number>();
  weight: number[] = [];
  x: number[] = [];
  y: number[] = [];
  z: number[] = [];
  start = new Int32Array(0);
  members = new Int32Array(0);
  span = 0;
  reach = 1;
  constructor(
    readonly cell: number,
    readonly origin: number[],
    private extent: number,
  ) {}
  add(x: number, y: number, z: number, w: number) {
    const o = this.origin,
      cell = this.cell;
    const key =
      (Math.floor((z - o[2]!) / cell) * 1024 + Math.floor((y - o[1]!) / cell)) * 1024 + Math.floor((x - o[0]!) / cell);
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.weight.length;
      this.ids.set(key, id);
      this.weight.push(0);
      this.x.push(0);
      this.y.push(0);
      this.z.push(0);
    }
    this.weight[id]! += w;
    this.x[id]! += x * w;
    this.y[id]! += y * w;
    this.z[id]! += z * w;
  }
  /** Centroids from the sums, then buckets of side `reach`. */
  finish(reach: number) {
    const span = (this.span = Math.ceil(this.extent / reach) + 1),
      o = this.origin;
    this.reach = reach;
    const buckets = span ** 3,
      start = new Int32Array(buckets + 1),
      slot = new Int32Array(this.weight.length);
    for (let id = 0; id < this.weight.length; id++) {
      const w = this.weight[id]!,
        x = (this.x[id]! /= w),
        y = (this.y[id]! /= w),
        z = (this.z[id]! /= w);
      const i = Math.floor((x - o[0]!) / reach),
        j = Math.floor((y - o[1]!) / reach),
        k = Math.floor((z - o[2]!) / reach);
      slot[id] = (k * span + j) * span + i;
      start[slot[id]! + 1]!++;
    }
    for (let b = 0; b < buckets; b++) start[b + 1]! += start[b]!;
    const fill = start.slice(0, buckets),
      members = new Int32Array(start[buckets]!);
    for (let id = 0; id < slot.length; id++) members[fill[slot[id]!]!++] = id;
    this.start = start;
    this.members = members;
  }
  /** Bucket coordinate of a point along one axis. */
  bucketOf(value: number, axis: number) {
    return Math.floor((value - this.origin[axis]!) / this.reach);
  }
}

/** R2 low-discrepancy points folded into the triangle: deterministic, so the map never changes between loads. */
const R2 = [0.7548776662466927, 0.5698402909980532] as const;

/**
 * Root density and occlusion of the cards over each skin texel. Pure function of the arrays: the same style on the same
 * face gives the same map. Texels outside the skin's UV0 stay 0, except within `dilate` texels of a covered one.
 */
export function computeScalpMap(
  skin: ScalpSkin,
  cards: ScalpCards[],
  coverage: ScalpCoverage,
  size: number = HAIR_SCALP.size,
): ScalpMap {
  const { sampling, roots, occlusion, dilate } = HAIR_SCALP;
  let clock = performance.now();
  const lap = () => {
    const now = performance.now(),
      spent = now - clock;
    clock = now;
    return spent;
  };
  const roots2D = new Float32Array(size * size),
    occlusion2D = new Float32Array(size * size),
    underlayer2D = new Float32Array(size * size);
  const bounds = cardBounds(cards, occlusion.above + occlusion.cell);
  if (bounds.empty) return { size, roots: roots2D, occlusion: occlusion2D, underlayer: underlayer2D };
  const o = bounds.min,
    extent = Math.max(...bounds.max.map((v, axis) => v - o[axis]!));
  const inside = (x: number, y: number, z: number) =>
    x >= o[0]! && y >= o[1]! && z >= o[2]! && x <= bounds.max[0]! && y <= bounds.max[1]! && z <= bounds.max[2]!;
  const near = new Voxels(roots.cell, o, extent),
    far = new Voxels(occlusion.cell, o, extent);

  // Cells near the skin: cards there are sampled finely for the roots; all cards coarsely for the occlusion.
  const { fine, coarse, skinCell, maxPerTriangle, coverageBlock } = sampling;
  const cellKey = (x: number, y: number, z: number) =>
    (Math.floor((z - o[2]!) / skinCell) * 1024 + Math.floor((y - o[1]!) / skinCell)) * 1024 +
    Math.floor((x - o[0]!) / skinCell);
  const skinCells = new Set<number>();
  for (let i = 0; i < skin.positions.length; i += 3) {
    const x = skin.positions[i]!,
      y = skin.positions[i + 1]!,
      z = skin.positions[i + 2]!;
    if (!inside(x, y, z)) continue;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          skinCells.add(cellKey(x + dx * skinCell, y + dy * skinCell, z + dz * skinCell));
  }
  // Sample the cards: area per point times the mean atlas coverage around that point (nearest block).
  const mean = blockCoverage(coverage, coverageBlock),
    mw = mean.width,
    mh = mean.height;
  const corners = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1 / 3, 1 / 3],
  ] as const;
  for (const part of cards) {
    const p = part.positions,
      t = part.uv,
      count = part.index ? part.index.length : p.length / 3;
    for (let tri = 0; tri < count; tri += 3) {
      const i0 = part.index ? part.index[tri]! : tri,
        i1 = part.index ? part.index[tri + 1]! : tri + 1,
        i2 = part.index ? part.index[tri + 2]! : tri + 2;
      const ax = p[i0 * 3]!,
        ay = p[i0 * 3 + 1]!,
        az = p[i0 * 3 + 2]!;
      const bx = p[i1 * 3]! - ax,
        by = p[i1 * 3 + 1]! - ay,
        bz = p[i1 * 3 + 2]! - az;
      const cx = p[i2 * 3]! - ax,
        cy = p[i2 * 3 + 1]! - ay,
        cz = p[i2 * 3 + 2]! - az;
      const area = Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx) / 2;
      if (!(area > 0)) continue;
      const tu0 = t[i0 * 2]!,
        tv0 = t[i0 * 2 + 1]!,
        tu1 = t[i1 * 2]! - tu0,
        tv1 = t[i1 * 2 + 1]! - tv0,
        tu2 = t[i2 * 2]! - tu0,
        tv2 = t[i2 * 2 + 1]! - tv0;
      const close = corners.some(([u, v]) =>
        skinCells.has(cellKey(ax + bx * u + cx * v, ay + by * u + cy * v, az + bz * u + cz * v)),
      );
      for (let pass = close && !part.hanging?.[Math.floor(tri / 6)] ? 0 : 1; pass < 2; pass++) {
        const target = pass === 0 ? near : far,
          spacing = pass === 0 ? fine : coarse;
        const n = Math.min(maxPerTriangle, Math.max(1, Math.ceil(area / (spacing * spacing))));
        for (let s = 1; s <= n; s++) {
          let u = (0.5 + R2[0] * s) % 1,
            v = (0.5 + R2[1] * s) % 1;
          if (u + v > 1) {
            u = 1 - u;
            v = 1 - v;
          }
          const mu = Math.min(mw - 1, Math.max(0, Math.floor((tu0 + tu1 * u + tu2 * v) * mw)));
          const mv = Math.min(mh - 1, Math.max(0, Math.floor((tv0 + tv1 * u + tv2 * v) * mh)));
          const weight = ((area / n) * mean.red[mv * mw + mu]!) / 255;
          if (weight > 0) target.add(ax + bx * u + cx * v, ay + by * u + cy * v, az + bz * u + cz * v, weight);
        }
      }
    }
  }
  const twoSigma2 = 2 * roots.sigma * roots.sigma,
    rootReach = Math.hypot(Math.max(roots.above, -roots.below), 3 * roots.sigma);
  near.finish(rootReach);
  far.finish(occlusion.above);
  const ms = { sampling: lap(), skin: 0, roots: 0, occlusion: 0, underlayer: 0, dilate: 0 };

  // Skin texels: world position and normal, rasterized from UV0 (last triangle wins where UV0 overlaps).
  const texelPosition = new Float32Array(size * size * 3),
    texelNormal = new Float32Array(size * size * 3),
    covered = new Uint8Array(size * size);
  const weights = [0, 0, 0];
  for (let tri = 0; tri < skin.index.length; tri += 3) {
    const ids = [skin.index[tri]!, skin.index[tri + 1]!, skin.index[tri + 2]!] as const;
    // Skip triangles away from the hair: nothing to measure there.
    if (!ids.some(id => inside(skin.positions[id * 3]!, skin.positions[id * 3 + 1]!, skin.positions[id * 3 + 2]!)))
      continue;
    const [p0, p1, p2] = ids.map(id => [skin.uv[id * 2]! * size - 0.5, skin.uv[id * 2 + 1]! * size - 0.5]) as [
      number[],
      number[],
      number[],
    ];
    const den = (p1[1]! - p2[1]!) * (p0[0]! - p2[0]!) + (p2[0]! - p1[0]!) * (p0[1]! - p2[1]!);
    if (Math.abs(den) < 1e-12) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(p0[0]!, p1[0]!, p2[0]!))),
      x1 = Math.min(size - 1, Math.floor(Math.max(p0[0]!, p1[0]!, p2[0]!)));
    const y0 = Math.max(0, Math.ceil(Math.min(p0[1]!, p1[1]!, p2[1]!))),
      y1 = Math.min(size - 1, Math.floor(Math.max(p0[1]!, p1[1]!, p2[1]!)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        weights[0] = ((p1[1]! - p2[1]!) * (x - p2[0]!) + (p2[0]! - p1[0]!) * (y - p2[1]!)) / den;
        weights[1] = ((p2[1]! - p0[1]!) * (x - p2[0]!) + (p0[0]! - p2[0]!) * (y - p2[1]!)) / den;
        weights[2] = 1 - weights[0] - weights[1];
        if (weights[0] < -1e-6 || weights[1] < -1e-6 || weights[2] < -1e-6) continue;
        const texel = y * size + x;
        for (let axis = 0; axis < 3; axis++) {
          let value = 0,
            normal = 0;
          for (let k = 0; k < 3; k++) {
            value += skin.positions[ids[k]! * 3 + axis]! * weights[k]!;
            normal += skin.normals[ids[k]! * 3 + axis]! * weights[k]!;
          }
          texelPosition[texel * 3 + axis] = value;
          texelNormal[texel * 3 + axis] = normal;
        }
        const length =
          Math.hypot(texelNormal[texel * 3]!, texelNormal[texel * 3 + 1]!, texelNormal[texel * 3 + 2]!) || 1;
        for (let axis = 0; axis < 3; axis++) texelNormal[texel * 3 + axis]! /= length;
        covered[texel] = 1;
      }
  }
  ms.skin = lap();

  // Gathers the voxels around each texel; returns the kernel sum.
  const gather = (
    voxels: Voxels,
    texel: number,
    kernel: (dx: number, dy: number, dz: number, h: number, w: number) => number,
  ) => {
    const px = texelPosition[texel * 3]!,
      py = texelPosition[texel * 3 + 1]!,
      pz = texelPosition[texel * 3 + 2]!;
    const nx = texelNormal[texel * 3]!,
      ny = texelNormal[texel * 3 + 1]!,
      nz = texelNormal[texel * 3 + 2]!;
    const { span, start, members, x: vx, y: vy, z: vz, weight } = voxels;
    const ci = voxels.bucketOf(px, 0),
      cj = voxels.bucketOf(py, 1),
      ck = voxels.bucketOf(pz, 2);
    if ([ci, cj, ck].some(c => c < -1 || c > span)) return 0;
    let sum = 0;
    for (let k = Math.max(0, ck - 1); k <= Math.min(span - 1, ck + 1); k++)
      for (let j = Math.max(0, cj - 1); j <= Math.min(span - 1, cj + 1); j++) {
        const row = (k * span + j) * span;
        for (
          let m = start[row + Math.max(0, ci - 1)]!, end = start[row + Math.min(span - 1, ci + 1) + 1]!;
          m < end;
          m++
        ) {
          const id = members[m]!,
            dx = vx[id]! - px,
            dy = vy[id]! - py,
            dz = vz[id]! - pz;
          sum += kernel(dx, dy, dz, dx * nx + dy * ny + dz * nz, weight[id]!);
        }
      }
    return sum;
  };
  const rootReach2 = rootReach * rootReach;
  const rootKernel = (dx: number, dy: number, dz: number, h: number, w: number) => {
    const d2 = dx * dx + dy * dy + dz * dz;
    return d2 > rootReach2 || h < roots.below || h > roots.above
      ? 0
      : w * Math.exp(-Math.max(0, d2 - h * h) / twoSigma2);
  };
  for (let texel = 0; texel < size * size; texel++) {
    if (covered[texel])
      roots2D[texel] = 1 - Math.exp((-roots.gain * gather(near, texel, rootKernel)) / (Math.PI * twoSigma2));
  }
  ms.roots = lap();
  // Occlusion varies over centimetres: measured on one texel in stride², then filled from the measured neighbours.
  const nearest2 = occlusion.nearest * occlusion.nearest,
    farReach2 = occlusion.above * occlusion.above,
    stride = occlusion.stride;
  // A patch of cards lying along the skin above it: cos θ at both ends is h/r, solid angle area·cos/r².
  const farKernel = (dx: number, dy: number, dz: number, h: number, w: number) => {
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > farReach2 || h <= 0) return 0;
    const r2 = Math.max(nearest2, d2);
    return (w * ((h * h) / r2)) / (Math.PI * r2);
  };
  const measured = new Uint8Array(size * size);
  for (let y = 0; y < size; y += stride)
    for (let x = 0; x < size; x += stride) {
      const texel = y * size + x;
      if (!covered[texel]) continue;
      occlusion2D[texel] = 1 - Math.exp(-occlusion.gain * gather(far, texel, farKernel));
      measured[texel] = 1;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const texel = y * size + x;
      if (!covered[texel] || measured[texel]) continue;
      let sum = 0,
        count = 0;
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox,
            ny = y + oy,
            other = ny * size + nx;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size || !measured[other]) continue;
          sum += occlusion2D[other]!;
          count++;
        }
      occlusion2D[texel] = count ? sum / count : 1 - Math.exp(-occlusion.gain * gather(far, texel, farKernel));
    }
  ms.occlusion = lap();
  scalpUnderlayer(size, covered, texelPosition, roots2D, occlusion2D, underlayer2D);
  ms.underlayer = lap();

  // Bilinear filtering across UV0 seams must not read the empty texels around the islands.
  for (let pass = 0; pass < dilate; pass++) {
    const grown: number[] = [];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const texel = y * size + x;
        if (covered[texel]) continue;
        let count = 0,
          r = 0,
          occluded = 0,
          under = 0;
        for (const [ox, oy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + ox,
            ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size || !covered[ny * size + nx]) continue;
          count++;
          r += roots2D[ny * size + nx]!;
          occluded += occlusion2D[ny * size + nx]!;
          under += underlayer2D[ny * size + nx]!;
        }
        if (count) {
          roots2D[texel] = r / count;
          occlusion2D[texel] = occluded / count;
          underlayer2D[texel] = under / count;
          grown.push(texel);
        }
      }
    for (const texel of grown) covered[texel] = 1;
  }
  ms.dilate = lap();
  return { size, roots: roots2D, occlusion: occlusion2D, underlayer: underlayer2D, ms };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** hair-scalp-v2 : peau au-dessus de la ligne d'implantation, pondérée par le volume au-dessus (voir HAIR_SCALP_V2). */
function scalpUnderlayer(
  size: number,
  covered: Uint8Array,
  position: Float32Array,
  roots: Float32Array,
  occlusion: Float32Array,
  out: Float32Array,
) {
  const { rootThreshold, bins, quantile, fade, volume } = HAIR_SCALP_V2.underlayer;
  const rooted: number[] = [];
  let cx = 0,
    cy = 0,
    cz = 0;
  for (let texel = 0; texel < size * size; texel++)
    if (covered[texel] && roots[texel]! >= rootThreshold) {
      rooted.push(texel);
      cx += position[texel * 3]!;
      cy += position[texel * 3 + 1]!;
      cz += position[texel * 3 + 2]!;
    }
  if (!rooted.length) return;
  cx /= rooted.length;
  cy /= rooted.length;
  cz /= rooted.length;
  const angles = (texel: number) => {
    const dx = position[texel * 3]! - cx,
      dy = position[texel * 3 + 1]! - cy,
      dz = position[texel * 3 + 2]! - cz;
    const r = Math.hypot(dx, dy, dz) || 1;
    const bin = Math.min(bins - 1, Math.floor(((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) * bins));
    return { bin, polar: Math.acos(Math.min(1, Math.max(-1, dy / r))) };
  };
  const perBin: number[][] = Array.from({ length: bins }, () => []);
  for (const texel of rooted) {
    const { bin, polar } = angles(texel);
    perBin[bin]!.push(polar);
  }
  // Polar angle of the lowest roots per azimuth (robust quantile; no roots = nothing to fill).
  const low = perBin.map(list => {
    if (!list.length) return 0;
    list.sort((a, b) => a - b);
    return list[Math.floor(quantile * (list.length - 1))]!;
  });
  const hairline = low.map((value, bin) => Math.min(value, low[(bin + 1) % bins]!, low[(bin + bins - 1) % bins]!));
  for (let texel = 0; texel < size * size; texel++) {
    if (!covered[texel]) continue;
    const { bin, polar } = angles(texel),
      line = hairline[bin]!;
    if (line <= 0) continue;
    const scalp = 1 - smoothstep(line - fade, line, polar);
    if (scalp > 0) out[texel] = scalp * smoothstep(volume[0], volume[1], occlusion[texel]!);
  }
}
