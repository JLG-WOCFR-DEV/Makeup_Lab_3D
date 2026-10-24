from pathlib import Path
import json
import sys
import bpy
import numpy as np

root = Path(sys.argv[sys.argv.index('--')+1])
record = json.loads((root/'pipeline/metahuman/hair-export.json').read_text())
for style, entry in record['styles'].items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for mesh in entry['meshes']:
        bpy.ops.import_scene.fbx(filepath=mesh['file'], use_anim=False)
    image = bpy.data.images.load(entry['textures'][1]['file'])
    image.colorspace_settings.name = 'Non-Color'
    pixels = np.array(image.pixels[:]).reshape(image.size[1], image.size[0], 4)
    roots = []
    for obj in list(bpy.context.scene.objects):
        if obj.type != 'MESH': continue
        coords = np.array([(obj.matrix_world @ v.co)[:] for v in obj.data.vertices])
        values = [[] for _ in coords]
        for loop in obj.data.loops:
            uv = obj.data.uv_layers[0].data[loop.index].uv
            x, y = min(511, max(0, int(uv.x*512))), min(511, max(0, int(uv.y*512)))
            values[loop.vertex_index].append(pixels[511-y,x,3])
        root_u = np.array([np.mean(v) if v else 1 for v in values])
        roots.extend(coords[(root_u < .08) & (root_u > .002)])
        print(style, obj.name, 'UVs', [l.name for l in obj.data.uv_layers], 'rootU', np.quantile(root_u,[0,.1,.5,.9,1]).tolist())
    print(style,'ROOTS',len(roots),'quantilesXYZ',np.quantile(roots,[0,.05,.25,.5,.75,.95,1],axis=0).tolist())
