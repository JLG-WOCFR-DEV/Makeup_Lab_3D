import { readFileSync } from 'node:fs';
export function readGLB(path) {
  const b = readFileSync(path);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const bin = b.subarray(20 + jl + 8);
  const acc = i => {
    const a = json.accessors[i],
      v = json.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const off = (v.byteOffset || 0) + (a.byteOffset || 0);
    const stride = v.byteStride || n * T.BYTES_PER_ELEMENT;
    const out = new T(a.count * n);
    const dv = new DataView(bin.buffer, bin.byteOffset);
    for (let i = 0; i < a.count; i++)
      for (let c = 0; c < n; c++) {
        const p = off + i * stride + c * T.BYTES_PER_ELEMENT;
        out[i * n + c] =
          T === Float32Array
            ? dv.getFloat32(p, true)
            : T === Uint32Array
              ? dv.getUint32(p, true)
              : T === Uint16Array
                ? dv.getUint16(p, true)
                : dv.getUint8(p);
      }
    return out;
  };
  return { json, acc };
}
