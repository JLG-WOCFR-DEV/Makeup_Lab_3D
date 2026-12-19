"""Blender --background : écart moyen et part de pixels qui changent entre deux séries de rendus bruts."""
import sys
from pathlib import Path
import bpy, numpy as np
folder = Path(__file__).resolve().parents[2] / 'output/portraits/captures'
def read(path):
    image = bpy.data.images.load(str(path)); image.colorspace_settings.name = 'Non-Color'
    w, h = image.size; px = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[..., :3]
for a in sorted(folder.glob(sys.argv[-2] + '-*-raw.png')):
    d = np.abs(read(a) - read(folder / a.name.replace(sys.argv[-2], sys.argv[-1]))).max(2) * 255
    print(a.name, 'écart moyen', round(float(d.mean()), 2), '/255 ; pixels > 8/255 :', round(float((d > 8).mean()) * 100, 2), '% ; max', round(float(d.max())))
