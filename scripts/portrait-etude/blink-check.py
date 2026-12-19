"""Mesure le clignement sur le maillage : écart entre paupières et passage dans le globe, à poids égaux.
La peau est lue dans le GLB, les déplacements dans face-motion ; valeurs en mm, mesure géométrique seule.
"""
import json, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).parent))
from glb import Glb, primitives
avatars = root / 'apps/web-studio/public/assets/avatars'


def load(face):
    folder = avatars / face
    manifest = json.loads((folder / 'manifest.json').read_text())
    motion = json.loads((folder / 'face-motion.json').read_text())
    glb = Glb(folder / manifest['geometry'])
    parts = primitives(glb)
    skin = glb.accessor(parts[0]['attributes']['POSITION']).astype(np.float64)
    uv1 = glb.accessor(parts[0]['attributes']['TEXCOORD_1']).astype(np.float64)
    eyes = [glb.accessor(p['attributes']['POSITION']).astype(np.float64) for p in parts[1:] if glb.accessor(p['attributes']['POSITION']).shape[0] == 802]
    buffer = (folder / motion['file']).read_bytes()
    deltas = {}
    for entry in motion['surfaces'][0]['channels']:
        ids = np.frombuffer(buffer, np.uint32, entry['count'], entry['indices'])
        values = np.frombuffer(buffer, np.int16, entry['count'] * 6, entry['deltas']).reshape(-1, 6)
        field = np.zeros_like(skin)
        field[ids] = values[:, :3] * entry['positionScale'] / 32767
        deltas[entry['channel']] = field
    return skin, eyes, deltas


base = np.load(root / 'output/portraits/sydney/fit.npz')
anchors, barycentric, to_unique = base['anchors'], base['barycentric'], base['to_unique']


def mark(points_unique, i):
    return (points_unique[anchors[i]] * barycentric[i][:, None]).sum(0)


def report(face):
    skin, eyes, d = load(face)
    unique = np.zeros((int(to_unique.max()) + 1, 3)); unique[to_unique] = skin
    out = []
    for name, pose in [('repos', 0.), ('demi', .5), ('fermé', 1.)]:
        open_part = min(pose / .55, 1); closed_part = max(0, (pose - .55) / .45)
        p = skin + (d['blinkLeftOpen'] + d['blinkRightOpen']) * open_part + (d['blinkLeftClosed'] + d['blinkRightClosed']) * closed_part
        u = np.zeros_like(unique); u[to_unique] = p
        gaps = [(mark(u, a)[1] - mark(u, b)[1]) * 10 for a, b in ((159, 145), (386, 374))]
        out.append(f'{name} {np.mean(gaps):+.2f}')
    closed = skin + d['blinkLeftOpen'] + d['blinkRightOpen'] + d['blinkLeftClosed'] + d['blinkRightClosed']
    moved = np.linalg.norm(closed - skin, axis=1) > .03
    margins = []
    for eye in eyes:
        apex = eye[np.argmax(eye[:, 2])]
        near = moved & (np.hypot(closed[:, 0] - apex[0], closed[:, 1] - apex[1]) < .3) & (closed[:, 2] > apex[2] - .6)
        margins.append((closed[near, 2].mean() - apex[2]) * 10 if near.any() else float('nan'))
    print(face, 'écart paupières (mm, négatif = croisement) :', ' ; '.join(out), '| marge paupière fermée devant la cornée (mm) :', np.round(margins, 2).tolist())


for face in ('vivian', 'etude-sydney', 'etude-scarlett'):
    report(face)
