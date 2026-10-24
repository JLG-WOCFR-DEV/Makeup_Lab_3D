"""Verify the exported head FBX in an isolated Blender, preserving all source files."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import math
import sys
import bpy

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
record = json.loads((root / 'pipeline/metahuman/geometry-export.json').read_text())
source = Path(record['exports'][0]['file']).resolve()
if not source.is_relative_to(root / 'assets-source/metahuman'):
    raise RuntimeError('La source attendue doit être dans le dossier d’exports du projet.')
if hashlib.sha256(source.read_bytes()).hexdigest() != record['exports'][0]['sha256']:
    raise RuntimeError('Le FBX a changé depuis son export.')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(source), use_anim=False)
meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
if not meshes or any(not obj.data.uv_layers for obj in meshes):
    raise RuntimeError('FBX sans maillage ou UV ; ne pas poursuivre vers le GLB.')
for obj in meshes:
    if any(not math.isfinite(value) for vertex in obj.data.vertices for value in vertex.co):
        raise RuntimeError('Position non finie dans le FBX.')
    if any(not math.isfinite(value) for layer in obj.data.uv_layers for loop in layer.data for value in loop.uv):
        raise RuntimeError('Coordonnée UV non finie dans le FBX.')
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'source': str(source), 'source_sha256': record['exports'][0]['sha256'],
    'blender': bpy.app.version_string,
    'meshes': [{
        'name': obj.name, 'vertices': len(obj.data.vertices),
        'triangles': sum(len(face.vertices) - 2 for face in obj.data.polygons),
        'uv_layers': [uv.name for uv in obj.data.uv_layers],
        'uv_bounds': {layer.name: [[min(loop.uv[axis] for loop in layer.data), max(loop.uv[axis] for loop in layer.data)] for axis in range(2)] for layer in obj.data.uv_layers},
        'materials': [slot.material.name if slot.material else None for slot in obj.material_slots],
        'dimensions': list(obj.dimensions),
    } for obj in meshes],
    'armatures': [{'name': obj.name, 'bones': len(obj.data.bones)} for obj in bpy.context.scene.objects if obj.type == 'ARMATURE'],
    'skin_textures_exported': False, 'canonical_mapping': False, 'web_export_created': False,
}
output = root / 'pipeline/metahuman/blender-geometry-inspection.json'
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
bpy.ops.wm.save_as_mainfile(filepath=str(source.parent / 'geometry-inspection.blend'))
print('MAKEUP_METAHUMAN_FBX_INSPECTION=' + str(output))
