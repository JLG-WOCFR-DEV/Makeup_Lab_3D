"""Prepare a static glTF geometry proof from the validated FBX, without skin claims.

Run in an isolated Blender background process. Native UV0 is preserved. Slots using
Epic's M_Hide control material are omitted, and the template armature is not shipped.
"""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import math
import sys
import bmesh
import bpy
from mathutils import Vector

arguments = sys.argv[sys.argv.index('--') + 1:]
root = Path(arguments[0]).resolve()
name = arguments[1] if len(arguments) > 1 else 'MakeupNeutral'
if not name.isidentifier():
    raise RuntimeError('Nom de personnage invalide.')
# MakeupNeutral keeps its historical report paths; preset faces have their own folder.
reports = root / 'pipeline/metahuman' if name == 'MakeupNeutral' else root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman' if name == 'MakeupNeutral' else root / 'assets-source/metahuman/faces' / name
record = json.loads((reports / 'geometry-export.json').read_text())
source = Path(record['exports'][0]['file']).resolve()
if not source.is_relative_to(sources):
    raise RuntimeError('Source géométrique hors du projet.')
if hashlib.sha256(source.read_bytes()).hexdigest() != record['exports'][0]['sha256']:
    raise RuntimeError('La source FBX a changé.')
output = sources / ('glb-geometry-' + datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S'))
output.mkdir(exist_ok=False)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(source), use_anim=False)
sources = [o for o in bpy.context.scene.objects if o.type == 'MESH']
depsgraph = bpy.context.evaluated_depsgraph_get()
stats = []
heads = []
for original in sources:
    data = bpy.data.meshes.new_from_object(original.evaluated_get(depsgraph), preserve_all_data_layers=True, depsgraph=depsgraph)
    head = bpy.data.objects.new(name + '_Static', data)
    head.matrix_world = original.matrix_world.copy()
    bpy.context.collection.objects.link(head)
    hidden = {i for i, m in enumerate(data.materials) if m and m.name.startswith('M_Hide')}
    slot_counts = {m.name: sum(len(p.vertices) - 2 for p in data.polygons if p.material_index == i) for i, m in enumerate(data.materials) if m}
    bm = bmesh.new()
    bm.from_mesh(data)
    removed = [f for f in bm.faces if f.material_index in hidden]
    removed_triangles = sum(len(f.verts) - 2 for f in removed)
    bmesh.ops.delete(bm, geom=removed, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(data)
    bm.free()
    # These materials deliberately describe geometry only, pending the Epic skin export.
    for index, source_material in enumerate(list(data.materials)):
        material = bpy.data.materials.new('Geometry_' + source_material.name)
        material.use_nodes = True
        material.use_backface_culling = True
        shader = material.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = (0.32, 0.32, 0.32, 1)
        shader.inputs['Roughness'].default_value = 0.65
        shader.inputs['Metallic'].default_value = 0
        data.materials[index] = material
    if not data.uv_layers or data.uv_layers[0].name != 'DiffuseUV':
        raise RuntimeError('UV natifs absents ou remplacés.')
    if any(not math.isfinite(x) for uv in data.uv_layers[0].data for x in uv.uv):
        raise RuntimeError('UV non finis.')
    head['source'] = 'Epic MetaHuman Creator 5.8.4 / ' + name
    head['geometryOnly'] = True
    head['canonicalMapping'] = 'absent'
    stats.append({'source_slots_triangles': slot_counts, 'hidden_triangles_removed': removed_triangles,
                  'vertices': len(data.vertices), 'triangles': sum(len(p.vertices) - 2 for p in data.polygons),
                  'uv_layers': [uv.name for uv in data.uv_layers]})
    heads.append(head)
for original in list(bpy.context.scene.objects):
    if original not in heads:
        bpy.data.objects.remove(original, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for head in heads:
    head.select_set(True)
bpy.context.view_layer.objects.active = heads[0]
glb = output / (name + '_geometry.glb')
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
    export_apply=True, export_yup=True, export_normals=True, export_tangents=True,
    export_texcoords=True, export_skins=False, export_animations=False, export_extras=True,
    export_copyright='Epic Games MetaHuman; https://www.metahuman.com/license')

# Four orientation proofs make axis mistakes visible before assigning web skin materials.
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 384
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
corners = [head.matrix_world @ Vector(corner) for head in heads for corner in head.bound_box]
low = Vector(tuple(min(v[a] for v in corners) for a in range(3)))
high = Vector(tuple(max(v[a] for v in corners) for a in range(3)))
centre = (low + high) * 0.5
size = high - low
def aim(obj):
    obj.rotation_euler = (centre - obj.location).to_track_quat('-Z', 'Y').to_euler()
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = max(size) * 1.2
scene.camera = camera
bpy.ops.object.light_add(type='AREA')
key = bpy.context.object
key.data.energy = 12
key.data.shape = 'DISK'
key.data.size = 0.5
scene.world = bpy.data.worlds.new('Geometry proof neutral')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.12, 0.12, 0.12, 1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.5
previews = []
for name, direction in [('negative-y', (0, -1, 0)), ('positive-y', (0, 1, 0)), ('negative-x', (-1, 0, 0)), ('positive-x', (1, 0, 0))]:
    camera.location = centre + Vector(direction) * 1.1
    aim(camera)
    key.location = camera.location + Vector((-0.25, 0, 0.4))
    aim(key)
    preview = output / (name + '.png')
    scene.render.filepath = str(preview)
    bpy.ops.render.render(write_still=True)
    previews.append(str(preview))
bpy.ops.wm.save_as_mainfile(filepath=str(output / 'geometry-proof.blend'))
report = {'completed_at': datetime.now(timezone.utc).isoformat(), 'saved': True,
    'source': str(source), 'source_sha256': record['exports'][0]['sha256'],
    'blender': bpy.app.version_string, 'glb': str(glb), 'bytes': glb.stat().st_size,
    'sha256': hashlib.sha256(glb.read_bytes()).hexdigest(), 'meshes': stats,
    'blender_world_bounds_m': [list(low), list(high)], 'previews': previews,
    'native_uv_preserved': True, 'canonical_mapping': False,
    'skin_textures': False, 'rig_exported': False, 'studio_integrated': False}
(reports / 'glb-geometry.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print('MAKEUP_METAHUMAN_GLB_GEOMETRY=' + str(glb))
