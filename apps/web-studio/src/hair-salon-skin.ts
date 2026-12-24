/**
 * Distance signée à la peau pour le salon de coiffure : une grille lue par les mèches qu'on déplace, pour qu'elles
 * glissent sur la tête, le cou et les épaules au lieu d'y entrer. Mètres, repère des mèches.
 */
export class SkinField {
  static readonly cell = 0.007;
  /** Au-delà de la grille, tout est libre. */
  static readonly far = 0.06;
  readonly size: [number, number, number];
  readonly min: [number, number, number];
  private readonly distances: Float32Array;

  /** `cloth` : épaisseur du vêtement à une hauteur donnée. */
  constructor(positions: ArrayLike<number>, index: ArrayLike<number>, cloth: (y: number) => number = () => 0) {
    const { cell } = SkinField,
      low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i++) {
      low[i % 3] = Math.min(low[i % 3]!, positions[i]!);
      high[i % 3] = Math.max(high[i % 3]!, positions[i]!);
    }
    this.min = [low[0]! - cell * 4, low[1]! - cell * 4, low[2]! - cell * 4];
    this.size = [0, 1, 2].map(k => Math.ceil((high[k]! - this.min[k]!) / cell) + 5) as [number, number, number];
    const [nx, ny, nz] = this.size,
      total = nx * ny * nz,
      // Point de peau le plus proche de chaque nœud, et sa normale.
      nearest = new Float32Array(total * 3),
      normals = new Float32Array(total * 3),
      squares = new Float32Array(total).fill(Infinity);
    const offer = (
      x: number,
      y: number,
      z: number,
      at: number,
      p: ArrayLike<number>,
      n: ArrayLike<number>,
      o: number,
    ) => {
      const dx = this.min[0] + x * cell - p[o]!,
        dy = this.min[1] + y * cell - p[o + 1]!,
        dz = this.min[2] + z * cell - p[o + 2]!,
        square = dx * dx + dy * dy + dz * dz;
      if (square >= squares[at]!) return;
      squares[at] = square;
      for (let k = 0; k < 3; k++) {
        nearest[at * 3 + k] = p[o + k]!;
        normals[at * 3 + k] = n[o + k]!;
      }
    };
    // Normales de sommet, soudées sur les coutures : au bord d'une oreille, celle d'une seule face mettrait le vide
    // d'à côté « dans » la tête.
    const p = [0, 0, 0],
      n = [0, 0, 0],
      weld = new Map<string, number>(),
      same = Int32Array.from({ length: positions.length / 3 }, (_, i) => {
        const key = [0, 1, 2].map(k => Math.round(positions[i * 3 + k]! * 2e4)).join();
        return weld.get(key) ?? (weld.set(key, i), i);
      }),
      soft = new Float64Array(positions.length);
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t]! * 3,
        b = index[t + 1]! * 3,
        c = index[t + 2]! * 3,
        [ux, uy, uz] = [0, 1, 2].map(k => positions[b + k]! - positions[a + k]!) as [number, number, number],
        [vx, vy, vz] = [0, 1, 2].map(k => positions[c + k]! - positions[a + k]!) as [number, number, number],
        face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx],
        area = Math.hypot(...face);
      if (!(area > 0)) continue;
      for (let q = 0; q < 3; q++) {
        // Pondérée par l'angle au sommet : le signe reste juste sur une arête vive.
        const o = index[t + q]! * 3,
          e = index[t + ((q + 1) % 3)]! * 3,
          f = index[t + ((q + 2) % 3)]! * 3,
          s = [0, 1, 2].map(k => positions[e + k]! - positions[o + k]!),
          r = [0, 1, 2].map(k => positions[f + k]! - positions[o + k]!),
          cosine = (s[0]! * r[0]! + s[1]! * r[1]! + s[2]! * r[2]!) / (Math.hypot(...s) * Math.hypot(...r) || 1),
          angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
        for (let k = 0; k < 3; k++) soft[same[o / 3]! * 3 + k]! += (face[k]! / area) * angle;
      }
    }
    for (let i = 0; i < soft.length; i += 3) {
      const l = Math.hypot(soft[i]!, soft[i + 1]!, soft[i + 2]!) || 1;
      for (let k = 0; k < 3; k++) soft[i + k]! /= l;
    }
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t]! * 3,
        b = index[t + 1]! * 3,
        c = index[t + 2]! * 3,
        na = same[a / 3]! * 3,
        nb = same[b / 3]! * 3,
        nc = same[c / 3]! * 3,
        u = [0, 1, 2].map(k => positions[b + k]! - positions[a + k]!),
        v = [0, 1, 2].map(k => positions[c + k]! - positions[a + k]!);
      const steps = Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v)) / (cell * 0.5)) || 1;
      for (let i = 0; i <= steps; i++)
        for (let j = 0; j <= steps - i; j++) {
          for (let k = 0; k < 3; k++) {
            p[k] = positions[a + k]! + (u[k]! * i + v[k]! * j) / steps;
            n[k] = (soft[na + k]! * (steps - i - j) + soft[nb + k]! * i + soft[nc + k]! * j) / steps;
          }
          const x = Math.round((p[0]! - this.min[0]) / cell),
            y = Math.round((p[1]! - this.min[1]) / cell),
            z = Math.round((p[2]! - this.min[2]) / cell);
          offer(x, y, z, x + nx * (y + ny * z), p, n, 0);
        }
    }
    // Deux allers-retours dans les huit sens : chaque nœud hérite du point de peau le plus proche de ses voisins.
    for (let pass = 0; pass < 2; pass++)
      for (let way = 0; way < 8; way++) {
        const sx = way & 1 ? -1 : 1,
          sy = way & 2 ? -1 : 1,
          sz = way & 4 ? -1 : 1;
        for (let k = 1; k < nz; k++) {
          const z = sz > 0 ? k : nz - 1 - k;
          for (let j = 1; j < ny; j++) {
            const y = sy > 0 ? j : ny - 1 - j;
            for (let i = 1; i < nx; i++) {
              const x = sx > 0 ? i : nx - 1 - i,
                at = x + nx * (y + ny * z);
              for (const from of [at - sx, at - sy * nx, at - sz * nx * ny])
                if (squares[from]! < Infinity) offer(x, y, z, at, nearest, normals, from * 3);
            }
          }
        }
      }
    this.distances = new Float32Array(total);
    for (let at = 0; at < total; at++) {
      const x = at % nx,
        y = Math.floor(at / nx) % ny,
        z = Math.floor(at / (nx * ny)),
        side =
          (this.min[0] + x * cell - nearest[at * 3]!) * normals[at * 3]! +
          (this.min[1] + y * cell - nearest[at * 3 + 1]!) * normals[at * 3 + 1]! +
          (this.min[2] + z * cell - nearest[at * 3 + 2]!) * normals[at * 3 + 2]!;
      this.distances[at] =
        Math.min(SkinField.far, Math.sqrt(squares[at]!)) * (side < 0 ? -1 : 1) - cloth(this.min[1] + y * cell);
    }
  }

  /** Mètres au-dessus de la peau ; négatif à l'intérieur. */
  distance(x: number, y: number, z: number) {
    const { cell } = SkinField,
      [nx, ny, nz] = this.size,
      u = (x - this.min[0]) / cell,
      v = (y - this.min[1]) / cell,
      w = (z - this.min[2]) / cell;
    if (!(u >= 0 && v >= 0 && w >= 0 && u < nx - 1 && v < ny - 1 && w < nz - 1)) return SkinField.far;
    const i = Math.floor(u),
      j = Math.floor(v),
      k = Math.floor(w),
      fx = u - i,
      fy = v - j,
      fz = w - k,
      at = i + nx * (j + ny * k),
      up = nx * ny,
      d = this.distances;
    const low = (d[at]! * (1 - fx) + d[at + 1]! * fx) * (1 - fy) + (d[at + nx]! * (1 - fx) + d[at + nx + 1]! * fx) * fy,
      top =
        (d[at + up]! * (1 - fx) + d[at + up + 1]! * fx) * (1 - fy) +
        (d[at + up + nx]! * (1 - fx) + d[at + up + nx + 1]! * fx) * fy;
    return low * (1 - fz) + top * fz;
  }

  /** Direction qui s'éloigne de la peau, unitaire. */
  outward(x: number, y: number, z: number, out: number[]) {
    const h = SkinField.cell / 2,
      dx = this.distance(x + h, y, z) - this.distance(x - h, y, z),
      dy = this.distance(x, y + h, z) - this.distance(x, y - h, z),
      dz = this.distance(x, y, z + h) - this.distance(x, y, z - h),
      length = Math.hypot(dx, dy, dz) || 1;
    out[0] = dx / length;
    out[1] = dy / length;
    out[2] = dz / length;
    return out;
  }

  /** Distance le long d'un rayon jusqu'à la peau, ou l'infini. */
  hit(origin: ArrayLike<number>, direction: ArrayLike<number>) {
    // Entrée dans la grille, puis pas égaux à la distance restante.
    let near = 0,
      far = Infinity;
    for (let k = 0; k < 3; k++) {
      const low = this.min[k]!,
        high = low + (this.size[k]! - 1) * SkinField.cell;
      if (Math.abs(direction[k]!) < 1e-9) {
        if (origin[k]! < low || origin[k]! > high) return Infinity;
        continue;
      }
      const a = (low - origin[k]!) / direction[k]!,
        b = (high - origin[k]!) / direction[k]!;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    for (let t = near + 1e-5, i = 0; t < far && i < 400; i++) {
      const d = this.distance(
        origin[0]! + direction[0]! * t,
        origin[1]! + direction[1]! * t,
        origin[2]! + direction[2]! * t,
      );
      if (d < 5e-4) return t;
      t += Math.max(1e-3, d * 0.8);
    }
    return Infinity;
  }
}
