"""lid-fold-v1 : éclat de la paupière supérieure une fois dépliée, six visages sur neuf.

La texture de peau est prise yeux ouverts : le pli y est peint sombre, et cette bande reste au milieu de la paupière
quand l'œil se ferme. Ce script mesure la peau fermée, vue de face, du bord des cils vers l'arcade, puis calcule pour
chaque sommet l'éclaircissement qui la raccorde à l'arcade. Écrit `lid-fold.json` à côté du mouvement du visage,
sauf pour les visages de LEFT_OUT.

Sources lues : géométrie, `face-motion` et couleur de peau. Aucune n'est modifiée, aucune image n'est écrite.
  uv run --no-project --with numpy --with pillow python scripts/prepare-lid-fold.py [visage…]
  … --check : ne rien écrire, refaire le calcul et le comparer aux fichiers.
Relancer après un nouvel export de visage. Changer une constante demande un nouveau modèle.
"""
import glob
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

MODEL = "lid-fold-v1"
ROOT = "apps/web-studio/public/assets/avatars"
SCALE = 0.75  # éclaircissement le plus fort, codé 255
TONE = 0.5  # paupière à mi-chemin entre son éclat propre et celui de l'arcade
# Sans fichier, ces visages gardent leur paupière d'origine. La couleur y est bien dépliée, mais à l'écran le creux
# s'aggrave (zuri 0,23 → 0,37 ; vivian 0,05 → 0,10) ou ne gagne rien (asha 0,14 → 0,14) : il vient de la lumière sur la forme du modèle, qu'aucun
# éclaircissement de la couleur ne corrige. Mesuré par scripts/lid-fold-drive.mjs.
LEFT_OUT = ("asha", "vivian", "zuri")
TYPES = {5126: "<f4", 5125: "<u4", 5123: "<u2"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def smooth(a, b, x):
    t = np.clip((np.asarray(x) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def read_glb(path):
    data = open(path, "rb").read()
    size = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20 : 20 + size]), data[28 + size :]


def accessor(doc, data, index):
    entry = doc["accessors"][index]
    view = doc["bufferViews"][entry["bufferView"]]
    start, n = view.get("byteOffset", 0) + entry.get("byteOffset", 0), WIDTH[entry["type"]]
    kind, stride = np.dtype(TYPES[entry["componentType"]]), view.get("byteStride")
    if stride and stride != kind.itemsize * n:
        return np.stack([np.frombuffer(data, kind, n, start + i * stride) for i in range(entry["count"])])
    return np.frombuffer(data, kind, entry["count"] * n, start).reshape(-1, n)


def load(folder):
    motion = json.load(open(f"{folder}/face-motion.json"))
    manifest = json.load(open(f"{folder}/manifest.json"))
    assert motion["geometrySha256"] == manifest["sha256"], folder
    deltas = open(f"{folder}/{motion['file']}", "rb").read()
    doc, data = read_glb(f"{folder}/{manifest['geometry']}")
    skin = next(s for s in motion["surfaces"] if s["id"] == "skin")
    primitive = next(
        p
        for mesh in doc["meshes"]
        for p in mesh["primitives"]
        if doc["accessors"][p["attributes"]["POSITION"]]["count"] == skin["vertices"]
    )
    at = primitive["attributes"]
    position, normal, uv = (accessor(doc, data, at[k]).astype(np.float64) for k in ("POSITION", "NORMAL", "TEXCOORD_0"))
    faces = accessor(doc, data, primitive["indices"]).astype(np.int64).reshape(-1, 3)
    color = manifest["textures"]["skinColor"]
    image = Image.open(f"{folder}/{color['file']}").convert("RGB").resize((2048, 2048), Image.BOX)
    light = (np.asarray(image, np.float64) / 255) ** 2.2 @ [0.2126, 0.7152, 0.0722]

    def channel(name):
        entry = next(c for c in skin["channels"] if c["channel"] == name)
        ids = np.frombuffer(deltas, "<u4", entry["count"], entry["indices"])
        raw = np.frombuffer(deltas, "<i2", entry["count"] * 6, entry["deltas"]).reshape(-1, 6)
        move, turn = np.zeros_like(position), np.zeros_like(position)
        move[ids], turn[ids] = raw[:, :3] * entry["positionScale"] / 32767, raw[:, 3:] * entry["normalScale"] / 32767
        return move, turn

    return dict(manifest=manifest, color=color["sha256"], position=position, normal=normal, uv=uv, faces=faces, light=light, channel=channel)


def lid(face, side):
    """Gain par sommet d'une paupière supérieure, et sa mesure avant et après."""
    position, faces, light = face["position"], face["faces"], face["light"]
    (open_, open_n), (shut, shut_n) = face["channel"](f"blink{side}Open"), face["channel"](f"blink{side}Closed")
    closed, normal = position + open_ + shut, face["normal"] + open_n + shut_n
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    fall = (open_ + shut)[:, 1]
    reach = np.maximum(np.linalg.norm(open_, axis=1), np.linalg.norm(shut, axis=1))
    block = smooth(0.12, 0.55, reach)  # masque de face-motion-v1, pour comparer
    front = np.where((fall < -0.45) & (normal[:, 2] > 0.3))[0]
    left, right = closed[front, 0].min() - 0.3, closed[front, 0].max() + 0.3
    corner = closed[faces]
    near = (
        (corner[:, :, 0].max(1) > left - 0.1)
        & (corner[:, :, 0].min(1) < right + 0.1)
        & (corner[:, :, 1].min(1) < closed[front, 1].max() + 3)
        & (corner[:, :, 1].max(1) > closed[front, 1].min() - 1)
    )
    faces = faces[near]
    a, b, c = (closed[faces[:, k]] for k in range(3))
    area = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    area = np.where(np.abs(area) < 1e-12, np.nan, area)
    seen = []  # hauteur (mm), x, y, z, éclat, triangle, poids
    for x in np.arange(left, right, 0.06):
        column = closed[front][np.abs(closed[front, 0] - x) < 0.3]
        if not len(column):
            continue
        for height in np.arange(0, 20, 0.6):
            y = column[:, 1].min() + height / 10
            u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / area
            v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / area
            hit = np.where((u >= 0) & (v >= 0) & (u + v <= 1))[0]
            if not len(hit):
                continue
            z = u[hit] * a[hit, 2] + v[hit] * b[hit, 2] + (1 - u[hit] - v[hit]) * c[hit, 2]
            best = hit[z.argmax()]
            weights = np.array([u[best], v[best], 1 - u[best] - v[best]])
            at = (weights[:, None] * face["uv"][faces[best]]).sum(0) % 1 * 2047
            seen.append((height, x, y, z.max(), light[int(at[1]), int(at[0])], best, *weights))
    seen = np.array(seen)
    height, x, tone = seen[:, 0], seen[:, 1], np.log(seen[:, 4])
    columns = np.unique(x)

    def reference(low, high):
        band = (height >= low) & (height <= high)
        picks = [band & (np.abs(x - at) < 0.45) for at in columns]
        values = np.array([np.median(tone[k]) if k.sum() > 3 else np.nan for k in picks])
        values[np.isnan(values)] = np.nanmedian(values)
        return np.convolve(np.pad(values, 4, mode="edge"), np.ones(9) / 9, "valid")

    arch, plate = reference(14, 18), reference(1.5, 5)
    gain = np.zeros(len(position))
    for i in np.where((fall < -0.05) & (normal[:, 2] > -0.1) & (closed[:, 0] > left) & (closed[:, 0] < right))[0]:
        gap = np.linalg.norm(seen[:, 1:4] - closed[i], axis=1)
        k = gap < 0.16
        if k.sum() < 2:
            continue
        weights = np.exp(-((gap[k] / 0.08) ** 2))
        weights /= weights.sum()
        own, up = (tone[k] * weights).sum(), (height[k] * weights).sum()
        far, low = np.interp(closed[i, 0], columns, arch), np.interp(closed[i, 0], columns, plate)
        start = (1 - TONE) * low + TONE * far
        wanted = start + (far - start) * smooth(4, 14, up)
        # Le bord des cils garde son ombre ; ce qui ne descend pas garde sa couleur.
        gain[i] = np.clip(np.exp(wanted - own) - 1, 0, SCALE) * smooth(-0.3, 2, up) * smooth(0.05, 0.15, -fall[i])
    edges = np.concatenate([face["faces"][:, p] for p in ([0, 1], [1, 2], [2, 0])])
    edges = edges[(gain[edges] > 0).any(1)]
    for _ in range(2):
        total, count = gain.copy(), np.ones(len(gain))
        for p, q in ((0, 1), (1, 0)):
            np.add.at(total, edges[:, p], gain[edges[:, q]])
            np.add.at(count, edges[:, p], 1)
        gain = np.where(gain > 0, total / count, 0)

    owner = faces[seen[:, 5].astype(int)]
    across = lambda values: (seen[:, 6:9] * values[owner]).sum(1)
    middle, native = (x > left + 0.7) & (x < right - 0.7), np.exp(tone - np.interp(x, columns, arch))

    def hollow(values):
        rows = np.arange(0, 18, 1.2)
        p = [values[middle & (height >= h) & (height < h + 1.2)].mean() for h in rows]
        return max(0, max(min(max(p[: i + 1]), max(p[i:])) - p[i] for i in range(1, len(p))))

    return gain, hollow(native * (1 + 0.42 * across(block))), hollow(native * (1 + across(gain)))


def main():
    check, names = "--check" in sys.argv, [n for n in sys.argv[1:] if not n.startswith("--")]
    bad = 0
    for path in sorted(glob.glob(f"{ROOT}/*/face-motion.json")):
        folder = os.path.dirname(path)
        name = os.path.basename(folder)
        if names and name not in names:
            continue
        if name in LEFT_OUT:
            absent = not os.path.exists(f"{folder}/lid-fold.json")
            bad += not absent
            print(f"{'–' if absent else '✗'} {name} · laissé de côté{'' if absent else ', mais un fichier existe : le retirer'}")
            continue
        face = load(folder)
        (gl, bl, al), (gr, br, ar) = lid(face, "Left"), lid(face, "Right")
        codes = np.rint(np.maximum(gl, gr) / SCALE * 255).astype(int)
        ids = np.where(codes > 0)[0]
        result = dict(
            model=MODEL,
            geometrySha256=face["manifest"]["sha256"],
            colorSha256=face["color"],
            scale=SCALE,
            steps=np.diff(ids, prepend=0).tolist(),
            gains=codes[ids].tolist(),
        )
        target = f"{folder}/lid-fold.json"
        if check:
            same = os.path.exists(target) and json.load(open(target)) == result
        else:
            json.dump(result, open(target, "w"), separators=(",", ":"))
            same = True
        ok = same and al <= 0.08 and ar <= 0.08
        bad += not ok
        print(f"{'✓' if ok else '✗'} {name} · {len(ids)} sommets · creux gauche {bl:.2f} → {al:.2f}, droite {br:.2f} → {ar:.2f}{'' if same else ' · fichier différent'}")
    sys.exit(1 if bad else 0)


main()
