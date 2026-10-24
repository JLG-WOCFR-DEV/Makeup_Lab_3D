"""Experimental frontal registration: preserve UV0, add canonical UV1 and region proof.

The 2D landmark triangulation is only an authoring estimate. Visibility is checked
against the 3D head; no projection is assigned to its occluded back surface.
"""
from datetime import datetime, timezone
from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json
import math
import struct
import sys
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
geometry = json.loads((root / 'pipeline/metahuman/glb-geometry.json').read_text())
registration = json.loads((root / 'pipeline/metahuman/frontal-landmarks.json').read_text())
source = Path(geometry['glb'])
if registration['glbSha256'] != geometry['sha256'] or hashlib.sha256(source.read_bytes()).hexdigest() != geometry['sha256']:
    raise RuntimeError('Les repères et la géométrie ne correspondent plus.')
if len(registration['landmarks']) != 478:
    raise RuntimeError('478 repères attendus avant projection.')
output = root / 'assets-source/metahuman' / ('canonical-proof-' + datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S'))
output.mkdir(exist_ok=False)
obj_path = root / 'apps/web-studio/public/assets/canonical/canonical_face_model.obj'
texcoords, uv_by_vertex, triangles = [], {}, []
for row in obj_path.read_text().splitlines():
    parts = row.split()
    if not parts:
        continue
    if parts[0] == 'vt':
        texcoords.append(tuple(map(float, parts[1:3])))
    elif parts[0] == 'f':
        corners = [tuple(int(x) - 1 for x in part.split('/')[:2]) for part in parts[1:]]
        if len(corners) != 3:
            raise RuntimeError('Canonique non triangulé.')
        for vertex, uv_index in corners:
            if vertex in uv_by_vertex and uv_by_vertex[vertex] != texcoords[uv_index]:
                raise RuntimeError('UV canoniques ambigus.')
            uv_by_vertex[vertex] = texcoords[uv_index]
        triangles.append([v for v, _ in corners])
if len(uv_by_vertex) != 468 or len(triangles) != 898:
    raise RuntimeError('Topologie canonique inattendue.')
landmarks = [(p['x'], p['y']) for p in registration['landmarks'][:468]]
grid = defaultdict(list)
grid_size = 64
for index, ids in enumerate(triangles):
    points = [landmarks[i] for i in ids]
    for y in range(math.floor(min(p[1] for p in points) * grid_size), math.floor(max(p[1] for p in points) * grid_size) + 1):
        for x in range(math.floor(min(p[0] for p in points) * grid_size), math.floor(max(p[0] for p in points) * grid_size) + 1):
            grid[x, y].append(index)


def to_canonical(point):
    for index in grid[math.floor(point[0] * grid_size), math.floor(point[1] * grid_size)]:
        ids = triangles[index]
        a, b, c = [landmarks[i] for i in ids]
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12:
            continue
        w0 = ((b[1] - c[1]) * (point[0] - c[0]) + (c[0] - b[0]) * (point[1] - c[1])) / den
        w1 = ((c[1] - a[1]) * (point[0] - c[0]) + (a[0] - c[0]) * (point[1] - c[1])) / den
        weights = [w0, w1, 1 - w0 - w1]
        if min(weights) >= -1e-6:
            return tuple(sum(uv_by_vertex[v][axis] * w for v, w in zip(ids, weights)) for axis in range(2))
    return None


regions = {
    'rightCheek': [117, 101, 205, 187, 147, 123],
    'leftCheek': [346, 330, 425, 411, 376, 352],
    'upperLip': [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191, 78],
    'lowerLip': [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78],
}
region_colours = {'rightCheek': (0.85, 0.015, 0.42, 1), 'leftCheek': (0.02, 0.7, 0.35, 1),
                  'upperLip': (0.85, 0.02, 0.015, 1), 'lowerLip': (0.025, 0.15, 0.85, 1)}
polygons = {name: [uv_by_vertex[i] for i in ids] for name, ids in regions.items()}


def region_at(point):
    for name, polygon in polygons.items():
        inside = False
        previous = polygon[-1]
        for current in polygon:
            if (current[1] > point[1]) != (previous[1] > point[1]) and point[0] < (previous[0] - current[0]) * (point[1] - current[1]) / (previous[1] - current[1]) + current[0]:
                inside = not inside
            previous = current
        if inside:
            return name
    return None


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
low, high = [Vector(p) for p in geometry['blender_world_bounds_m']]
centre = (low + high) * 0.5
scale = registration['camera']['orthoScale']
counts = Counter()
stats = []
for head in meshes:
    data = head.data
    native = data.uv_layers[0]
    native_before = b''.join(struct.pack('<ff', *p.uv) for p in native.data)
    canonical = data.uv_layers.new(name='MakeupCanonical')
    region_color = data.color_attributes.new(name='MakeupRegion', type='FLOAT_COLOR', domain='CORNER')
    data.color_attributes.active_color = region_color
    data.color_attributes.render_color_index = list(data.color_attributes).index(region_color)
    positions = [head.matrix_world @ v.co for v in data.vertices]
    bvh = BVHTree.FromPolygons(positions, [list(p.vertices) for p in data.polygons], all_triangles=True)
    mapped = {}
    for index, point in enumerate(positions):
        image_point = ((point.x - centre.x) / scale + 0.5, 0.5 - (point.z - centre.z) / scale)
        uv = to_canonical(image_point)
        if uv is None:
            counts['outside_landmark_mesh'] += 1
            continue
        hit, _, _, _ = bvh.ray_cast(Vector((point.x, centre.y - 1.1, point.z)), Vector((0, 1, 0)), 2.2)
        if hit is None or (hit - point).length > 0.0005:
            counts['occluded'] += 1
            continue
        mapped[index] = uv
    for face in data.polygons:
        material = data.materials[face.material_index]
        # Only native skin polygons may receive makeup, never eyes or teeth.
        valid = 'GrayTexture_Head' in material.name and all(i in mapped for i in face.vertices)
        if valid:
            counts['mapped_triangles'] += 1
        else:
            counts['unmapped_triangles'] += 1
        for loop_index in face.loop_indices:
            vertex = data.loops[loop_index].vertex_index
            uv = mapped[vertex] if valid else (-2, -2)
            canonical.data[loop_index].uv = uv
            region = region_at(uv) if valid else None
            region_color.data[loop_index].color = region_colours.get(region, (0.32, 0.32, 0.32, 1))
            if region:
                counts[region + '_corners'] += 1
    native_after = b''.join(struct.pack('<ff', *p.uv) for p in native.data)
    if native_before != native_after:
        raise RuntimeError('Le mapping a altéré les UV de peau.')
    stats.append({'mesh': head.name, 'uv0_sha256': hashlib.sha256(native_before).hexdigest(),
                  'uv0_unchanged': True, 'uv_layers': [uv.name for uv in data.uv_layers], 'mapped_vertices_candidate': len(mapped)})
    # A separate proof GLB uses region colours instead of pretending to have final skin.
    for slot in head.material_slots:
        source_name = slot.material.name
        surface_kind = 'skin' if 'GrayTexture_Head' in source_name else ('teeth' if 'Teeth' in source_name else 'eyes')
        material = bpy.data.materials.new('Canonical_regions_proof_' + surface_kind)
        material['makeupSurface'] = surface_kind
        material['nativeMaterial'] = source_name
        material.use_nodes = True
        material.use_backface_culling = True
        shader = material.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = 0.65
        colour = material.node_tree.nodes.new('ShaderNodeVertexColor')
        colour.layer_name = 'MakeupRegion'
        material.node_tree.links.new(colour.outputs['Color'], shader.inputs['Base Color'])
        slot.material = material
    head['canonicalMapping'] = 'experimental-single-frontal-view'
    head['canonicalUvLayer'] = 'MakeupCanonical'
    head['unmappedUv'] = [-2.0, -2.0]
if any(counts[name + '_corners'] == 0 for name in regions):
    raise RuntimeError('Une région de maquillage n’a aucun point mappé.')
bpy.ops.object.select_all(action='DESELECT')
for head in meshes:
    head.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
glb = output / 'MakeupNeutral_canonical_regions.glb'
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
    export_texcoords=True, export_normals=True, export_tangents=True, export_yup=True,
    export_animations=False, export_skins=False, export_extras=True,
    export_copyright='Epic MetaHuman geometry; Google MediaPipe canonical model / Apache-2.0; see source provenance')
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 8
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 768
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
def aim(obj):
    obj.rotation_euler = (centre - obj.location).to_track_quat('-Z', 'Y').to_euler()
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = scale
scene.camera = camera
bpy.ops.object.light_add(type='AREA')
key = bpy.context.object
key.data.energy = 12
key.data.shape = 'DISK'
key.data.size = 0.5
scene.world = bpy.data.worlds.new('Canonical proof neutral')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.12, 0.12, 0.12, 1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.5
previews = []
for name, angle in [('front', 0), ('three-quarter-left', 45), ('three-quarter-right', -45), ('back', 180)]:
    radians = math.radians(angle)
    camera.location = centre + Vector((math.sin(radians), -math.cos(radians), 0)) * 1.1
    aim(camera)
    key.location = camera.location + Vector((-0.25, 0, 0.4))
    aim(key)
    preview = output / (name + '.png')
    scene.render.filepath = str(preview)
    bpy.ops.render.render(write_still=True)
    previews.append(str(preview))
bpy.ops.wm.save_as_mainfile(filepath=str(output / 'canonical-proof.blend'))
report = {'completed_at': datetime.now(timezone.utc).isoformat(), 'saved': True,
    'method': 'single-view piecewise barycentric projection with 3D visibility', 'experimental': True,
    'source_glb': str(source), 'source_sha256': geometry['sha256'], 'glb': str(glb),
    'sha256': hashlib.sha256(glb.read_bytes()).hexdigest(), 'bytes': glb.stat().st_size,
    'meshes': stats, 'counts': dict(counts), 'unmapped_uv': [-2, -2],
    'visibility_tolerance_m': 0.0005, 'previews': previews, 'skin_textures': False,
    'studio_integrated': False, 'makeup_shader_tested': False,
    'limitations': ['Repères estimés sur un rendu frontal gris.', 'Pas de validation anatomique indépendante.', 'Bords et surfaces auto-occluses volontairement exclus.', 'Maquillage continu et matériaux réels à tester.']}
(root / 'pipeline/metahuman/canonical-mapping.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print('MAKEUP_CANONICAL_MAPPING=' + str(glb))
