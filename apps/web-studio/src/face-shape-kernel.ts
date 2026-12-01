/** Même arithmétique que FaceShape : accumulation ordonnée, Jacobienne inverse
 * transposée, puis orthogonalisation des tangentes. Buffers Float32 non entrelacés. */
export function deformFaceBuffers(
  position: Float32Array,
  normal: Float32Array,
  tangent: Float32Array | null,
  base: { position: Float32Array; normal: Float32Array; tangent?: Float32Array; fields: Float32Array[] },
  active: readonly { index: number; weight: number }[],
  m: readonly number[],
  nm: readonly number[],
) {
  const fields = active.map(a => base.fields[a.index]!),
    weights = active.map(a => a.weight);
  for (let i = 0; i < position.length / 3; i++) {
    const p = i * 3,
      f = i * 12;
    let x = base.position[p]!,
      y = base.position[p + 1]!,
      z = base.position[p + 2]!;
    let a = 1,
      b = 0,
      c = 0,
      d = 0,
      e = 1,
      g = 0,
      h = 0,
      j = 0,
      k = 1;
    for (let n = 0; n < fields.length; n++) {
      const field = fields[n]!,
        w = weights[n]!;
      x += field[f]! * w;
      y += field[f + 1]! * w;
      z += field[f + 2]! * w;
      a += field[f + 3]! * w;
      b += field[f + 4]! * w;
      c += field[f + 5]! * w;
      d += field[f + 6]! * w;
      e += field[f + 7]! * w;
      g += field[f + 8]! * w;
      h += field[f + 9]! * w;
      j += field[f + 10]! * w;
      k += field[f + 11]! * w;
    }
    const w = 1 / (m[3]! * x + m[7]! * y + m[11]! * z + m[15]!);
    position[p] = (m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) * w;
    position[p + 1] = (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) * w;
    position[p + 2] = (m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) * w;
    const t11 = k * e - g * j,
      t12 = g * h - k * d,
      t13 = j * d - e * h,
      det = a * t11 + b * t12 + c * t13,
      inv = det === 0 ? 0 : 1 / det;
    x = base.normal[p]!;
    y = base.normal[p + 1]!;
    z = base.normal[p + 2]!;
    const nx = t11 * inv * x + (c * j - k * b) * inv * y + (g * b - c * e) * inv * z;
    const ny = t12 * inv * x + (k * a - c * h) * inv * y + (c * d - g * a) * inv * z;
    const nz = t13 * inv * x + (b * h - j * a) * inv * y + (e * a - b * d) * inv * z;
    x = nm[0]! * nx + nm[3]! * ny + nm[6]! * nz;
    y = nm[1]! * nx + nm[4]! * ny + nm[7]! * nz;
    z = nm[2]! * nx + nm[5]! * ny + nm[8]! * nz;
    const length = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    x *= length;
    y *= length;
    z *= length;
    normal[p] = x;
    normal[p + 1] = y;
    normal[p + 2] = z;
    if (tangent && base.tangent) {
      const q = i * 4,
        tx = base.tangent[q]!,
        ty = base.tangent[q + 1]!,
        tz = base.tangent[q + 2]!;
      const fx = a * tx + d * ty + h * tz,
        fy = b * tx + e * ty + j * tz,
        fz = c * tx + g * ty + k * tz;
      let u = m[0]! * fx + m[4]! * fy + m[8]! * fz,
        v = m[1]! * fx + m[5]! * fy + m[9]! * fz,
        r = m[2]! * fx + m[6]! * fy + m[10]! * fz;
      let scale = 1 / (Math.sqrt(u * u + v * v + r * r) || 1);
      u *= scale;
      v *= scale;
      r *= scale;
      const dot = -(u * x + v * y + r * z);
      u += x * dot;
      v += y * dot;
      r += z * dot;
      scale = 1 / (Math.sqrt(u * u + v * v + r * r) || 1);
      tangent[q] = u * scale;
      tangent[q + 1] = v * scale;
      tangent[q + 2] = r * scale;
      tangent[q + 3] = base.tangent[q + 3]!;
    }
  }
}
