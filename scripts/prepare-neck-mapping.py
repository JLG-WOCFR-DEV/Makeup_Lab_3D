"""extended-surfaces-v1. Îlot du cou dérivé du neutre, transféré par UV0 (aucun asset source modifié)."""
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'apps/web-studio/public/assets/avatars'

def skin(folder):
    manifest = json.loads((folder / 'manifest.json').read_text())
    data = (folder / manifest['geometry']).read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    document = json.loads(data[20:20 + size])
    binary = data[28 + size:]
    primitive = next(p for m in document['meshes'] for p in m['primitives'] if document['materials'][p['material']]['extras']['makeupSurface'] == 'skin')
    def attribute(name):
        a = document['accessors'][primitive['attributes'][name]]
        view = document['bufferViews'][a['bufferView']]
        width = {'VEC3': 3, 'VEC2': 2}[a['type']]
        offset = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = view.get('byteStride', width * 4)
        return [struct.unpack_from('<' + 'f' * width, binary, offset + i * stride) for i in range(a['count'])]
    return manifest, attribute

_, neutral = skin(ROOT / 'makeup-neutral')
mapping = {}
for (x, y, z), uv in zip(neutral('POSITION'), neutral('TEXCOORD_0')):
    # Le buste et le crâne restent exclus. Le neutre est en centimètres dans le GLB.
    valid = 141 <= y <= 151 and abs(x) <= 7 and (y < 149.3 or z < 8.8)
    value = (.02 + .14 * (math.atan2(x, z - 1.8) / (2 * math.pi) + .5), .02 + .12 * (y - 141) / 10) if valid else (-2., -2.)
    key = tuple(round(v, 6) for v in uv)
    if key in mapping and mapping[key] != value:
        # UV seam duplicates share the same position to float precision.
        if max(abs(a - b) for a, b in zip(mapping[key], value)) > .001:
            raise ValueError('UV0 du cou ambigu')
    mapping[key] = value

faces = list(dict.fromkeys(sys.argv[1:])) or ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri']
if any(not face or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in face) for face in faces):
    raise ValueError('Identifiant de visage invalide')
for face in faces:
    folder = ROOT / face
    manifest, attr = skin(folder)
    values = [mapping[tuple(round(v, 6) for v in uv)] for uv in attr('TEXCOORD_0')]
    payload = b''.join(struct.pack('<ff', *v) for v in values)
    digest = hashlib.sha256(payload).hexdigest()
    filename = f'neck-uv.{digest[:12]}.bin'
    (folder / filename).write_bytes(payload)
    metadata = dict(model='neck-mapping-v1', geometrySha256=manifest['sha256'], file=filename, sha256=digest, bytes=len(payload), vertices=len(values))
    (folder / 'neck-mapping.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(face, 'sommets du cou', sum(v[0] >= 0 for v in values), 'octets', len(payload))
