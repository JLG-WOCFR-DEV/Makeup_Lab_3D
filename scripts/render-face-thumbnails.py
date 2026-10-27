"""Offline gallery thumbnails of the MetaHuman faces, in an isolated Blender process.

Blender --background --factory-startup --python-exit-code 1 --python render-face-thumbnails.py
    -- <root> <face-id> [face-id ...]

Each face GLB with its own Epic colour textures, no hair, one fixed 3/4 camera aimed at
its own head. Illustrations only: the studio materials are not reproduced.
Additive: an existing thumbnail is never overwritten.
"""
from pathlib import Path
import hashlib
import json
import math
import sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
root = Path(args[0]).resolve()
SIZE = 192


def node(tree, kind):
    return next(n for n in tree.nodes if n.type == kind)


for face in args[1:]:
    directory = root / 'apps/web-studio/public/assets/avatars' / face
    path = directory / 'thumb.webp'
    if path.exists():
        print('FACE_THUMB_SKIPPED', face)
        continue
    manifest = json.loads((directory / 'manifest.json').read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    try:
        s.render.engine = 'BLENDER_EEVEE'
    except TypeError:
        s.render.engine = 'CYCLES'
    if s.render.engine == 'CYCLES':
        s.cycles.samples = 48
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'WEBP'
    s.render.image_settings.quality = 88
    s.render.image_settings.color_mode = 'RGBA'
    world = bpy.data.worlds.new('Studio')
    world.use_nodes = True
    node(world.node_tree, 'BACKGROUND').inputs['Color'].default_value = (.55, .55, .55, 1)
    s.world = world
    bpy.ops.import_scene.gltf(filepath=str(directory / manifest['geometry']))
    colours = {surface: bpy.data.images.load(str(directory / manifest['textures'][role]['file']))
               for surface, role in [('skin', 'skinColor'), ('eyes', 'eyeColor'), ('teeth', 'teethColor')]}
    top = None
    for obj in [o for o in s.objects if o.type == 'MESH']:
        for slot in obj.material_slots:
            m = slot.material
            if m is None or m.get('makeupSurface') not in colours:
                continue
            m.use_nodes = True
            tex = m.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = colours[m['makeupSurface']]
            bsdf = node(m.node_tree, 'BSDF_PRINCIPLED')
            m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
            bsdf.inputs['Roughness'].default_value = .55
        points = [obj.matrix_world @ v.co for v in obj.data.vertices]
        highest = max(points, key=lambda p: p.z)
        top = highest if top is None or highest.z > top.z else top
    key = bpy.data.objects.new('Key', bpy.data.lights.new('Key', 'SUN'))
    key.data.energy = 3.2
    key.rotation_euler = (math.radians(55), 0, math.radians(35))
    s.collection.objects.link(key)
    fill = bpy.data.objects.new('Fill', bpy.data.lights.new('Fill', 'SUN'))
    fill.data.energy = 1.1
    fill.rotation_euler = (math.radians(70), 0, math.radians(-120))
    s.collection.objects.link(fill)
    camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = .30
    # Blender Z-up; the face looks towards -Y. Aim below the crown, at the eyes.
    target = Vector((top.x, top.y - .01, top.z - .12))
    azimuth = math.radians(22)
    camera.location = target + Vector((math.sin(azimuth), -math.cos(azimuth), .08)).normalized() * 2
    camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(camera)
    s.camera = camera
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    data = path.read_bytes()
    manifest = json.loads((directory / 'manifest.json').read_text())
    manifest['thumbnail'] = {'file': path.name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                             'size': SIZE, 'renderer': s.render.engine}
    (directory / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print('FACE_THUMB', face, json.dumps(manifest['thumbnail']))
