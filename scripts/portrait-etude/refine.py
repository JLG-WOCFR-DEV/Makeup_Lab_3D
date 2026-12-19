"""Boucle de contrôle : écart entre repères de la photo et repères détectés sur le rendu réel.
python refine.py <id> <tag> [gain] : affiche l'écart par zone et cumule output/portraits/<id>/offsets.json.
Ces chiffres comparent deux détections ; ils ne mesurent pas une ressemblance.
"""
import json, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]
person, tag = sys.argv[1], sys.argv[2]
gain = float(sys.argv[3]) if len(sys.argv) > 3 else .7
frame, rise = float(sys.argv[4]) if len(sys.argv) > 4 else .3, float(sys.argv[5]) if len(sys.argv) > 5 else .012
folder = root / 'output/portraits' / person
fit = json.loads((folder / 'fit.json').read_text())
npz = np.load(folder / 'fit.npz')
render = json.loads((root / f'output/portraits/captures/{tag}-landmarks.json').read_text())
path = folder / 'offsets.json'
offsets = json.loads(path.read_text()) if path.exists() else {}
ZONES = dict(
    paupières=[33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
    sourcils=[46, 53, 52, 65, 55, 70, 63, 105, 66, 107, 276, 283, 282, 295, 285, 300, 293, 334, 296, 336],
    nez=[1, 2, 4, 5, 6, 48, 64, 98, 278, 294, 327, 168, 197, 195],
    lèvres=[61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409],
    contour=[10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109])
table = {z: [] for z in ZONES}
for row in render['views']:
    view = next(v for v in fit['views'] if v['id'] == row['id'])
    pitch, yaw, roll, log_s, tx, ty = view['pose']
    s = np.exp(log_s)
    L = np.array(row['landmarks'])[:468, :2]  # coordonnées normalisées du rendu carré
    qx = (L[:, 0] - .5) * frame
    qy = rise - (L[:, 1] - .5) * frame
    a = qx * np.cos(roll) - qy * np.sin(roll)
    b = qx * np.sin(roll) + qy * np.cos(roll)
    drawn = np.c_[tx + s * a, ty - s * b]
    target = npz['target_' + row['id']]
    delta = target - drawn
    mm = np.linalg.norm(delta, axis=1) / s * 1000
    for zone, ids in ZONES.items():
        table[zone].append(float(mm[ids].mean()))
    previous = np.array(offsets[row['id']]) if row['id'] in offsets else np.zeros((468, 2))
    limit = .010 * s
    updated = previous + gain * delta
    size = np.linalg.norm(updated, axis=1, keepdims=True).clip(1e-9)
    offsets[row['id']] = (updated * np.minimum(1, limit / size)).tolist()
print(tag, {z: round(float(np.mean(v)), 2) for z, v in table.items()}, 'mm')
if gain > 0:
    path.write_text(json.dumps(offsets))
