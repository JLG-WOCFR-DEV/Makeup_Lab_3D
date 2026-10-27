"""Give a preset face the canonical UV1 of MakeupNeutral, corner by corner.

Blender --background --factory-startup --python-exit-code 1 --python transfer-canonical-mapping.py -- <root> <Name>

Every MetaHuman head shares one topology and one native UV0. The transfer is only
allowed when the polygon count, material slots and the set of UV0 points are identical
to the mapped MakeupNeutral; corners are paired by slot and UV0, so a look lands on the
same anatomical points of every face.
UV0 is never modified. The mapping stays the experimental frontal one of MakeupNeutral.
"""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import struct
import sys
import bpy
import numpy as np

arguments = sys.argv[sys.argv.index('--') + 1:]
root, name = Path(arguments[0]).resolve(), arguments[1]
if not name.isidentifier() or name == 'MakeupNeutral':
    raise RuntimeError('Nom de visage preset attendu.')
reports = root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman/faces' / name
mapping = json.loads((root / 'pipeline/metahuman/canonical-mapping.json').read_text())
geometry = json.loads((reports / 'glb-geometry.json').read_text())
proof = Path(mapping['glb']).parent / 'canonical-proof.blend'
source = Path(geometry['glb'])
if not source.is_relative_to(sources) or hashlib.sha256(source.read_bytes()).hexdigest() != geometry['sha256']:
    raise RuntimeError('Géométrie du visage absente ou modifiée.')


def uv_bytes(layer):
    return b''.join(struct.pack('<ff', *p.uv) for p in layer.data)


bpy.ops.wm.open_mainfile(filepath=str(proof))
neutral = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if len(neutral) != 1 or 'MakeupCanonical' not in neutral[0].data.uv_layers:
    raise RuntimeError('Projection canonique de MakeupNeutral introuvable.')
reference = neutral[0]
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.import_scene.gltf(filepath=str(source))
faces = [o for o in bpy.context.selected_objects if o.type == 'MESH']
if len(faces) != 1:
    raise RuntimeError('Un seul maillage de visage attendu.')
head, a, b = faces[0], reference.data, faces[0].data
checks = {
    'loops': (len(a.loops), len(b.loops)),
    'polygons': (len(a.polygons), len(b.polygons)),
    'material_slots': (len(a.materials), len(b.materials)),
}
for key, (left, right) in checks.items():
    if left != right:
        raise RuntimeError(f'Topologie différente ({key} : {left} / {right}) ; aucun transfert.')
# glTF import may split a few vertices along normal seams: corners, not vertices, must match.
if [p.loop_total for p in a.polygons] != [p.loop_total for p in b.polygons] or [p.material_index for p in a.polygons] != [p.material_index for p in b.polygons]:
    raise RuntimeError('Polygones ou matériaux différents ; aucun transfert.')
native = uv_bytes(b.uv_layers[0])
# Corners are matched by slot and UV0, never by index: glTF export may order or triangulate
# the same quads differently. One UV0 point is one skin vertex, mapped or not; as in
# map-metahuman-canonical.py, a polygon is mapped only if all its vertices are.
ref_uv, face_uv = a.uv_layers[0].data, b.uv_layers[0].data
canonical_ref = a.uv_layers['MakeupCanonical'].data
ref_slot = [0] * len(a.loops)
for polygon in a.polygons:
    for loop in polygon.loop_indices:
        ref_slot[loop] = polygon.material_index
by_uv = {}
for loop, value in enumerate(ref_uv):
    by_uv.setdefault((ref_slot[loop], *value.uv), []).append(loop)
face_keys = {(polygon.material_index, *face_uv[loop].uv) for polygon in b.polygons for loop in polygon.loop_indices}
if face_keys != set(by_uv):
    raise RuntimeError(f'UV0 différent de MakeupNeutral ({len(face_keys ^ set(by_uv))} points) ; aucun transfert.')
reference_of = list(range(len(b.loops)))
unmapped = set()  # face corners of polygons left outside the atlas
for polygon in b.polygons:
    loops = list(polygon.loop_indices)
    chosen = []
    for loop in loops:
        candidates = by_uv[(polygon.material_index, *face_uv[loop].uv)]
        mapped = {tuple(canonical_ref[c].uv): c for c in candidates if tuple(canonical_ref[c].uv) != (-2.0, -2.0)}
        if len(mapped) > 1:
            raise RuntimeError('Point UV0 ambigu ; aucun transfert.')
        chosen.append(next(iter(mapped.values())) if mapped else candidates[0])
    inside = all(tuple(canonical_ref[c].uv) != (-2.0, -2.0) for c in chosen)
    for loop, reference_loop in zip(loops, chosen):
        if inside:
            reference_of[loop] = reference_loop
        else:
            unmapped.add(loop)
for index, slot in enumerate(reference.material_slots):
    kind = slot.material['makeupSurface']
    target = b.materials[index].name
    if (kind == 'skin') != ('Head' in target) or (kind == 'teeth') != ('Teeth' in target):
        raise RuntimeError(f'Surface {index} incompatible : {kind} / {target}.')
# Corners whose UV0 differs from the reference corner at the same index (other order or diagonal).
differing = sum(tuple(face_uv[l].uv) != tuple(ref_uv[l].uv) for l in range(len(b.loops)))
canonical = b.uv_layers.new(name='MakeupCanonical')
region = b.color_attributes.new(name='MakeupRegion', type='FLOAT_COLOR', domain='CORNER')
for loop, reference_loop in enumerate(reference_of):
    outside = loop in unmapped
    canonical.data[loop].uv = (-2, -2) if outside else canonical_ref[reference_loop].uv
    region.data[loop].color = (0.32, 0.32, 0.32, 1) if outside else a.color_attributes['MakeupRegion'].data[reference_loop].color
b.color_attributes.active_color = region
b.color_attributes.render_color_index = list(b.color_attributes).index(region)
for index, slot in enumerate(reference.material_slots):
    b.materials[index] = slot.material
if uv_bytes(b.uv_layers[0]) != native:
    raise RuntimeError('Le transfert a altéré les UV de peau.')
positions = lambda obj, loops: np.array([obj.matrix_world @ obj.data.vertices[obj.data.loops[l].vertex_index].co for l in loops])
offset = np.linalg.norm(positions(head, range(len(b.loops))) - positions(reference, reference_of), axis=1)
head.name = name + '_Static'
head['canonicalMapping'] = 'experimental-single-frontal-view, transferred from MakeupNeutral'
head['canonicalUvLayer'] = 'MakeupCanonical'
head['unmappedUv'] = [-2.0, -2.0]
bpy.data.objects.remove(reference, do_unlink=True)
for obj in list(bpy.context.scene.objects):
    if obj is not head:
        bpy.data.objects.remove(obj, do_unlink=True)
output = sources / ('canonical-' + datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S'))
output.mkdir(exist_ok=False)
bpy.ops.object.select_all(action='DESELECT')
head.select_set(True)
bpy.context.view_layer.objects.active = head
glb = output / (name + '_canonical_regions.glb')
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
    export_texcoords=True, export_normals=True, export_tangents=True, export_yup=True,
    export_animations=False, export_skins=False, export_extras=True,
    export_copyright='Epic MetaHuman geometry; Google MediaPipe canonical model / Apache-2.0; see source provenance')
report = {'completed_at': datetime.now(timezone.utc).isoformat(), 'saved': True,
    'method': 'corner-transfer-from-MakeupNeutral', 'experimental': True,
    'reference_glb': mapping['glb'], 'reference_sha256': mapping['sha256'],
    'source_glb': str(source), 'source_sha256': geometry['sha256'],
    'glb': str(glb), 'sha256': hashlib.sha256(glb.read_bytes()).hexdigest(), 'bytes': glb.stat().st_size,
    'topology': {key: left for key, (left, _) in checks.items()},
    'vertices': {'reference': len(a.vertices), 'face': len(b.vertices)},
    'uv0_sha256': hashlib.sha256(native).hexdigest(), 'corners_ordered_unlike_reference': differing, 'corners_left_unmapped': len(unmapped), 'reference_corners_unmapped': sum(tuple(v.uv) == (-2.0, -2.0) for v in canonical_ref),
    'corner_offset_from_reference_m': {'mean': float(offset.mean()), 'p95': float(np.quantile(offset, .95)), 'max': float(offset.max())},
    'limitations': ['Projection frontale de MakeupNeutral, non validée anatomiquement sur ce visage.']}
(reports / 'canonical-mapping.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print('MAKEUP_CANONICAL_TRANSFER=' + str(glb))
