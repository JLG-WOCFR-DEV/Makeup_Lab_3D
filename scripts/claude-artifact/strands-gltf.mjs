// Mèches MTS2 (scripts/hair-strands/mts1.mjs) ⇄ glTF 2.0 binaire. L'hébergement des Claude Artifacts sert les modèles .glb, pas les
// .bin : une coupe y devient un nuage de points valide (KHR_mesh_quantization), les nombres de points et largeurs par mèche en
// accesseurs. `fromGltf` rend le fichier MTS2 d'origine à l'octet près. Sans dépendance : hosted-assets.js l'embarque tel quel.
export function toGltf(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x3253544d) throw Error('Fichier MTS2 attendu.');
  const count = view.getUint32(4, true),
    total = view.getUint32(8, true),
    list = count + (count % 2),
    at = 32 + list * 2,
    // Quatre canaux par point : la norme veut des sommets alignés sur quatre octets.
    points = new Uint16Array(total * 4),
    lo = [65535, 65535, 65535],
    hi = [0, 0, 0];
  for (let s = 0, p = 0; s < count; s++) {
    const q = [0, 0, 0];
    for (let i = 0; i < bytes[32 + s]; i++, p++)
      for (let c = 0; c < 3; c++) {
        q[c] = (q[c] + view.getUint16(at + (p * 3 + c) * 2, true)) & 65535;
        points[p * 4 + c] = q[c];
        lo[c] = Math.min(lo[c], q[c]);
        hi[c] = Math.max(hi[c], q[c]);
      }
  }
  const pad = n => (4 - (n % 4)) % 4,
    size = total * 8,
    each = count + pad(count),
    body = new Uint8Array(size + each * 2);
  body.set(new Uint8Array(points.buffer), 0);
  body.set(bytes.subarray(32, 32 + count), size);
  body.set(bytes.subarray(32 + list, 32 + list + count), size + each);
  const step = view.getFloat32(24, true),
    head = {
      asset: { version: '2.0', generator: 'Makeup Lab, scripts/claude-artifact/strands-gltf.mjs' },
      extensionsUsed: ['KHR_mesh_quantization'],
      extensionsRequired: ['KHR_mesh_quantization'],
      buffers: [{ byteLength: body.length }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: size, byteStride: 8, target: 34962 },
        { buffer: 0, byteOffset: size, byteLength: count },
        { buffer: 0, byteOffset: size + each, byteLength: count },
      ],
      accessors: [
        { bufferView: 0, componentType: 5123, count: total, type: 'VEC3', min: lo, max: hi },
        { bufferView: 1, componentType: 5121, count, type: 'SCALAR' },
        { bufferView: 2, componentType: 5121, count, type: 'SCALAR' },
      ],
      meshes: [
        {
          name,
          primitives: [{ attributes: { POSITION: 0 }, mode: 0 }],
          extras: { pointsPerStrand: 1, relativeWidths: 2, width: view.getFloat32(28, true) },
        },
      ],
      nodes: [{ mesh: 0, scale: [step, step, step], translation: [12, 16, 20].map(o => view.getFloat32(o, true)) }],
      scenes: [{ nodes: [0] }],
      scene: 0,
    };
  const text = new TextEncoder().encode(JSON.stringify(head)),
    room = text.length + pad(text.length),
    out = new Uint8Array(28 + room + body.length),
    put = new DataView(out.buffer);
  [0x46546c67, 2, out.length, room, 0x4e4f534a].forEach((v, i) => put.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + room);
  out.set(text, 20);
  put.setUint32(20 + room, body.length, true);
  put.setUint32(24 + room, 0x004e4942, true);
  out.set(body, 28 + room);
  return out;
}
/** En-tête et bloc de données d'un glTF binaire. */
export function openGltf(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 28 || view.getUint32(0, true) !== 0x46546c67) throw Error('Modèle glTF illisible.');
  const room = view.getUint32(12, true);
  if (view.getUint32(24 + room, true) !== 0x004e4942) throw Error('Modèle glTF sans données.');
  return {
    head: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, room))),
    body: buffer.slice(28 + room, 28 + room + view.getUint32(20 + room, true)),
  };
}
export function fromGltf(buffer) {
  const { head, body } = openGltf(buffer),
    [{ byteLength: size }, counts, widths] = head.bufferViews,
    count = counts.byteLength,
    total = size / 8,
    points = new Uint16Array(body, 0, total * 4),
    list = count + (count % 2),
    at = 32 + list * 2,
    out = new Uint8Array(at + total * 6),
    view = new DataView(out.buffer),
    node = head.nodes[0];
  [0x3253544d, count, total].forEach((v, i) => view.setUint32(i * 4, v, true));
  node.translation.forEach((v, c) => view.setFloat32(12 + c * 4, v, true));
  view.setFloat32(24, node.scale[0], true);
  view.setFloat32(28, head.meshes[0].extras.width, true);
  out.set(new Uint8Array(body, counts.byteOffset, count), 32);
  out.set(new Uint8Array(body, widths.byteOffset, count), 32 + list);
  for (let s = 0, p = 0; s < count; s++) {
    const last = [0, 0, 0];
    for (let i = 0; i < out[32 + s]; i++, p++)
      for (let c = 0; c < 3; c++) {
        const q = points[p * 4 + c];
        view.setUint16(at + (p * 3 + c) * 2, (q - last[c]) & 65535, true);
        last[c] = q;
      }
  }
  return out.buffer;
}
