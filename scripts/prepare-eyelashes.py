"""Export the MetaHuman eyelash cards next to the web head (epic-eyelash-cards-v1).

Blender --background --factory-startup --python-exit-code 1 --python prepare-eyelashes.py -- <root> [Name]

Section 6 of the head LOD0 holds Epic's eyelash cards; prepare-metahuman-geometry.py drops it and
eye-surround-v1 exports sections 5 and 7 only. The cards keep their UV0 into Eyelashes_Color.png,
whose alpha is the coverage of the lashes (RGB is a uniform dark brown). Additive: the GLB and the
texture are published under their hash with an eyelashes.json beside them; the manifest, the skin GLB,
the eye details and the canonical mapping are not touched. Unreal materials are not exported.
"""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import shutil
import sys
import bmesh
import bpy

arguments = sys.argv[sys.argv.index('--') + 1:]
root = Path(arguments[0]).resolve()
name = arguments[1] if len(arguments) > 1 else 'MakeupNeutral'
if not name.isidentifier():
    raise RuntimeError('Nom de personnage invalide.')
neutral = name == 'MakeupNeutral'
reports = root / 'pipeline/metahuman' if neutral else root / 'pipeline/metahuman/faces' / name
# Resolved: in a git worktree, assets-source is a link to the main checkout.
sources = (root / 'assets-source/metahuman' if neutral else root / 'assets-source/metahuman/faces' / name).resolve()
face_id = 'makeup-neutral' if neutral else name.lower()
record = json.loads((reports / 'geometry-export.json').read_text())
source = Path(record['exports'][0]['file']).resolve()
if not source.is_relative_to(sources) or hashlib.sha256(source.read_bytes()).hexdigest() != record['exports'][0]['sha256']:
    raise RuntimeError('Source FBX absente ou modifiée.')
texture_record = next(item for item in json.loads((reports / 'dcc-export.json').read_text())['files'] if item['file'].endswith('/Eyelashes_Color.png'))
texture = Path(texture_record['file']).resolve()
if not texture.is_relative_to(sources) or hashlib.sha256(texture.read_bytes()).hexdigest() != texture_record['sha256']:
    raise RuntimeError('Texture des cils absente ou modifiée.')
SECTION = 6

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(source), use_anim=False)
original = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
depsgraph = bpy.context.evaluated_depsgraph_get()
data = bpy.data.meshes.new_from_object(original.evaluated_get(depsgraph), preserve_all_data_layers=True, depsgraph=depsgraph)
section_material = data.materials[SECTION].name
bm = bmesh.new()
bm.from_mesh(data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != SECTION], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.to_mesh(data)
bm.free()
triangles = sum(len(p.vertices) - 2 for p in data.polygons)
if triangles < 500:
    raise RuntimeError(f'Section {SECTION} : {triangles} triangles, cartes de cils attendues.')
# Keep UV0 only: the lash atlas. Other layers would only weigh on the GLB.
for layer in list(data.uv_layers)[1:]:
    data.uv_layers.remove(layer)
data.materials.clear()
material = bpy.data.materials.new('Eye_eyelashes')
material['makeupSurface'] = 'eyelashes'
data.materials.append(material)
for polygon in data.polygons:
    polygon.material_index = 0
obj = bpy.data.objects.new(f'{name}_eyelashes', data)
obj.matrix_world = original.matrix_world.copy()
bpy.context.collection.objects.link(obj)
for other in list(bpy.context.scene.objects):
    if other is not obj:
        bpy.data.objects.remove(other, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
output = sources / ('eyelashes-' + datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S'))
output.mkdir(parents=True, exist_ok=False)
glb = output / f'{name}_eyelashes.glb'
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
    export_apply=True, export_yup=True, export_normals=True, export_tangents=False,
    export_texcoords=True, export_skins=False, export_animations=False, export_extras=True,
    export_copyright='Epic Games MetaHuman; https://www.metahuman.com/license')
destination = root / 'apps/web-studio/public/assets/avatars' / face_id
published = {}
for role, path, extension in [('geometry', glb, 'glb'), ('texture', texture, 'png')]:
    content = path.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    filename = f'eyelashes.{digest[:12]}.{extension}'
    if not (destination / filename).exists():
        shutil.copy2(path, destination / filename)
    published[role] = {'file': filename, 'sha256': digest, 'bytes': len(content)}
skin = json.loads((destination / 'manifest.json').read_text())
metadata = {'model': 'epic-eyelash-cards-v1', 'geometrySha256': skin['sha256'], 'section': SECTION,
    'sectionMaterial': section_material, 'triangles': triangles, 'vertices': len(data.vertices),
    'uvSet': 0, 'coverage': 'texture alpha', 'colorSpace': 'srgb', 'uvConvention': 'gltf-flipY-false', **published,
    'source': str(source), 'textureSource': str(texture), 'preparedAt': datetime.now(timezone.utc).isoformat()}
if (destination / 'eyelashes.json').exists():
    previous = json.loads((destination / 'eyelashes.json').read_text())
    if previous['geometry'] != published['geometry'] or previous['texture'] != published['texture']:
        raise RuntimeError('Cils déjà publiés avec d’autres fichiers ; supprimer explicitement eyelashes.json avant de les remplacer.')
(destination / 'eyelashes.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + '\n')
(reports / 'eyelashes.json').write_text(json.dumps({**metadata, 'saved': True, 'unreal_materials_exported': False}, ensure_ascii=False, indent=2) + '\n')
print('MAKEUP_EYELASHES=' + json.dumps({'face': face_id, 'triangles': triangles, 'material': section_material, **published}))
