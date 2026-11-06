"""Publish verified DCC maps to the local studio; never deploy or alter originals."""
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
report = json.loads((reports / 'dcc-export.json').read_text())
if neutral:
    compatible = json.loads((root / 'pipeline/metahuman/cloud-geometry-comparison.json').read_text())['compatible']
else:
    # A preset face is exported after its cloud request: the GLB already has the rigged geometry.
    cloud = json.loads((reports / 'cloud-assets.json').read_text())
    exported = json.loads((reports / 'geometry-export.json').read_text())
    compatible = cloud['saved'] and exported['completed_at'] > cloud['completed_at']
if not report['saved'] or report['bake_makeup'] or not compatible:
    raise RuntimeError('Peau nue et géométrie compatible requises.')
directory = root / 'apps/web-studio/public/assets/avatars' / face_id
manifest = json.loads((directory / 'manifest.json').read_text())
normal_proof = json.loads((root / 'pipeline/metahuman/normal-convention.json').read_text())
# Preset faces share the topology, tangent export and DCC normal convention qualified on MakeupNeutral.
if not normal_proof.get('passed') or (neutral and normal_proof['geometry'] != manifest['geometry']) or normal_proof['selectedNormalScale'] != [1, -1]:
    raise RuntimeError('Qualifier le canal vert dans les tangentes du GLB courant avant publication.')
entries = {}
for texture_name, role, space, channels in [
    ('Head_Basecolor.png', 'skinColor', 'srgb', 'rgba'),
    ('Head_SRMF.png', 'skinSurface', 'linear', 'specular,roughness,metallic,fuzz'),
    ('Head_Normal.png', 'skinNormal', 'linear', 'tangent-x,tangent-y,tangent-z,unused'),
    ('Eyes_Color.png', 'eyeColor', 'srgb', 'rgba'),
    ('Teeth_Color.png', 'teethColor', 'srgb', 'rgba'),
]:
    record = next(item for item in report['files'] if Path(item['file']).name == texture_name)
    source = Path(record['file'])
    if not source.is_relative_to(sources):
        raise RuntimeError('Texture hors du dossier source.')
    data = source.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if digest != record['sha256'] or data[:8] != b'\x89PNG\r\n\x1a\n':
        raise RuntimeError('Texture modifiée ou format inattendu.')
    width, height, depth, colour = struct.unpack_from('>IIBB', data, 16)
    if depth != 8 or colour != 6 or width != height or width not in [1024, 2048]:
        raise RuntimeError('Format de texture non qualifié.')
    filename = source.stem.lower() + '.' + digest[:12] + '.png'
    target = directory / filename
    if not target.exists():
        shutil.copy2(source, target)
    if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
        raise RuntimeError('Copie de texture corrompue.')
    entries[role] = {'file': filename, 'sha256': digest, 'bytes': len(data), 'width': width,
                     'height': height, 'colorSpace': space, 'channels': channels, 'uvSet': 0}
manifest.update({'label': 'MetaHuman · peau' if neutral else name, 'skinTextures': True, 'textures': entries,
                 'textureBytes': sum(t['bytes'] for t in entries.values()),
                 'skinMaterial': 'PBR color + native roughness/specular + neutral tangent normal; opaque eyes/teeth',
                 'normalMaps': 'neutral head normal, original PNG, shader normalScale=(1,-1)',
                 'skinDetail': {'model': 'epic-skin-detail-v1', 'normalScale': [1, -1], 'uvSet': 0,
                                'specularChannel': 'r', 'specularF0Scale': .08},
                 'skinPreparedAt': datetime.now(timezone.utc).isoformat()})
(directory / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')
if neutral: (directory / 'SOURCE.md').write_text('''# MakeupNeutral — peau et géométrie

Personnage synthétique généré avec Epic MetaHuman Creator 5.8.4, sous la licence
https://www.metahuman.com/license . Rig et sources de textures demandés à Epic
avec l’accord explicite de l’utilisateur. Aucun portrait personnel.

Export DCC local, Bake Makeup désactivé. Les PNG originaux sont copiés sans
modification : base color peau/yeux/dents en sRGB, SRMF et normale en données linéaires.
Le runtime utilise G de SRMF pour la rugosité et R pour F0 = 0,08 × R.
La normale neutre est lue sur UV0, normalScale=(1,-1), avec les tangentes du GLB.
La qualification locale est pipeline/metahuman/normal-convention.json.
Le runtime ne prétend pas reproduire SSS, fuzz, cornée, rig facial ou cheveux Unreal.

UV0 natif préservé pour les textures ; UV1 MediaPipe pour le maquillage.
Projection canonique expérimentale depuis une vue frontale (Apache-2.0).
La géométrie avant/après rig est comparée dans cloud-geometry-comparison.json.
Tous les originaux et hashes restent dans assets-source/metahuman et pipeline/metahuman.
Préparation : scripts/prepare-web-avatar.py puis scripts/prepare-web-skin.py.
''')
if not neutral:
    manifest['normalConvention'] = 'inherited from MakeupNeutral (same topology and tangent export)'
    (directory / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')
    (directory / 'SOURCE.md').write_text(f'''# {name} — peau et géométrie

Preset Epic MetaHuman {name} (UE 5.8.4), dupliqué localement, sous la licence
https://www.metahuman.com/license . Rig et sources de textures demandés à Epic
avec l’accord explicite de l’utilisateur consigné dans pipeline/metahuman/cloud-request-status.json.
Aucun portrait personnel.

Export DCC local, Bake Makeup désactivé ; PNG originaux copiés sans modification.
UV0 natif préservé ; UV1 transféré coin par coin depuis MakeupNeutral (même topologie,
UV0 identique vérifié) : projection canonique expérimentale (Apache-2.0).
Convention de normale héritée de MakeupNeutral. Provenance : pipeline/metahuman/faces/{name}/.
''')
(reports / 'web-skin.json').write_text(json.dumps({'prepared_at': manifest['skinPreparedAt'],
    'source': report['output'], 'character_sha256': report['character_sha256'],
    'geometry_compatible': True, 'textures': entries, 'makeup_baked': False,
    'normal_map_available': True, 'normal_convention_proof': 'pipeline/metahuman/normal-convention.json',
    'deployed': False}, ensure_ascii=False, indent=2)+'\n')
print(json.dumps({'textures': len(entries), 'bytes': manifest['textureBytes']}, indent=2))
