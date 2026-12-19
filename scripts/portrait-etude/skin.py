"""Blender --background : éclaircit et désature la peau de Vivian, sans y projeter la photo ni son maquillage."""
import json
from pathlib import Path
import bpy, numpy as np
root = Path(__file__).resolve().parents[2]
source = root / 'apps/web-studio/public/assets/avatars/vivian'
manifest = json.loads((source / 'manifest.json').read_text())
image = bpy.data.images.load(str(source / manifest['textures']['skinColor']['file']))
image.colorspace_settings.name = 'Non-Color'
w, h = image.size
px = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(px); px = px.reshape(h, w, 4)
rgb = px[..., :3] ** 2.2
luma = (rgb * [.2126, .7152, .0722]).sum(2, keepdims=True)
graded = (luma + (rgb - luma) * .9) * np.array([1.12, 1.10, 1.0])
px[..., :3] = np.clip(graded, 0, 1) ** (1 / 2.2)
out = bpy.data.images.new('etude', w, h, alpha=True, float_buffer=False)
out.colorspace_settings.name = 'Non-Color'
out.pixels.foreach_set(px.ravel())
path = root / 'output/etude/skin-color.png'
out.filepath_raw = str(path); out.file_format = 'PNG'; out.save()
(root / 'output/etude/textures.json').write_text(json.dumps({'skinColor': str(path)}))
print('Peau', path)
