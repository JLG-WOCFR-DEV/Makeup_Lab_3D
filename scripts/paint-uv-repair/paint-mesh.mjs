// skin-uv1-repair-v1 (lot 6, 1er décembre 2026) : lecture hors ligne de la peau MetaHuman et reconstruction de l'UV de
// peinture réellement lu par le studio pour une nouvelle étude : UV1 (convention glTF, le look lit 1 − v), prolongement de
// paupière de face-motion-v1 (`bindLidUV`) et raccord alaire (`alar-mapping-v1`, porté à l'identique). Lecture seule.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export function readGlb(file) {
  const glb = readFileSync(file),
    jsonLength = glb.readUInt32LE(12),
    gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const bin = glb.subarray(20 + jsonLength + 8);
  const read = index => {
    const accessor = gltf.accessors[index],
      view = gltf.bufferViews[accessor.bufferView],
      size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
    const offset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0),
      stride = view.byteStride ?? 0;
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[accessor.componentType];
    if (stride && stride !== size * Type.BYTES_PER_ELEMENT) throw new Error('Accesseur entrelacé non pris en charge.');
    return new Type(
      bin.buffer.slice(
        bin.byteOffset + offset,
        bin.byteOffset + offset + accessor.count * size * Type.BYTES_PER_ELEMENT,
      ),
    );
  };
  // Peau : la primitive du matériau `makeupSurface: skin`, comme au chargement du studio.
  const skins = gltf.meshes
    .flatMap(mesh => mesh.primitives)
    .filter(p => gltf.materials[p.material]?.extras?.makeupSurface === 'skin');
  if (skins.length !== 1) throw new Error('Peau ambiguë dans le GLB.');
  const p = skins[0];
  return {
    sha256: createHash('sha256').update(glb).digest('hex'),
    position: read(p.attributes.POSITION),
    uv0: read(p.attributes.TEXCOORD_0),
    uv1: read(p.attributes.TEXCOORD_1),
    index: Uint32Array.from(read(p.indices)),
  };
}

const validUV = (u, v) => u >= 0 && u <= 1 && v >= 0 && v <= 1;

/** lidUV de `FaceMotionRig.bindLidUV` (u, v, validité) : UV1 puis prolongement des plis de paupière. */
export function lidUV(skin, faceMotion) {
  const count = skin.uv1.length / 2,
    lid = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = skin.uv1[i * 2],
      v = skin.uv1[i * 2 + 1];
    lid[i * 3] = u;
    lid[i * 3 + 1] = v;
    lid[i * 3 + 2] = validUV(u, v) ? 1 : 0;
  }
  if (faceMotion) {
    const { meta, buffer } = faceMotion,
      { count: n, indices, coordinates } = meta.lidUV;
    const ids = new Uint32Array(buffer, indices, n),
      values = new Float32Array(buffer, coordinates, n * 2);
    for (let i = 0; i < n; i++) {
      lid[ids[i] * 3] = values[i * 2];
      lid[ids[i] * 3 + 1] = values[i * 2 + 1];
      lid[ids[i] * 3 + 2] = 1;
    }
  }
  return lid;
}

export function readFaceMotion(directory, sha256) {
  try {
    const meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8'));
    if (meta.geometrySha256 !== sha256) throw new Error('face-motion ne correspond pas à la géométrie.');
    const bytes = readFileSync(directory + meta.file);
    if (createHash('sha256').update(bytes).digest('hex') !== meta.sha256) throw new Error('face-motion altéré.');
    return { meta, buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const ALAR = { maxVertices: 80, iterations: 400, tolerance: 1e-10 };
/** Portage exact de `prepareAlarMapping` (alar-mapping.ts) : poches alaires externes, à partir du lidUV neutre. */
export function alarFill(skin, lid) {
  const positions = skin.position,
    count = positions.length / 3,
    nodes = [],
    weld = new Map(),
    nodeOf = new Uint32Array(count);
  const valid = i => validUV(lid[i * 3], lid[i * 3 + 1]);
  for (let i = 0; i < count; i++) {
    const point = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]],
      key = point.map(value => Math.round(value * 1e7)).join('/');
    let n = weld.get(key);
    if (n === undefined) {
      n = nodes.length;
      weld.set(key, n);
      nodes.push({ point, ids: [], uv: null, edges: new Set() });
    }
    nodes[n].ids.push(i);
    nodeOf[i] = n;
    if (valid(i)) nodes[n].uv ??= [lid[i * 3], lid[i * 3 + 1]];
  }
  const index = skin.index;
  for (let i = 0; i < index.length; i += 3) {
    const ids = [nodeOf[index[i]], nodeOf[index[i + 1]], nodeOf[index[i + 2]]];
    for (const a of ids) for (const b of ids) if (a !== b) nodes[a].edges.add(b);
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // Float32 comme le BufferAttribute du studio : les sommets choisis reçoivent la même valeur arrondie.
  const result = new Map(),
    seen = new Set();
  for (let n = 0; n < nodes.length; n++)
    if (!nodes[n].uv && !seen.has(n)) {
      const list = [n],
        boundary = new Set();
      seen.add(n);
      for (let at = 0; at < list.length; at++)
        for (const other of nodes[list[at]].edges) {
          if (nodes[other].uv) boundary.add(other);
          else if (!seen.has(other)) {
            seen.add(other);
            list.push(other);
          }
        }
      if (list.length < 3 || list.length > ALAR.maxVertices || boundary.size < 6) continue;
      const rim = [...boundary].map(id => nodes[id].uv),
        side = rim[0][0] < 0.5 ? 0 : 1;
      if (
        !rim.every(
          uv =>
            uv[0] >= (side ? 0.565 : 0.38) && uv[0] <= (side ? 0.62 : 0.435) && 1 - uv[1] >= 0.4 && 1 - uv[1] <= 0.49,
        )
      )
        continue;
      // Mêmes opérations que THREE.Vector2 (doubles), puis stockage Float32.
      const mean = rim.reduce((s, uv) => [s[0] + uv[0], s[1] + uv[1]], [0, 0]).map(v => v * (1 / rim.length));
      const solved = new Map(list.map(id => [id, [...mean]]));
      const weights = new Map(
        list.map(id => [
          id,
          [...nodes[id].edges].map(other => ({
            other,
            weight: 1 / Math.max(1e-12, dist(nodes[id].point, nodes[other].point)),
          })),
        ]),
      );
      for (let iteration = 0; iteration < ALAR.iterations; iteration++) {
        let error = 0;
        for (const id of list) {
          let x = 0,
            y = 0,
            sum = 0;
          for (const { other, weight } of weights.get(id)) {
            const uv = nodes[other].uv ?? solved.get(other);
            x += uv[0] * weight;
            y += uv[1] * weight;
            sum += weight;
          }
          x *= 1 / sum;
          y *= 1 / sum;
          const s = solved.get(id);
          error = Math.max(error, Math.hypot(x - s[0], y - s[1]));
          s[0] = x;
          s[1] = y;
        }
        if (error < ALAR.tolerance) break;
      }
      for (const id of [...list, ...boundary])
        for (const vertex of nodes[id].ids)
          if (!valid(vertex)) {
            const uv = nodes[id].uv ?? solved.get(id);
            result.set(vertex, [Math.fround(uv[0]), Math.fround(uv[1])]);
          }
    }
  return result;
}

/** UV de peinture d'une nouvelle étude (glTF v) : lidUV + poches alaires. `pocket` marque les sommets du raccord. */
export function paintUV(skin, faceMotion, withAlar = true) {
  const lid = lidUV(skin, faceMotion),
    count = lid.length / 3,
    uv = new Float32Array(count * 2),
    valid = new Uint8Array(count),
    pocket = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    uv[i * 2] = lid[i * 3];
    uv[i * 2 + 1] = lid[i * 3 + 1];
    valid[i] = validUV(lid[i * 3], lid[i * 3 + 1]) ? 1 : 0;
  }
  if (withAlar)
    for (const [vertex, [u, v]] of alarFill(skin, lid)) {
      uv[vertex * 2] = u;
      uv[vertex * 2 + 1] = v;
      valid[vertex] = 1;
      pocket[vertex] = 1;
    }
  return {
    uv,
    valid,
    pocket,
    lidExtended: lid.reduce(
      (n, _, i) =>
        n +
        (i % 3 === 2 && lid[i] === 1 && !validUV(skin.uv1[((i - 2) / 3) * 2], skin.uv1[((i - 2) / 3) * 2 + 1]) ? 1 : 0),
      0,
    ),
  };
}
