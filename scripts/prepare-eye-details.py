"""Export the MetaHuman eye occlusion shell and tear line next to the web head (eye-surround-v1).

Blender --background --factory-startup --python-exit-code 1 --python prepare-eye-details.py -- <root> [Name]

The head LOD0 keeps Epic's auxiliary sections in a fixed order; prepare-metahuman-geometry.py drops
them (M_Hide). Section 5 is the eyeshell (occlusion over the eye opening) and section 7 the eyeEdge
(lacrimal fluid along the lid margins and in the inner corner). Both are exported here, with the head's
own object transform, into a separate GLB: the skin GLB, its UV0/UV1 and the canonical mapping stay as
they are. Their Unreal materials are not exported; the studio shades them itself.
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
# MakeupNeutral keeps its historical paths; preset faces have their own folders.
reports = root / 'pipeline/metahuman' if neutral else root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman' if neutral else root / 'assets-source/metahuman/faces' / name
face_id = 'makeup-neutral' if neutral else name.lower()
record = json.loads((reports / 'geometry-export.json').read_text())
source = Path(record['exports'][0]['file']).resolve()
if not source.is_relative_to(sources) or hashlib.sha256(source.read_bytes()).hexdigest() != record['exports'][0]['sha256']:
    raise RuntimeError('Source FBX absente ou modifiée.')
# Section index → surface, with the triangle count of the MetaHuman head topology.
SECTIONS = {5: ('eyeShell', 980), 7: ('tearLine', 386)}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(source), use_anim=False)
original = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
depsgraph = bpy.context.evaluated_depsgraph_get()
stats = {}
parts = []
for index, (surface, triangles) in SECTIONS.items():
    data = bpy.data.meshes.new_from_object(original.evaluated_get(depsgraph), preserve_all_data_layers=True, depsgraph=depsgraph)
    if not data.materials[index].name.startswith('M_Hide'):
        raise RuntimeError(f'Section {index} inattendue : {data.materials[index].name}.')
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != index], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(data)
    bm.free()
    count = sum(len(p.vertices) - 2 for p in data.polygons)
    if count != triangles:
        raise RuntimeError(f'{surface} : {count} triangles au lieu de {triangles}.')
    data.materials.clear()
    material = bpy.data.materials.new('Eye_' + surface)
    material['makeupSurface'] = surface
    data.materials.append(material)
    for polygon in data.polygons:
        polygon.material_index = 0
    obj = bpy.data.objects.new(f'{name}_{surface}', data)
    obj.matrix_world = original.matrix_world.copy()
    bpy.context.collection.objects.link(obj)
    parts.append(obj)
    stats[surface] = {'section': index, 'triangles': count, 'vertices': len(data.vertices)}
for obj in list(bpy.context.scene.objects):
    if obj not in parts:
        bpy.data.objects.remove(obj, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for obj in parts:
    obj.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
output = sources / ('eye-details-' + datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S'))
output.mkdir(parents=True, exist_ok=False)
glb = output / f'{name}_eye_details.glb'
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
    export_apply=True, export_yup=True, export_normals=True, export_tangents=False,
    export_texcoords=True, export_skins=False, export_animations=False, export_extras=True,
    export_copyright='Epic Games MetaHuman; https://www.metahuman.com/license')
data = glb.read_bytes()
digest = hashlib.sha256(data).hexdigest()
destination = root / 'apps/web-studio/public/assets/avatars' / face_id
filename = f'eye-details.{digest[:12]}.glb'
if not (destination / filename).exists():
    shutil.copy2(glb, destination / filename)
manifest_path = destination / 'manifest.json'
manifest = json.loads(manifest_path.read_text())
manifest['eyeDetails'] = {'file': filename, 'sha256': digest, 'bytes': len(data), 'model': 'eye-surround-v1', 'surfaces': stats}
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
report = {'completed_at': datetime.now(timezone.utc).isoformat(), 'saved': True, 'source': str(source),
    'source_sha256': record['exports'][0]['sha256'], 'glb': str(glb), 'sha256': digest, 'bytes': len(data),
    'published': str(destination / filename), 'surfaces': stats, 'unreal_materials_exported': False}
(reports / 'eye-details.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print('MAKEUP_EYE_DETAILS=' + json.dumps({'face': face_id, 'file': filename, 'surfaces': stats}))
