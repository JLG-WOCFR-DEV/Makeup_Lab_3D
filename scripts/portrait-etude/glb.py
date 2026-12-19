"""Lecture et réécriture minimales d'un GLB (numpy seul) pour l'étude de portrait."""
import json, struct, hashlib
import numpy as np

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


class Glb:
    def __init__(self, path):
        data = open(path, 'rb').read()
        length = struct.unpack('<I', data[12:16])[0]
        self.gltf = json.loads(data[20:20 + length])
        offset = 20 + length
        size = struct.unpack('<I', data[offset:offset + 4])[0]
        self.binary = bytearray(data[offset + 8:offset + 8 + size])

    def accessor(self, index):
        a = self.gltf['accessors'][index]
        view = self.gltf['bufferViews'][a['bufferView']]
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        kind, size = TYPES[a['componentType']], SIZES[a['type']]
        stride = view.get('byteStride', 0)
        if stride and stride != size * np.dtype(kind).itemsize:
            raise ValueError('Accessor entrelacé non géré')
        values = np.frombuffer(self.binary, kind, a['count'] * size, start).copy()
        return values.reshape(-1, size) if size > 1 else values

    def write(self, index, values):
        a = self.gltf['accessors'][index]
        view = self.gltf['bufferViews'][a['bufferView']]
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        raw = np.asarray(values, TYPES[a['componentType']]).tobytes()
        self.binary[start:start + len(raw)] = raw
        if a['type'] == 'VEC3' and 'min' in a:
            v = np.asarray(values, np.float64)
            a['min'], a['max'] = v.min(0).tolist(), v.max(0).tolist()

    def save(self, path):
        text = json.dumps(self.gltf, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        binary = bytes(self.binary) + b'\0' * (-len(self.binary) % 4)
        total = 12 + 8 + len(text) + 8 + len(binary)
        out = struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(binary), 0x004E4942) + binary
        open(path, 'wb').write(out)
        return hashlib.sha256(out).hexdigest(), len(out)


def primitives(glb):
    """Primitives de tous les maillages avec leur matériau, dans l'ordre du fichier."""
    out = []
    for mesh in glb.gltf['meshes']:
        for p in mesh['primitives']:
            out.append(p)
    return out


def load_skin(path):
    """Peau en mètres : positions, UV0, UV1, indices. Le nœud porte l'échelle 0,01."""
    glb = Glb(path)
    p = primitives(glb)[0]
    positions = glb.accessor(p['attributes']['POSITION']).astype(np.float64) * .01
    uv0 = glb.accessor(p['attributes']['TEXCOORD_0']).astype(np.float64)
    uv1 = glb.accessor(p['attributes']['TEXCOORD_1']).astype(np.float64)
    index = glb.accessor(p['indices']).astype(np.int64)
    return glb, positions, uv0, uv1, index
