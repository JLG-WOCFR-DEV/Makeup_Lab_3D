import { blockCoverage, type ScalpCoverage } from './hair-scalp-map';

/**
 * hair-flow-v1 (lu par hair-shading-v13) : direction de pousse lissée d'une coupe, mesurée une fois dans le worker de
 * hair-volume-v1 et sur sa grille. Chaque carte connaît seulement sa propre direction (atlas Tangent) : d'une carte à
 * l'autre, le reflet se coupait en stries. Les directions des cartes, lues comme le shader (T·x + B·y), sont accumulées
 * par voxel en tenseur de structure (sans signe), floutées, puis réduites à leur axe principal et à leur cohérence.
 * Les boucles serrées donnent un tenseur isotrope, donc une cohérence faible : la carte y garde sa direction.
 * Module pur (sans three.js), pour le worker et les tests. Choix visuels versionnés, non mesurés.
 */
export const HAIR_FLOW = {
  model: 'hair-flow-v1',
  /** Passes du filtre en tente sur le tenseur (rayon ≈ 1,4 voxel, 8 à 11 mm sur les coupes longues). */
  passes: 2,
  /** Aire couverte de cartes par voxel, en faces de voxel, à partir de laquelle le champ est pleinement fiable. */
  fullWeight: 0.35,
  /** Part du champ dans la direction de fibre de hair-shading-v13, multipliée par la cohérence locale. */
  strength: 0.7,
  /** Part de l'inclinaison des mèches de hair-locks-v1 conservée par v13 (v11 = 1). */
  tilt: 0.5,
  /** Directions de l'atlas plus courtes que ce seuil (texels vides, filtrés) : ignorées. */
  minAtlasLength: 0.25,
} as const;

/** Une partie de coupe en unités du monde, avec normales, tangentes (xyz + signe w) et UV dans l'atlas. */
export interface HairFlowCards {
  positions: Float32Array;
  normals: Float32Array;
  tangents: Float32Array;
  uv: ArrayLike<number>;
  index: ArrayLike<number> | null;
}
/** Canaux R et G de l'atlas Tangent (512² chez Epic), entrelacés. */
export interface HairTangentAtlas {
  width: number;
  height: number;
  rg: Uint8Array;
}
export interface HairFlowGrid {
  size: [number, number, number];
  origin: [number, number, number];
  cell: number;
}

/** Direction de fibre en UV : même lecture que `createHairMaterial` (G inversé une fois pour le V de glTF). */
export function atlasDirection(atlas: HairTangentAtlas, u: number, v: number): [number, number] | null {
  const column = Math.min(atlas.width - 1, Math.max(0, Math.floor(u * atlas.width))),
    row = Math.min(atlas.height - 1, Math.max(0, Math.floor(v * atlas.height)));
  const at = (row * atlas.width + column) * 2,
    x = atlas.rg[at]! / 127.5 - 1,
    y = -(atlas.rg[at + 1]! / 127.5 - 1),
    length = Math.hypot(x, y);
  return length < HAIR_FLOW.minAtlasLength ? null : [x / length, y / length];
}

function blur(field: Float32Array, [nx, ny, nz]: readonly [number, number, number]) {
  const strides = [1, nx, nx * ny],
    lengths = [nx, ny, nz],
    copy = new Float32Array(field.length);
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

/** Axe principal d'un tenseur symétrique 3×3 de trace 1 (itération de la puissance) et sa valeur propre. */
export function principalAxis(m: readonly number[]): { axis: [number, number, number]; value: number } {
  const [xx, xy, xz, yy, yz, zz] = m as [number, number, number, number, number, number];
  let v: [number, number, number] = xx >= yy && xx >= zz ? [xx, xy, xz] : yy >= zz ? [xy, yy, yz] : [xz, yz, zz];
  for (let i = 0; i < 16; i++) {
    const next: [number, number, number] = [
      xx * v[0] + xy * v[1] + xz * v[2],
      xy * v[0] + yy * v[1] + yz * v[2],
      xz * v[0] + yz * v[1] + zz * v[2],
    ];
    const length = Math.hypot(...next);
    if (length < 1e-12) break;
    v = next.map(c => c / length) as [number, number, number];
  }
  const mv = [xx * v[0] + xy * v[1] + xz * v[2], xy * v[0] + yy * v[1] + yz * v[2], xz * v[0] + yz * v[1] + zz * v[2]];
  return { axis: v, value: v[0] * mv[0]! + v[1] * mv[1]! + v[2] * mv[2]! };
}

/** Cohérence (λ₁ − λ₂)/(λ₁ + λ₂) : 1 pour une direction unique, 0 si deux directions se partagent le voxel (boucles). */
export function flowCoherence(m: readonly number[], principal: { axis: readonly number[]; value: number }) {
  const [x, y, z] = principal.axis as [number, number, number],
    l1 = principal.value;
  const rest = [
    m[0]! - l1 * x * x,
    m[1]! - l1 * x * y,
    m[2]! - l1 * x * z,
    m[3]! - l1 * y * y,
    m[4]! - l1 * y * z,
    m[5]! - l1 * z * z,
  ];
  const l2 = Math.max(0, principalAxis(rest).value);
  return l1 + l2 > 1e-9 ? Math.min(1, Math.max(0, (l1 - l2) / (l1 + l2))) : 0;
}

/**
 * RGBA8 sur la grille de hair-volume-v1 : RGB = axe · 0,5 + 0,5, signe propagé de voisin en voisin pour que
 * l'interpolation trilinéaire ne s'annule pas ; A = cohérence × fiabilité de la couverture.
 */
export function computeHairFlow(
  cards: readonly HairFlowCards[],
  atlas: HairTangentAtlas,
  coverage: ScalpCoverage,
  grid: HairFlowGrid,
): Uint8Array {
  const [nx, ny, nz] = grid.size,
    voxels = nx * ny * nz,
    { origin, cell } = grid;
  const out = new Uint8Array(voxels * 4).fill(128);
  for (let i = 3; i < out.length; i += 4) out[i] = 0;
  if (voxels <= 1 || !atlas.width) return out;
  // xx xy xz yy yz zz et poids.
  const fields = Array.from({ length: 7 }, () => new Float32Array(voxels));
  const blocked = blockCoverage(coverage, 8),
    area = cell * cell;
  const voxel = (x: number, y: number, z: number) => {
    const i = Math.floor((x - origin[0]) / cell),
      j = Math.floor((y - origin[1]) / cell),
      k = Math.floor((z - origin[2]) / cell);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
  };
  const n = [0, 0, 0],
    t = [0, 0, 0],
    b = [0, 0, 0],
    f = [0, 0, 0];
  for (const part of cards) {
    const { positions: p, normals: nn, tangents: tt, uv } = part,
      count = part.index ? part.index.length : p.length / 3;
    for (let tri = 0; tri + 2 < count; tri += 3) {
      const a = part.index ? part.index[tri]! : tri,
        c1 = part.index ? part.index[tri + 1]! : tri + 1,
        c2 = part.index ? part.index[tri + 2]! : tri + 2;
      const ux = p[c1 * 3]! - p[a * 3]!,
        uy = p[c1 * 3 + 1]! - p[a * 3 + 1]!,
        uz = p[c1 * 3 + 2]! - p[a * 3 + 2]!;
      const vx = p[c2 * 3]! - p[a * 3]!,
        vy = p[c2 * 3 + 1]! - p[a * 3 + 1]!,
        vz = p[c2 * 3 + 2]! - p[a * 3 + 2]!;
      const triangleArea = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      if (!(triangleArea > 0)) continue;
      const edges = Math.min(
        4,
        Math.max(
          1,
          Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)) / (cell * 0.5)),
        ),
      );
      const weight = 2 / (edges * (edges + 1));
      for (let i = 0; i < edges; i++)
        for (let j = 0; j < edges - i; j++) {
          const s = (i + 1 / 3) / edges,
            r = (j + 1 / 3) / edges,
            w = 1 - s - r;
          const at = voxel(
            p[a * 3]! + s * ux + r * vx,
            p[a * 3 + 1]! + s * uy + r * vy,
            p[a * 3 + 2]! + s * uz + r * vz,
          );
          if (at < 0) continue;
          const cu = w * uv[a * 2]! + s * uv[c1 * 2]! + r * uv[c2 * 2]!,
            cv = w * uv[a * 2 + 1]! + s * uv[c1 * 2 + 1]! + r * uv[c2 * 2 + 1]!;
          const column = Math.min(blocked.width - 1, Math.max(0, Math.floor(cu * blocked.width))),
            row = Math.min(blocked.height - 1, Math.max(0, Math.floor(cv * blocked.height)));
          const covered = blocked.red[row * blocked.width + column]! / 255;
          if (covered <= 0) continue;
          const direction = atlasDirection(atlas, cu, cv);
          if (!direction) continue;
          for (let k = 0; k < 3; k++) {
            n[k] = w * nn[a * 3 + k]! + s * nn[c1 * 3 + k]! + r * nn[c2 * 3 + k]!;
            t[k] = w * tt[a * 4 + k]! + s * tt[c1 * 4 + k]! + r * tt[c2 * 4 + k]!;
          }
          const sign = tt[a * 4 + 3]! < 0 ? -1 : 1;
          b[0] = (n[1]! * t[2]! - n[2]! * t[1]!) * sign;
          b[1] = (n[2]! * t[0]! - n[0]! * t[2]!) * sign;
          b[2] = (n[0]! * t[1]! - n[1]! * t[0]!) * sign;
          const tl = Math.hypot(t[0]!, t[1]!, t[2]!) || 1,
            bl = Math.hypot(b[0]!, b[1]!, b[2]!) || 1;
          for (let k = 0; k < 3; k++) f[k] = (t[k]! / tl) * direction[0] + (b[k]! / bl) * direction[1];
          const fl = Math.hypot(f[0]!, f[1]!, f[2]!);
          if (fl < 1e-6) continue;
          const x = f[0]! / fl,
            y = f[1]! / fl,
            z = f[2]! / fl,
            mass = (covered * weight * triangleArea) / area;
          fields[0]![at]! += mass * x * x;
          fields[1]![at]! += mass * x * y;
          fields[2]![at]! += mass * x * z;
          fields[3]![at]! += mass * y * y;
          fields[4]![at]! += mass * y * z;
          fields[5]![at]! += mass * z * z;
          fields[6]![at]! += mass;
        }
    }
  }
  for (let pass = 0; pass < HAIR_FLOW.passes; pass++) for (const field of fields) blur(field, grid.size);

  // Axes et cohérences, puis signe propagé en largeur depuis le voxel le plus fiable de chaque région.
  const axes = new Float32Array(voxels * 3),
    confidence = new Float32Array(voxels);
  for (let at = 0; at < voxels; at++) {
    const mass = fields[6]![at]!;
    if (mass < 1e-6) continue;
    const tensor = [
      fields[0]![at]! / mass,
      fields[1]![at]! / mass,
      fields[2]![at]! / mass,
      fields[3]![at]! / mass,
      fields[4]![at]! / mass,
      fields[5]![at]! / mass,
    ];
    const principal = principalAxis(tensor);
    axes.set(principal.axis, at * 3);
    confidence[at] = flowCoherence(tensor, principal) * Math.min(1, mass / HAIR_FLOW.fullWeight);
  }
  const order = Array.from({ length: voxels }, (_, i) => i)
    .filter(i => confidence[i]! > 0)
    .sort((a, b) => confidence[b]! - confidence[a]! || a - b);
  const visited = new Uint8Array(voxels),
    queue = new Int32Array(voxels);
  const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
  for (const seed of order) {
    if (visited[seed]) continue;
    visited[seed] = 1;
    let head = 0,
      tail = 0;
    queue[tail++] = seed;
    while (head < tail) {
      const at = queue[head++]!,
        x = at % nx,
        y = Math.floor(at / nx) % ny,
        z = Math.floor(at / (nx * ny));
      for (let s = 0; s < 6; s++) {
        if (
          (s === 0 && x === nx - 1) ||
          (s === 1 && x === 0) ||
          (s === 2 && y === ny - 1) ||
          (s === 3 && y === 0) ||
          (s === 4 && z === nz - 1) ||
          (s === 5 && z === 0)
        )
          continue;
        const next = at + steps[s]!;
        if (visited[next] || confidence[next]! <= 0) continue;
        visited[next] = 1;
        if (
          axes[next * 3]! * axes[at * 3]! +
            axes[next * 3 + 1]! * axes[at * 3 + 1]! +
            axes[next * 3 + 2]! * axes[at * 3 + 2]! <
          0
        )
          for (let k = 0; k < 3; k++) axes[next * 3 + k] = -axes[next * 3 + k]!;
        queue[tail++] = next;
      }
    }
  }
  for (let at = 0; at < voxels; at++) {
    if (confidence[at]! <= 0) continue;
    for (let k = 0; k < 3; k++) out[at * 4 + k] = Math.round((axes[at * 3 + k]! * 0.5 + 0.5) * 255);
    out[at * 4 + 3] = Math.round(confidence[at]! * 255);
  }
  return out;
}
