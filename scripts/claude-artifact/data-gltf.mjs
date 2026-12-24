// Données d'un visage (.bin : positions des sourcils, UV du cou, expressions…) → glTF 2.0 binaire valide : le bloc de données est le
// fichier tel quel, et chaque tableau qu'il contient est décrit par un accesseur. Le relais rend les octets d'origine (kind `data`).
const SIZE = { 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 },
  WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3 };
/** `arrays` : [décalage, nombre, type de composant, forme]. `points` : le premier tableau donne des positions. */
export function dataToGltf(bytes, name, arrays, points = false) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    accessors = arrays.map(([byteOffset, count, componentType, type], i) => {
      if (byteOffset + count * SIZE[componentType] * WIDTH[type] > bytes.length) throw Error(`${name} : tableau ${i}.`);
      return { bufferView: i, componentType, count, type };
    });
  if (points) {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arrays[0][1] * 3; i++) {
      const v = view.getFloat32(arrays[0][0] + i * 4, true);
      lo[i % 3] = Math.min(lo[i % 3], v);
      hi[i % 3] = Math.max(hi[i % 3], v);
    }
    Object.assign(accessors[0], { min: lo, max: hi });
  }
  const head = {
      asset: { version: '2.0', generator: 'Makeup Lab, scripts/claude-artifact/data-gltf.mjs' },
      buffers: [{ byteLength: bytes.length, name }],
      bufferViews: arrays.map(([byteOffset, count, component, type]) => ({
        buffer: 0,
        byteOffset,
        byteLength: count * SIZE[component] * WIDTH[type],
      })),
      accessors,
      ...(points && {
        meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }],
        nodes: [{ mesh: 0 }],
        scenes: [{ nodes: [0] }],
        scene: 0,
      }),
    },
    text = new TextEncoder().encode(JSON.stringify(head)),
    room = Math.ceil(text.length / 4) * 4,
    body = Math.ceil(bytes.length / 4) * 4,
    out = new Uint8Array(28 + room + body),
    put = new DataView(out.buffer);
  [0x46546c67, 2, out.length, room, 0x4e4f534a].forEach((v, i) => put.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + room);
  out.set(text, 20);
  put.setUint32(20 + room, body, true);
  put.setUint32(24 + room, 0x004e4942, true);
  out.set(bytes, 28 + room);
  return out;
}
/** Tableaux de chaque fichier de données d'un visage, lus dans ses manifestes : nom → { arrays, points, sha256 }. */
export function faceData(read, has) {
  const files = {},
    add = (file, sha256, arrays, points) => (files[file] = { sha256, arrays, points }),
    neck = read('neck-mapping.json'),
    uv = read('paint-uv-repair.json'),
    motion = read('face-motion.json');
  add(neck.file, neck.sha256, [[0, neck.vertices, 5126, 'VEC2']]);
  add(uv.file, uv.sha256, [
    [uv.layout.ids, uv.count, 5125, 'SCALAR'],
    [uv.layout.coordinates, uv.count, 5126, 'VEC2'],
    [uv.layout.flags, uv.count, 5125, 'SCALAR'],
  ]);
  if (has('skin-thickness.json')) {
    const skin = read('skin-thickness.json');
    add(skin.file, skin.sha256, [[0, skin.vertices, 5121, 'SCALAR']]);
  }
  // Une expression : sommets touchés, puis déplacement et normale (six entiers de 16 bits par sommet).
  add(motion.file, motion.sha256, [
    ...motion.surfaces
      .flatMap(surface => surface.channels)
      .flatMap(({ count, indices, deltas }) => [
        [indices, count, 5125, 'SCALAR'],
        [deltas, count * 6, 5122, 'SCALAR'],
      ]),
    [motion.lidUV.indices, motion.lidUV.count, 5125, 'SCALAR'],
    [motion.lidUV.coordinates, motion.lidUV.count, 5126, 'VEC2'],
  ]);
  for (const { file, sha256, vertices } of Object.values(read('brows/brows.v3.json').styles))
    add(`brows/${file}`, sha256, [[0, vertices, 5126, 'VEC3']], true);
  return files;
}
