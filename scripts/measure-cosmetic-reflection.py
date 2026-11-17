"""Compare la réponse v17/v18 à champs identiques, sans modifier les images."""
from PIL import Image
from pathlib import Path
import json

root = Path("output/cosmetic-surface-results")
result = {}
for mode in ("webgpu", "webgpu-cpu", "webgl"):
    old = Image.open(root / f"{mode}-v17.png").convert("RGB")
    new = Image.open(root / f"{mode}-v18.png").convert("RGB")
    old_luma, new_luma, delta = [], [], []
    for x0, x1 in [(170, 290), (510, 630)]:
        for y in range(390, 433):
            for x in range(x0, x1):
                a, b = old.getpixel((x, y)), new.getpixel((x, y))
                old_luma.append(sum(c*w for c, w in zip(a, [.2126, .7152, .0722])))
                new_luma.append(sum(c*w for c, w in zip(b, [.2126, .7152, .0722])))
                delta.append(max(abs(c-d) for c, d in zip(a, b)))
    result[mode] = {
        "meanLuminanceV17": sum(old_luma)/len(old_luma),
        "meanLuminanceV18": sum(new_luma)/len(new_luma),
        "maxChannelDifference": max(delta), "pixelsChanged": sum(v > 0 for v in delta), "pixels": len(delta),
    }
(root / "reflection-measures.json").write_text(json.dumps(result, indent=2))
print(json.dumps(result, indent=2))
