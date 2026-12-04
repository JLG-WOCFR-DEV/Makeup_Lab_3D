import type { HairCardBinding } from './hair-fibres';

export interface FibreSkullGuard {
  centre: readonly [number, number, number];
  columns: number;
  rows: number;
  maxPolar: number;
  envelope: Float64Array;
  offsets: Float64Array;
  exclusions: Float64Array;
  exclusionCount: number;
  toRoot: readonly number[];
  fromRootLinear: readonly number[];
  clearance: number;
  maximumPush: number;
}

const smoothstep = (x: number, e0: number, e1: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Pousse un point en espace racine hors du crâne vivant et des enveloppes oreilles/pommettes. */
export function resolveSkullExclusion(
  rx: number,
  ry: number,
  rz: number,
  guard: FibreSkullGuard,
  out: [number, number, number],
) {
  let px = 0,
    py = 0,
    pz = 0;
  const dx = rx - guard.centre[0],
    dy = ry - guard.centre[1],
    dz = rz - guard.centre[2];
  const radius = Math.hypot(dx, dy, dz);
  if (radius > 1e-6) {
    const polar = Math.acos(Math.max(-1, Math.min(1, dy / radius)));
    if (polar < 2.05) {
      const fade = 1 - smoothstep(polar, 1.72, 2.05);
      if (fade > 1e-4) {
        const nx = dx / radius,
          ny = dy / radius,
          nz = dz / radius;
        const { columns, rows, maxPolar, envelope, offsets } = guard;
        const u = (((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) % 1) * columns;
        const v = Math.min(rows - 1e-8, (Math.min(polar, maxPolar) / maxPolar) * rows);
        const x0 = Math.floor(u),
          y0 = Math.floor(v),
          fx = u - x0,
          fy = v - y0;
        const x1 = (x0 + 1) % columns;
        const i0 = y0 * columns + x0,
          i1 = y0 * columns + x1,
          i2 = (y0 + 1) * columns + x0,
          i3 = (y0 + 1) * columns + x1;
        const w0 = (1 - fx) * (1 - fy),
          w1 = fx * (1 - fy),
          w2 = (1 - fx) * fy,
          w3 = fx * fy;
        const ox = offsets[i0 * 3]! * w0 + offsets[i1 * 3]! * w1 + offsets[i2 * 3]! * w2 + offsets[i3 * 3]! * w3;
        const oy =
          offsets[i0 * 3 + 1]! * w0 + offsets[i1 * 3 + 1]! * w1 + offsets[i2 * 3 + 1]! * w2 + offsets[i3 * 3 + 1]! * w3;
        const oz =
          offsets[i0 * 3 + 2]! * w0 + offsets[i1 * 3 + 2]! * w1 + offsets[i2 * 3 + 2]! * w2 + offsets[i3 * 3 + 2]! * w3;
        const scalp =
          envelope[i0]! * w0 +
          envelope[i1]! * w1 +
          envelope[i2]! * w2 +
          envelope[i3]! * w3 +
          ox * nx +
          oy * ny +
          oz * nz;
        const gap = radius - scalp;
        if (gap < guard.clearance) {
          const push = Math.min(guard.maximumPush, guard.clearance - gap) * fade;
          px += nx * push;
          py += ny * push;
          pz += nz * push;
        }
      }
    }
  }
  const ex = guard.exclusions;
  for (let k = 0; k < guard.exclusionCount; k++) {
    const o = k * 7;
    const cx = ex[o]!,
      cy = ex[o + 1]!,
      cz = ex[o + 2]!,
      erx = ex[o + 3]!,
      ery = ex[o + 4]!,
      erz = ex[o + 5]!,
      side = ex[o + 6]!;
    const lx = rx + px - cx,
      ly = ry + py - cy,
      lz = rz + pz - cz;
    const ux = lx / erx,
      uy = ly / ery,
      uz = lz / erz;
    const d2 = ux * ux + uy * uy + uz * uz;
    if (d2 >= 1) continue;
    // Direction vers l'extérieur de l'ellipsoïde, orientée hors de la tête (jamais vers l'intérieur du crâne).
    let gx: number, gy: number, gz: number;
    if (d2 < 1e-12) {
      gx = side || 1;
      gy = 0;
      gz = 0;
    } else {
      gx = ux / erx;
      gy = uy / ery;
      gz = uz / erz;
      if (side !== 0 && gx * side < 0.35 * Math.hypot(gx, gy, gz))
        gx = side * Math.max(Math.abs(gx), 0.5 * Math.hypot(gy, gz, 1e-4));
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
    }
    // Intersection exacte du rayon l + t·g avec l'ellipsoïde (a·t² + 2b·t + d² − 1 = 0).
    const vx = gx / erx,
      vy = gy / ery,
      vz = gz / erz;
    const a = vx * vx + vy * vy + vz * vz;
    if (a <= 1e-12) continue;
    const b = ux * vx + uy * vy + uz * vz;
    const t = (-b + Math.sqrt(Math.max(0, b * b - a * (d2 - 1)))) / a;
    const push = Math.min(guard.maximumPush, t);
    px += gx * push;
    py += gy * push;
    pz += gz * push;
  }
  const totalPush = Math.hypot(px, py, pz);
  if (totalPush > guard.maximumPush) {
    const cap = guard.maximumPush / totalPush;
    px *= cap;
    py *= cap;
    pz *= cap;
  }
  out[0] = px;
  out[1] = py;
  out[2] = pz;
  return px !== 0 || py !== 0 || pz !== 0;
}

/** Boucle des sections triangulaires, mêmes opérations et ordre que les vecteurs Three. */
export function fitFibreBuffers(
  binding: HairCardBinding,
  source: Float32Array,
  sourceRest: Float32Array,
  rotations: Float32Array,
  rest: Float32Array,
  normals: Float32Array,
  tangents: Float32Array | null,
  output: Float32Array,
  outNormals: Float32Array,
  outTangents: Float32Array | Int16Array | null,
  guard?: FibreSkullGuard,
) {
  const packed = outTangents instanceof Int16Array;
  const push: [number, number, number] = [0, 0, 0];
  let pushedSections = 0;
  const m = guard?.toRoot,
    inv = guard?.fromRootLinear;
  for (let section = 0; section < binding.indices.length / 3; section++) {
    let dx = 0,
      dy = 0,
      dz = 0,
      qx = 0,
      qy = 0,
      qz = 0,
      qw = 0;
    for (let k = 0; k < 3; k++) {
      const id = binding.indices[section * 3 + k]!,
        w = binding.weights[section * 3 + k]!,
        p = id * 3,
        q = id * 4;
      dx += (source[p]! - sourceRest[p]!) * w;
      dy += (source[p + 1]! - sourceRest[p + 1]!) * w;
      dz += (source[p + 2]! - sourceRest[p + 2]!) * w;
      qx += rotations[q]! * w;
      qy += rotations[q + 1]! * w;
      qz += rotations[q + 2]! * w;
      qw += rotations[q + 3]! * w;
    }
    const length = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
    if (length === 0) {
      qx = 0;
      qy = 0;
      qz = 0;
      qw = 1;
    } else {
      const inverse = 1 / length;
      qx *= inverse;
      qy *= inverse;
      qz *= inverse;
      qw *= inverse;
    }
    if (guard && m && inv) {
      const p0 = section * 9;
      const mx = (rest[p0]! + rest[p0 + 3]! + rest[p0 + 6]!) / 3 + dx;
      const my = (rest[p0 + 1]! + rest[p0 + 4]! + rest[p0 + 7]!) / 3 + dy;
      const mz = (rest[p0 + 2]! + rest[p0 + 5]! + rest[p0 + 8]!) / 3 + dz;
      const rx = m[0]! * mx + m[4]! * my + m[8]! * mz + m[12]!;
      const ry = m[1]! * mx + m[5]! * my + m[9]! * mz + m[13]!;
      const rz = m[2]! * mx + m[6]! * my + m[10]! * mz + m[14]!;
      if (resolveSkullExclusion(rx, ry, rz, guard, push)) {
        dx += inv[0]! * push[0] + inv[3]! * push[1] + inv[6]! * push[2];
        dy += inv[1]! * push[0] + inv[4]! * push[1] + inv[7]! * push[2];
        dz += inv[2]! * push[0] + inv[5]! * push[1] + inv[8]! * push[2];
        pushedSections++;
      }
    }
    for (let side = 0; side < 3; side++) {
      const i = section * 3 + side,
        p = i * 3,
        q = i * 4;
      output[p] = rest[p]! + dx;
      output[p + 1] = rest[p + 1]! + dy;
      output[p + 2] = rest[p + 2]! + dz;
      let x = normals[p]!,
        y = normals[p + 1]!,
        z = normals[p + 2]!;
      let tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      outNormals[p] = x + qw * tx + qy * tz - qz * ty;
      outNormals[p + 1] = y + qw * ty + qz * tx - qx * tz;
      outNormals[p + 2] = z + qw * tz + qx * ty - qy * tx;
      if (tangents && outTangents) {
        x = tangents[q]!;
        y = tangents[q + 1]!;
        z = tangents[q + 2]!;
        tx = 2 * (qy * z - qz * y);
        ty = 2 * (qz * x - qx * z);
        tz = 2 * (qx * y - qy * x);
        const u = x + qw * tx + qy * tz - qz * ty,
          v = y + qw * ty + qz * tx - qx * tz,
          r = z + qw * tz + qx * ty - qy * tx;
        outTangents[q] = packed ? Math.round(u * 32767) : u;
        outTangents[q + 1] = packed ? Math.round(v * 32767) : v;
        outTangents[q + 2] = packed ? Math.round(r * 32767) : r;
      }
    }
  }
  return pushedSections;
}
