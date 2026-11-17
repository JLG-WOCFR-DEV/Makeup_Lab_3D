"""Sauts de couleur du maquillage, peau native soustraite, sans modifier les captures."""
import json
import math
from pathlib import Path
from PIL import Image

root = Path("output/skin-boundary-results")
report = {}
for mode in ("webgpu", "webgpu-cpu", "webgl"):
    clean = Image.open(root / f"{mode}-clean.png").convert("RGB")
    measured = {}
    for name in ("before", "pass-1", "pass-3"):
        image = Image.open(root / f"{mode}-{name}.png").convert("RGB")
        values = []
        for x in range(285, 515):
            jump = 0
            for y in range(245, 307):
                a, b = image.getpixel((x, y)), image.getpixel((x, y + 1))
                c, d = clean.getpixel((x, y)), clean.getpixel((x, y + 1))
                jump = max(jump, math.sqrt(sum(((b[k] - d[k]) - (a[k] - c[k])) ** 2 for k in range(3)) / 3))
            values.append(jump)
        measured[name] = {
            "meanMaxRowJump8bit": sum(values) / len(values),
            "p95MaxRowJump8bit": sorted(values)[int(.95 * len(values))],
        }
    report[mode] = measured
(root / "edge-measures.json").write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
