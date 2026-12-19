"""Compare largeur, remontée et ouverture de la bouche entre sourires photo et rendus (unité : distance entre les coins externes des yeux)."""
import json, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]
person, tag = sys.argv[1], sys.argv[2]


def stats(L):
    eye = np.linalg.norm(L[33] - L[263])
    up = L[10] - L[152]; up = up / np.linalg.norm(up)
    mid = (L[13] + L[14]) / 2
    return np.array([np.linalg.norm(L[61] - L[291]) / eye, ((L[61] + L[291]) / 2 - mid) @ up / eye, np.linalg.norm(L[13] - L[14]) / eye])


photo = {v['id']: v for v in json.loads((root / f'output/portraits/{person}/landmarks.json').read_text())['views']}
render = json.loads((root / f'output/portraits/captures/{tag}-landmarks.json').read_text())
A, B = [], []
for row in render['views']:
    v = photo[row['id']]
    A.append(stats((np.array(v['landmarks'])[:468] * [v['width'], v['height'], v['width']])[:, :2]))
    B.append(stats(np.array(row['landmarks'])[:468, :2]))
print(person, 'largeur / remontée / ouverture', 'photo', np.round(np.mean(A, 0), 3).tolist(), 'rendu', np.round(np.mean(B, 0), 3).tolist())
