"""Copy the verified local MetaHuman GLB into the web app with its provenance.

This only writes local NVMe files; it does not deploy or upload the asset.
"""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import shutil
import struct
import sys

root = Path(__file__).resolve().parents[1]
name = sys.argv[1] if len(sys.argv) > 1 else 'MakeupNeutral'
if not name.isidentifier():
    raise RuntimeError('Nom de personnage invalide.')
neutral = name == 'MakeupNeutral'
# MakeupNeutral keeps its historical paths; preset faces have their own folders.
reports = root / 'pipeline/metahuman' if neutral else root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman' if neutral else root / 'assets-source/metahuman/faces' / name
face_id = 'makeup-neutral' if neutral else name.lower()
record = json.loads((reports / 'canonical-mapping.json').read_text())
source = Path(record['glb']).resolve()
if not source.is_relative_to(sources) or not record['saved']:
    raise RuntimeError('Export MetaHuman local non validé.')
binary = source.read_bytes()
digest = hashlib.sha256(binary).hexdigest()
if digest != record['sha256']:
    raise RuntimeError('Le GLB a changé depuis sa préparation.')
magic, version, total, json_size, chunk_type = struct.unpack_from('<IIIII', binary)
if magic != 0x46546C67 or version != 2 or total != len(binary) or chunk_type != 0x4E4F534A:
    raise RuntimeError('Conteneur GLB incorrect.')
gltf = json.loads(binary[20:20 + json_size])
if gltf.get('skins') or gltf.get('images'):
    raise RuntimeError('Cette étape attend la géométrie statique sans textures.')
skin_triangles = total_triangles = 0
for mesh in gltf['meshes']:
    for primitive in mesh['primitives']:
        count = gltf['accessors'][primitive['indices']]['count'] // 3
        total_triangles += count
        material = gltf['materials'][primitive['material']]
        kind = material.get('extras', {}).get('makeupSurface')
        if kind not in ['skin', 'teeth', 'eyes']:
            raise RuntimeError('Surface sans identification explicite.')
        if kind == 'skin':
            if 'TEXCOORD_1' not in primitive['attributes'] or 'TEXCOORD_0' not in primitive['attributes']:
                raise RuntimeError('UV de peau ou UV canoniques absents.')
            skin_triangles += count
if skin_triangles != 48004 or total_triangles != 59426:
    raise RuntimeError('Comptage inattendu pour le personnage qualifié.')
destination = root / 'apps/web-studio/public/assets/avatars' / face_id
destination.mkdir(parents=True, exist_ok=True)
filename = face_id + '.' + digest[:12] + '.glb'
asset = destination / filename
if asset.exists() and hashlib.sha256(asset.read_bytes()).hexdigest() != digest:
    raise RuntimeError('Un fichier différent occupe la destination.')
if not asset.exists():
    shutil.copy2(source, asset)
manifest = {'schemaVersion': 1, 'id': face_id, 'label': 'MetaHuman · matériau de travail' if neutral else name,
    'geometry': filename, 'sha256': digest, 'bytes': len(binary), 'triangles': total_triangles,
    'skinTriangles': skin_triangles, 'canonicalUvSet': 1, 'canonicalV': 'one-minus-gltf-v',
    'canonicalAtlas': 'mediapipe-canonical-468', 'atlasVersion': '1.0.0',
    'nativeUvPreserved': True, 'mapping': 'experimental-single-frontal-view' if neutral else 'experimental-single-frontal-view, transferred from MakeupNeutral',
    'skinTextures': False, 'source': 'Epic MetaHuman Creator 5.8.4 / ' + ('locally generated MakeupNeutral' if neutral else f'Epic preset {name}, duplicated locally'),
    'license': 'https://www.metahuman.com/license', 'preparedAt': datetime.now(timezone.utc).isoformat()}
(destination / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
if neutral: (destination / 'SOURCE.md').write_text('''# MakeupNeutral — géométrie de travail

Personnage neutre généré localement avec Epic MetaHuman Creator 5.8.4.
Licence applicable : https://www.metahuman.com/license

UV0 natif conservé ; UV1 dérivé du modèle canonique MediaPipe (Apache-2.0).
La projection depuis un rendu frontal est expérimentale. Peau haute résolution,
SSS, rig facial et cheveux ne sont pas inclus. Le runtime remplace les matériaux
de diagnostic par ses matériaux de travail et compose le maquillage sur UV1.

Préparation locale : scripts/map-metahuman-canonical.py puis scripts/prepare-web-avatar.py.
Les originaux et rapports de provenance restent dans assets-source/metahuman et pipeline/metahuman.
''')
print(json.dumps({'asset': str(asset), 'bytes': len(binary), 'sha256': digest}, indent=2))
