"""Blender --background : éclaircit et désature les dents de Vivian pour la pose souriante d'étude."""
import json
from pathlib import Path
import bpy, numpy as np
root = Path(__file__).resolve().parents[2]
source = root / 'apps/web-studio/public/assets/avatars/vivian'
manifest = json.loads((source / 'manifest.json').read_text())
image = bpy.data.images.load(str(source / manifest['textures']['teethColor']['file']))
image.colorspace_settings.name = 'Non-Color'
w, h = image.size
px = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(px); px = px.reshape(h, w, 4)
rgb = px[..., :3] ** 2.2
luma = (rgb * [.2126, .7152, .0722]).sum(2, keepdims=True)
red = rgb[..., 0] - rgb[..., 2]
enamel = np.clip(1 - red / .28, 0, 1)[..., None]  # les gencives, plus rouges, ne sont presque pas touchées
white = np.clip((luma + (rgb - luma) * .25) * 1.8 * np.array([1., .99, .965]), 0, 1)
out_rgb = rgb + (white - rgb) * enamel
# Interstices : dans la bande des dents (haut de l'atlas), on comble la gencive visible entre deux dents par l'émail voisin.
band = np.zeros((h, 1), np.float32)
band[int(h * (1 - .34)):int(h * (1 - .045))] = 1
bright = np.clip(((out_rgb * [.2126, .7152, .0722]).sum(2) - .30) / .25, 0, 1) * enamel[..., 0]
def blur(a, r):
    c = np.cumsum(np.pad(a, [(0, 0), (r + 1, r)] + [(0, 0)] * (a.ndim - 2), mode='edge'), axis=1)
    return (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
radius = max(2, w // 160)
weight = blur(bright, radius)
fill = blur(out_rgb * bright[..., None], radius) / np.maximum(weight, 1e-4)[..., None]
gap = np.clip(weight * 2.2, 0, 1) * (1 - bright) * band
out_rgb = out_rgb + (fill - out_rgb) * gap[..., None]
px[..., :3] = np.clip(out_rgb, 0, 1) ** (1 / 2.2)
out = bpy.data.images.new('dents', w, h, alpha=True, float_buffer=False)
out.colorspace_settings.name = 'Non-Color'
out.pixels.foreach_set(px.ravel())
path = root / 'output/portraits/teeth-color.png'
out.filepath_raw = str(path); out.file_format = 'PNG'; out.save()
for person in ('sydney', 'scarlett'):
    target = root / 'output/portraits' / person / 'textures.json'
    data = json.loads(target.read_text()) if target.exists() else {}
    data['teethColor'] = str(path)
    target.write_text(json.dumps(data))
print('Dents', path)
