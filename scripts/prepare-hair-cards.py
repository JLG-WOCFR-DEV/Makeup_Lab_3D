"""Export the installed Epic LOD0 cards in an isolated Blender process.

Linear compact atlas: Attribute.R coverage / G depth / B seed;
Tangent.RGB tangent-space fibre direction / A root-to-tip coordinate.
No Epic source asset, face UV or saved study is modified.
"""
from pathlib import Path
import hashlib
import json
import math
import sys
import bpy
import numpy as np
from mathutils import Vector

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
source = json.loads((root / 'pipeline/metahuman/hair-export.json').read_text())
profile = json.loads((root / 'apps/web-studio/src/hair-profile.json').read_text())
def scalp_point(theta, polar):
    u = ((theta + math.pi)/(2*math.pi) % 1) * profile['columns']
    v = max(0, min(profile['rows']-.00001, polar/profile['maxPolar']*profile['rows']))
    x, y = int(u), int(v)
    result = Vector((0, 0, 0))
    for dy in range(2):
        for dx in range(2):
            weight = (u-x if dx else 1-u+x) * (v-y if dy else 1-v+y)
            i = ((y+dy)*(profile['columns']+1)+x+dx)*3
            result += Vector(profile['points'][i:i+3])*weight
    return result
output = root / 'apps/web-studio/public/assets/avatars/makeup-neutral/hair'
output.mkdir(exist_ok=True)
manifest = {'version': 1, 'model': 'epic-hair-cards-v1', 'source': source['source'],
    'license': 'https://www.metahuman.com/license', 'atlasLayout': 'compact',
    'textureColorSpace': 'linear', 'uvConvention': 'gltf-flipY-false', 'styles': {}}
manifest['fit'] = {'avatar': profile['source'], 'sha256': profile['sha256'],
    'method': 'template-height-and-scalp-clearance-v1', 'clearanceMetres': .0015}
for style, record in source['styles'].items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for entry in record['meshes']:
        path = Path(entry['file'])
        assert hashlib.sha256(path.read_bytes()).hexdigest() == entry['sha256']
        bpy.ops.import_scene.fbx(filepath=str(path), use_anim=False)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    adjusted = 0
    maximum_clearance = 0
    height_offset = {'bob': .13, 'waves': -.008, 'bun': .15}[style]
    centre = Vector((0, 1.632, .021))
    for obj in meshes:
        inverse = obj.matrix_world.inverted()
        for vertex in obj.data.vertices:
            p = obj.matrix_world @ vertex.co
            point = Vector((p.x, p.z + height_offset, -p.y))
            delta = point - centre
            radius = delta.length
            polar = math.acos(max(-1, min(1, delta.y/radius)))
            if point.y > 1.60 and polar < 1.85:
                target = (scalp_point(math.atan2(delta.x, delta.z), polar)-centre).length + .0015
                clearance = min(.03, max(0, target-radius))
                if clearance:
                    point += delta.normalized()*clearance
                    adjusted += 1
                    maximum_clearance = max(maximum_clearance, clearance)
            vertex.co = inverse @ Vector((point.x, -point.z, point.y))
        obj.data.update()
    bpy.context.view_layer.update()
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    bounds = [[min(v[a] for v in corners) for a in range(3)], [max(v[a] for v in corners) for a in range(3)]]
    material = bpy.data.materials.new('Epic_Hair_Cards')
    material.use_nodes = True
    material['makeupSurface'] = 'hair'
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(material)
        for p in obj.data.polygons:
            p.material_index = 0
        obj.select_set(True)
    glb = output / (style + '.glb')
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True, export_normals=True, export_tangents=True,
        export_texcoords=True, export_skins=False, export_animations=False, export_extras=True,
        export_copyright='Epic Games MetaHuman; https://www.metahuman.com/license')
    files = {'geometry': glb.name}
    texture_stats = {}
    for entry in record['textures']:
        path = Path(entry['file'])
        assert hashlib.sha256(path.read_bytes()).hexdigest() == entry['sha256']
        role = 'attribute' if 'Attribute' in path.name else 'tangent'
        img = bpy.data.images.load(str(path), check_existing=False)
        img.colorspace_settings.name = 'Non-Color'
        original = list(img.size)
        size = 4096 if role == 'attribute' else 512
        img.scale(size, size)
        arr = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        pixels = arr.reshape(-1, 4)
        if role == 'attribute':
            # Offline fixture only: browser picking reads the same red channel
            # directly from PNG. Flip rows from Blender's bottom-up pixel buffer.
            mask = np.rint(pixels[:, 0].reshape(size, size)[::-1] * 255).astype(np.uint8)
            (root / 'assets-source/metahuman/hair-cards-20261024' / (style + '-coverage.r8')).write_bytes(mask.tobytes())
        texture_stats[role] = {'original': original, 'size': list(img.size),
            'min': pixels.min(axis=0).tolist(), 'max': pixels.max(axis=0).tolist(),
            'mean': pixels.mean(axis=0).tolist()}
        dest = output / (style + '-' + role + '.png')
        img.filepath_raw = str(dest)
        img.file_format = 'PNG'
        img.save()
        files[role] = dest.name
        bpy.data.images.remove(img)
    manifest['styles'][style] = {'sourceName': record['name'], **files,
        'fit': {'heightOffsetMetres': height_offset, 'verticesAdjusted': adjusted, 'maxClearanceMetres': maximum_clearance},
        'triangles': sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in meshes),
        'blenderBounds': bounds, 'textureStats': texture_stats,
        'files': {name: {'bytes': (output / name).stat().st_size,
                       'sha256': hashlib.sha256((output / name).read_bytes()).hexdigest()} for name in files.values()}}
    print('HAIR_STYLE', style, json.dumps(manifest['styles'][style]))
(output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
