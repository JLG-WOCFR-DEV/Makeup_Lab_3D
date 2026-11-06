"""Offline gallery thumbnails of the fitted hair cards, in an isolated Blender process.

Blender --background --factory-startup --python-exit-code 1 --python render-hair-thumbnails.py
    -- <root> [style ...]

Neutral clay head (MakeupNeutral GLB, skin colour texture) and the same fitted GLB and
coverage atlas as the studio, one fixed 3/4 camera. Illustrations only: the studio
material is not reproduced. Additive: an existing thumbnail is never overwritten.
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
only = set(args[1:])
avatar = root / 'apps/web-studio/public/assets/avatars/makeup-neutral'
hair = avatar / 'hair'
head_manifest = json.loads((avatar / 'manifest.json').read_text())
manifest = json.loads((hair / 'manifest.json').read_text())
SIZE = 192
HAIR_COLOUR = (.066, .030, .018, 1)  # #493025 in linear, the studio's base tone.

def node(tree, kind):
    return next(n for n in tree.nodes if n.type == kind)

def scene():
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
    bpy.ops.import_scene.gltf(filepath=str(avatar / head_manifest['geometry']))
    colours = {surface: bpy.data.images.load(str(avatar / head_manifest['textures'][role]['file']))
               for surface, role in [('skin', 'skinColor'), ('eyes', 'eyeColor'), ('teeth', 'teethColor')]}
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
    camera.data.ortho_scale = .40
    # Blender Z-up: glTF (x, y, z) is (x, -z, y). 3/4 view from the avatar's right.
    target = Vector((0, -.01, 1.60))
    azimuth = math.radians(28)
    camera.location = target + Vector((math.sin(azimuth), -math.cos(azimuth), .12)).normalized() * 2
    camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(camera)
    s.camera = camera
    return s

def add_hair(entry):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(hair / entry['geometry']))
    image = bpy.data.images.load(str(hair / entry['attribute']))
    image.colorspace_settings.name = 'Non-Color'
    material = bpy.data.materials.new('Hair')
    material.use_nodes = True
    tree = material.node_tree
    bsdf = node(tree, 'BSDF_PRINCIPLED')
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    split = tree.nodes.new('ShaderNodeSeparateColor')
    tree.links.new(tex.outputs['Color'], split.inputs['Color'])
    tree.links.new(split.outputs[0], bsdf.inputs['Alpha'])
    bsdf.inputs['Base Color'].default_value = HAIR_COLOUR
    bsdf.inputs['Roughness'].default_value = .5
    if hasattr(material, 'surface_render_method'):
        material.surface_render_method = 'DITHERED'
    for obj in set(bpy.data.objects) - before:
        if obj.type == 'MESH':
            obj.data.materials.clear()
            obj.data.materials.append(material)

thumbnails = {}
for style, entry in [('none', None), *manifest['styles'].items()]:
    if only and style not in only:
        continue
    path = hair / f'thumb-{style}.webp'
    if path.exists():
        print('HAIR_THUMB_SKIPPED', style)
        continue
    s = scene()
    if style == 'long-side-waves':
        # Cette coupe doit montrer ses longueurs dans la galerie.
        offset = s.camera.location - Vector((0, -.01, 1.60))
        target = Vector((0, -.01, 1.48))
        s.camera.location = target + offset
        s.camera.rotation_euler = (target - s.camera.location).to_track_quat('-Z', 'Y').to_euler()
        s.camera.data.ortho_scale = .63
    if entry:
        add_hair(entry)
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    data = path.read_bytes()
    thumbnails[style] = {'file': path.name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                         'size': SIZE, 'renderer': s.render.engine}
    print('HAIR_THUMB', style, json.dumps(thumbnails[style]))
if thumbnails:
    # Re-read: thumbnails sit beside the styles, whose entries are left untouched.
    current = json.loads((hair / 'manifest.json').read_text())
    current.setdefault('thumbnails', {}).update(thumbnails)
    (hair / 'manifest.json').write_text(json.dumps(current, indent=2) + '\n')
