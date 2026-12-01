import type { HairCardBinding } from './hair-fibres';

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
) {
  const packed = outTangents instanceof Int16Array;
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
}
