"""Read the licensed reference OBJ in an isolated Blender process, without editing its source."""
from pathlib import Path
import json
import sys
import bpy

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
source = root / 'assets-source/reference/lps-head/original/head.OBJ'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=str(source))
meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
report = {
    'blender': bpy.app.version_string,
    'source': str(source),
    'objects': [{
        'name': obj.name,
        'vertices': len(obj.data.vertices),
        'polygons': len(obj.data.polygons),
        'triangles': sum(len(face.vertices) - 2 for face in obj.data.polygons),
        'uv_layers': [layer.name for layer in obj.data.uv_layers],
        'dimensions': list(obj.dimensions),
        'bounds': [list(v) for v in obj.bound_box],
        'materials': [slot.material.name if slot.material else None for slot in obj.material_slots],
    } for obj in meshes],
    'images': [{
        'name': img.name,
        'size': list(img.size),
        'path': img.filepath,
        'colour_space': img.colorspace_settings.name,
    } for img in bpy.data.images],
    'gltf_export_properties': list(bpy.ops.export_scene.gltf.get_rna_type().properties.keys()),
}
output = root / 'assets-source/reference/lps-head/blender-inspection.json'
output.write_text(json.dumps(report, indent=2) + '\n')
print('MAKEUP_AVATAR_INSPECTION=' + str(output))
