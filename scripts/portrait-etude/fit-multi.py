"""Ajustement multi-vues d'un portrait : une pose par photo, une seule forme partagée.
Entrées : output/portraits/<id>/landmarks.json, portraits.json, et output/etude/fit.npz (bases recalées, ancres).
Sortie : output/portraits/<id>/fit.npz et fit.json. La reprojection ne mesure pas la ressemblance.
Python numpy de Blender : python3 -I scripts/portrait-etude/fit-multi.py <id>
"""
import json, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]
person = sys.argv[1]
config = json.loads((Path(__file__).parent / 'portraits.json').read_text())[person]
folder = root / 'output/portraits' / person
data = json.loads((folder / 'landmarks.json').read_text())
base = np.load(root / 'output/etude/fit.npz')
heads, anchors, barycentric = base['heads'], base['anchors'], base['barycentric']
BASES = ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri', 'aera', 'asha', 'ada', 'tuya']
marks = (heads[:, anchors] * barycentric[None, :, :, None]).sum(2)

# Modèle canonique : normales et arêtes, paires miroir.
canonical, faces, edges = [], [], set()
for row in (root / 'apps/web-studio/public/assets/canonical/canonical_face_model.obj').read_text().splitlines():
    parts = row.split()
    if parts and parts[0] == 'v':
        canonical.append([float(x) for x in parts[1:4]])
    if parts and parts[0] == 'f':
        ids = [int(x.split('/')[0]) - 1 for x in parts[1:]]
        faces.append(ids)
        for a, b in [(0, 1), (1, 2), (2, 0)]:
            edges.add((min(ids[a], ids[b]), max(ids[a], ids[b])))
canonical = np.array(canonical)
mirror = np.array([int(((canonical - canonical[i] * [-1, 1, 1]) ** 2).sum(1).argmin()) for i in range(468)])
central = np.abs(canonical[:, 0]) < 1e-3
mirror[central] = np.flatnonzero(central)[[int(np.argmin(np.abs(np.flatnonzero(central) - i))) for i in np.flatnonzero(central)]]
owner = np.minimum(np.arange(468), mirror)
ids = np.unique(owner)
slot = {int(k): i for i, k in enumerate(ids)}

mean = marks.mean(0)
centre = mean.mean(0)
normals = np.zeros((468, 3))
for a, b, c in faces:
    n = np.cross(mean[b] - mean[a], mean[c] - mean[a])
    for i in (a, b, c):
        normals[i] += n
normals /= np.linalg.norm(normals, axis=1, keepdims=True).clip(1e-9)

CONTOUR = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
MOUTH = {61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409}
INNER = [13, 82, 81, 80, 191, 78, 312, 311, 310, 415, 308, 14, 87, 178, 88, 95, 317, 402, 318, 324]
LOWER_LIP = [14, 87, 178, 88, 95, 317, 402, 318, 324, 17, 84, 181, 91, 146, 314, 405, 321, 375, 15, 16, 85, 86, 179, 180, 89, 90, 96, 315, 316, 403, 404, 319, 320, 325]
UPPER_LID = [246, 161, 160, 159, 158, 157, 173, 466, 388, 387, 386, 385, 384, 398]
LOWER_LID = [7, 163, 144, 145, 153, 249, 390, 373, 374, 380]
FINE = {33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466,
        61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409}
nose_base, brow = canonical[2, 1], canonical[105, 1]


def rotation(v):
    x, y, z = v
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


offsets = json.loads((folder / 'offsets.json').read_text()) if (folder / 'offsets.json').exists() else {}


class View:
    def __init__(self, record, options):
        self.id, self.options = record['id'], options
        self.width, self.height = record['width'], record['height']
        self.image = np.array(record['landmarks'])[:468, :2] * [self.width, self.height]
        self.target = self.image.copy()
        if options.get('closeLips'):
            opening = self.image[14] - self.image[13]
            self.target[LOWER_LIP] -= opening * .85
        self.base = self.target.copy()
        if self.id in offsets:
            # Écart mesuré sur le rendu réel, lissé : une correction isolée creuse une encoche aux commissures.
            off = np.array(offsets[self.id])
            off[UPPER_LID + LOWER_LID] = 0  # le recouvrement de l'iris vient de la fermeture cuite, pas du détecteur
            if config.get('ignoreContour'):
                off[CONTOUR] = 0  # mâchoire et tempes cachées par les cheveux sur ces photos
            for _ in range(2):
                total, count = off.copy(), np.ones(468)
                for u, w in edges:
                    total[u] += off[w]; total[w] += off[u]; count[u] += 1; count[w] += 1
                off = total / count[:, None]
            self.target = self.target + off
        self.static = np.ones(468) * options.get('weight', 1)
        self.static[INNER] = 0
        self.static[canonical[:, 1] > brow + 2.5] *= .2  # front sous les cheveux
        if options.get('use') == 'upper':
            self.static[canonical[:, 1] < nose_base + .2] = 0  # sourire : seuls yeux, nez et front comptent
        self.pose = None
        self.unit = 1.

    def project(self, points, pose=None):
        pose = self.pose if pose is None else pose
        p = (points - centre) @ rotation(pose[:3]).T
        return np.c_[p[:, 0], -p[:, 1]] * np.exp(pose[3]) + pose[4:6]

    def weights(self, pose=None):
        pose = self.pose if pose is None else pose
        n = normals @ rotation(pose[:3]).T
        facing = np.clip((n[:, 2] - .12) / .3, 0, 1)
        w = self.static * facing * facing * (3 - 2 * facing)
        drop = self.options.get('dropSide')
        if drop:
            middle = self.image[[1, 4, 6, 168]].mean(0)[0]
            span = np.ptp(self.image[:, 0])
            off = (self.image[:, 0] - middle) / span * (1 if drop == 'right' else -1)
            w = w * np.clip(1 - (off - self.options.get('dropFrom', .12)) / .06, 0, 1)
        return w

    def residual(self, points, pose=None, weights=None):
        w = self.weights(pose) if weights is None else weights
        return ((self.project(points, pose) - self.target) * w[:, None]).ravel() * self.unit

    def solve_pose(self, points, iterations=60, weights=None):
        # Poids figés pendant la résolution : sinon tourner la tête annule les résidus en cachant les repères.
        fixed = self.weights() if weights is None else weights
        pose, damping = self.pose.copy(), 1e-3
        for _ in range(iterations):
            r = self.residual(points, pose, fixed)
            J = np.column_stack([(self.residual(points, pose + np.eye(6)[i] * 1e-5, fixed) - r) / 1e-5 for i in range(6)])
            step = np.linalg.solve(J.T @ J + np.eye(6) * damping, -J.T @ r)
            if (self.residual(points, pose + step, fixed) ** 2).sum() < (r ** 2).sum():
                pose = pose + step
                damping = max(1e-7, damping * .5)
            else:
                damping *= 5
        self.pose = pose


views = []
for record in data['views']:
    options = next((v for v in config['views'] if v['id'] == record['id']), None)
    if options:
        views.append(View(record, options))
print(person, len(views), 'vues')

CORE = np.zeros(468)
CORE[[1, 2, 4, 5, 6, 168, 197, 33, 133, 263, 362, 61, 291, 199, 152, 10]] = 1
for v in views:
    scale = np.log(np.ptp(v.image[:, 1]) / np.ptp(mean[:, 1]))
    v.unit = 1000 / np.exp(scale)
    core = CORE * (v.static > 0)
    best = None
    for yaw in (-1.1, -.8, -.5, -.25, 0, .25, .5, .8, 1.1):
        v.pose = np.array([0, yaw, 0, scale, *v.image[1]])
        v.solve_pose(mean, 40, core)
        pose_ok = abs(v.pose[1]) < 1.45 and abs(v.pose[0]) < .7
        score = (v.residual(mean, weights=core) ** 2).sum()
        if pose_ok and (best is None or score < best[0]):
            best = (score, v.pose.copy())
    v.pose = best[1]

# Alternance mélange d'identités / poses.
w = np.ones(len(BASES)) / len(BASES)
for _ in range(10):
    points = (w[:, None, None] * marks).sum(0)
    for v in views:
        v.solve_pose(points, 25)
    rows, targets = [], []
    for v in views:
        R, s = rotation(v.pose[:3]), np.exp(v.pose[3])
        weight = np.repeat(v.weights(), 2)[:, None] * v.unit
        basis = np.array([(np.c_[(m - centre) @ R.T][:, :2] * [1, -1] * s + v.pose[4:6]).ravel() for m in marks]).T
        rows.append(basis * weight)
        targets.append(v.target.ravel() * weight[:, 0])
    A, b = np.vstack(rows), np.concatenate(targets)
    ridge = config.get('ridge', 1.5) * len(views)
    n = len(BASES)
    prior = np.ones(n) / n
    sol = np.linalg.solve(A.T @ A + np.eye(n) * ridge + 1e7 * np.ones((n, n)), A.T @ b + ridge * prior + 1e7 * np.ones(n))
    w = np.clip(sol, -.15, .8)
    w /= w.sum()
points = (w[:, None, None] * marks).sum(0)
print('Mélange', dict(zip(BASES, np.round(w, 3).tolist())))


def rms(points):
    total, count = 0., 0.
    for v in views:
        r = v.residual(points)
        total += (r ** 2).sum()
        count += 2 * (v.weights() ** 2).sum()
    return float(np.sqrt(total / max(1, count)))


before = rms(points)
disp = np.zeros((468, 3))
sign = np.array([[-1., 1, 1] if i != owner[i] else [1., 1, 1] for i in range(468)])
n = len(ids)
L, row = np.zeros((3 * len(edges), 3 * n)), 0
for u, v2 in edges:
    if owner[u] == owner[v2]:
        continue
    e = (.45 if u in MOUTH else .1) if u in FINE and v2 in FINE else 1.
    for axis in range(3):
        L[row, 3 * slot[int(owner[u])] + axis] += sign[u, axis] * e
        L[row, 3 * slot[int(owner[v2])] + axis] -= sign[v2, axis] * e
        row += 1
L = L[:row]
for iteration in range(4):
    H = np.zeros((3 * n, 3 * n))
    g = np.zeros(3 * n)
    for v in views:
        v.solve_pose(points + disp, 25)
        R, s = rotation(v.pose[:3]), np.exp(v.pose[3])
        rows2 = R[:2] * [[1], [-1]]
        error = (v.target - v.project(points + disp)) * v.unit
        weight = v.weights()
        # Huber : un repère aberrant d'une photo ne tire pas toute la forme.
        size = np.linalg.norm(error, axis=1) * weight
        robust = np.minimum(1, 1.2 / np.maximum(size, 1e-6))
        for i in range(468):
            if weight[i] <= 0:
                continue
            k = slot[int(owner[i])]
            J = rows2 * sign[i] * 1000
            W = (weight[i] ** 2) * robust[i]
            H[3 * k:3 * k + 3, 3 * k:3 * k + 3] += J.T @ J * W
            g[3 * k:3 * k + 3] += J.T @ error[i] * W
    smooth, small = config.get('smooth', 40.) * len(views), config.get('small', .8) * len(views)
    depth = np.ones(3 * n)
    depth[2::3] = config.get('depthPrior', 1.)
    # Pas de Gauss-Newton sur l'incrément : le lissage porte sur le déplacement total.
    current = np.array([disp[int(k)] for k in ids]).ravel()
    A2 = H + smooth * L.T @ L * 1e3 + np.diag(small * depth) * 1e3
    delta = np.linalg.solve(A2, g - (smooth * L.T @ L * 1e3 + np.diag(small * depth) * 1e3) @ current)
    updated = (current + delta).reshape(-1, 3)
    for i in np.flatnonzero(central):
        updated[slot[int(owner[i])], 0] = 0
    disp = updated[[slot[int(owner[i])] for i in range(468)]] * sign
after = rms(points + disp)
lids = config.get('lidDropMm', {})
disp[UPPER_LID, 1] -= lids.get('upper', 0) / 1000
disp[LOWER_LID, 1] += lids.get('lower', 0) / 1000
print('Résidu pondéré (mm) : mélange', round(before, 2), '→ déformation', round(after, 2), '; déplacement max', round(float(np.linalg.norm(disp, axis=1).max()) * 1000, 1), 'mm')
poses = []
for v in views:
    error = np.linalg.norm((v.project(points + disp) - v.target) * v.weights()[:, None], axis=1).sum() / max(1e-6, v.weights().sum()) / np.exp(v.pose[3]) * 1000
    print(' ', v.id, 'tangage', round(np.degrees(v.pose[0]), 1), 'lacet', round(np.degrees(v.pose[1]), 1), 'roulis', round(np.degrees(v.pose[2]), 1), 'px/m', round(float(np.exp(v.pose[3]))), 'écart', round(float(error), 2), 'mm', 'repères', int((v.weights() > .2).sum()))
    poses.append(dict(id=v.id, pose=v.pose.tolist(), width=v.width, height=v.height, expression=v.options.get('expression', 'neutral'), box=[float(x) for x in (*v.image.min(0), *v.image.max(0))], meanErrorMm=float(error)))
np.savez(folder / 'fit.npz', centre=centre, weights=w, displacement=disp, points=points, anchors=anchors, barycentric=barycentric, heads=heads, to_unique=base['to_unique'], **{'target_' + v.id: v.base for v in views})
(folder / 'fit.json').write_text(json.dumps(dict(bases=BASES, weights=w.tolist(), centre=centre.tolist(), views=poses, rmsBlendMm=before, rmsFinalMm=after), indent=1))
