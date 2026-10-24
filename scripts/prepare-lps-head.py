"""Build a web reference from the licensed scan in a separate Blender process.

The result has native skin UVs and PBR textures; canonical makeup mapping is not yet present.
Run with Blender --background --factory-startup --python this-file -- project-root.
"""
from pathlib import Path
import json
import math
import sys
import bpy
from mathutils import Vector

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
source = root / 'assets-source/reference/lps-head/original'
output = root / 'assets-source/reference/lps-head/derived'
output.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=str(source / 'head.OBJ'), forward_axis='NEGATIVE_Z', up_axis='Y')
head = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH')
head.name = 'LPS_Head_Reference'
for face in head.data.polygons:
    face.use_smooth = True
triangulate = head.modifiers.new('Web triangles', 'TRIANGULATE')
head['source'] = 'Lee Perry-Smith / Infinite-Realities; McGuire Computer Graphics Archive'
head['license'] = 'CC-BY-3.0'
head['canonicalMapping'] = 'absent'

material = bpy.data.materials.new('LPS_skin_reference_PBR')
material.use_nodes = True
material.use_backface_culling = True
head.data.materials.clear()
head.data.materials.append(material)
nodes = material.node_tree.nodes
links = material.node_tree.links
shader = nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value = 0.56
shader.inputs['Metallic'].default_value = 0
shader.inputs['Specular IOR Level'].default_value = 0.28
colour = nodes.new('ShaderNodeTexImage')
colour.image = bpy.data.images.load(str(source / 'lambertian.jpg'), check_existing=True)
colour.image.colorspace_settings.name = 'sRGB'
links.new(colour.outputs['Color'], shader.inputs['Base Color'])
height = nodes.new('ShaderNodeTexImage')
height.image = bpy.data.images.load(str(source / 'bump-lowRes.png'), check_existing=True)
height.image.colorspace_settings.name = 'Non-Color'
bump = nodes.new('ShaderNodeBump')
bump.inputs['Distance'].default_value = 0.001
links.new(height.outputs['Color'], bump.inputs['Height'])
links.new(bump.outputs['Normal'], shader.inputs['Normal'])

# Bake the OBJ height map to a tangent-space normal map supported by glTF.
normal_image = bpy.data.images.new('LPS_normal_tangent', width=2048, height=2048, alpha=False)
normal_image.colorspace_settings.name = 'Non-Color'
bake_target = nodes.new('ShaderNodeTexImage')
bake_target.image = normal_image
nodes.active = bake_target
bpy.context.view_layer.objects.active = head
head.select_set(True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 1
scene.render.bake.margin = 16
bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', use_clear=True)
normal_image.filepath_raw = str(output / 'normal-tangent.png')
normal_image.file_format = 'PNG'
normal_image.save()
normal_map = nodes.new('ShaderNodeNormalMap')
links.new(bake_target.outputs['Color'], normal_map.inputs['Color'])
links.new(normal_map.outputs['Normal'], shader.inputs['Normal'])

bpy.ops.export_scene.gltf(
    filepath=str(output / 'lps-head-reference.glb'), export_format='GLB',
    use_selection=True, export_apply=True, export_yup=True,
    export_texcoords=True, export_normals=True, export_tangents=True,
    export_animations=False, export_extras=True,
    export_copyright='Lee Perry-Smith / Infinite-Realities, CC BY 3.0; distribution Morgan McGuire and Guedis Cardenas',
)

def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

bpy.ops.object.camera_add(location=(0.025, -1.2, -0.07))
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 0.49
aim(camera, (0.005, 0, -0.085))
scene.camera = camera
for name, location, energy, size in [
    ('Softbox key', (-0.5, -0.6, 0.5), 10, 0.55),
    ('Softbox fill', (0.45, -0.35, 0.12), 3, 0.45),
    ('Rim', (0.2, 0.35, 0.35), 5, 0.3),
]:
    bpy.ops.object.light_add(type='AREA', location=location)
    lamp = bpy.context.object
    lamp.name = name
    lamp.data.energy = energy
    lamp.data.shape = 'DISK'
    lamp.data.size = size
    aim(lamp, (0, 0, -0.07))
scene.world = bpy.data.worlds.new('Neutral studio')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.08, 0.08, 1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.3
scene.render.resolution_x = 768
scene.render.resolution_y = 768
scene.render.resolution_percentage = 100
scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = str(output / 'blender-reference.png')
bpy.ops.wm.save_as_mainfile(filepath=str(output / 'reference.blend'))
bpy.ops.render.render(write_still=True)
report = {
    'blender': bpy.app.version_string,
    'source_license': 'CC-BY-3.0',
    'source_uv_preserved': True,
    'canonical_mapping': False,
    'source_up_axis': 'Y',
    'gltf_up_axis': 'Y',
    'normal_bake': {'resolution': 2048, 'space': 'tangent', 'height_distance': 0.001},
    'material': {'roughness': 0.56, 'metallic': 0, 'specular_ior_level': 0.28, 'calibrated': False},
    'glb': str(output / 'lps-head-reference.glb'),
    'preview': str(output / 'blender-reference.png'),
    'limitations': ['yeux fermés', 'pas de rig', 'pas de mapping canonique', 'matériau PBR approximatif, sans SSS'],
}
(output / 'preparation.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print('MAKEUP_AVATAR_PREPARED=' + str(output))
