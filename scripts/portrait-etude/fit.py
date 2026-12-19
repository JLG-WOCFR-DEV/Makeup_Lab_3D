"""Étude de portrait : pose de la photo, mélange des identités, déplacements symétriques des repères.
Sortie locale dans output/etude/. L'erreur de reprojection ne mesure pas la ressemblance.
Python numpy de Blender, sans réseau : python3 -I scripts/portrait-etude/fit.py
"""
import json, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).parent))
from glb import load_skin

BASES = ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri', 'aera', 'asha', 'ada', 'tuya']
avatars = root / 'apps/web-studio/public/assets/avatars'
out = root / 'output/etude'
reference = json.loads(Path('/Volumes/Dev/Code/Makeup_Lab_3D/output/sydney-reference/reference-landmarks.json').read_text())
image = np.array([[p['x'], p['y']] for p in reference['landmarks']]) * reference['width']
CROP = np.array([1150, 800])  # origine de ref-face.png (sips : décalage y puis x)


def geometry(id):
    manifest = json.loads((avatars / id / 'manifest.json').read_text())
    return avatars / id / manifest['geometry']


def keys(uv):
    return [tuple(k) for k in np.round(uv * 2e5).astype(np.int64)]


_, vivian, uv0, uv1, index = load_skin(geometry('vivian'))
vivian_keys = keys(uv0)
unique = {k: i for i, k in enumerate(dict.fromkeys(vivian_keys))}
to_unique = np.array([unique[k] for k in vivian_keys])
heads = []
for id in BASES:
    _, p, u, _, _ = load_skin(geometry(id))
    sums, counts = np.zeros((len(unique), 3)), np.zeros(len(unique))
    missing = 0
    for key, point in zip(keys(u), p):
        i = unique.get(key)
        if i is None:
            missing += 1
            continue
        sums[i] += point
        counts[i] += 1
    if missing or (counts == 0).any():
        raise RuntimeError(f'{id}: {missing} sommets UV0 sans correspondance, {(counts == 0).sum()} vides')
    heads.append(sums / counts[:, None])
heads = np.array(heads)  # bases × sommets uniques × 3
print('Correspondance UV0 exacte sur', len(BASES), 'bases,', heads.shape[1], 'points')

# Repères canoniques : triangle UV1 de Vivian contenant chaque coordonnée.
obj = (root / 'apps/web-studio/public/assets/canonical/canonical_face_model.obj').read_text().splitlines()
vt, mapping, canonical, edges = [], {}, [], set()
for row in obj:
    parts = row.split()
    if not parts:
        continue
    if parts[0] == 'v':
        canonical.append([float(x) for x in parts[1:4]])
    if parts[0] == 'vt':
        vt.append([float(x) for x in parts[1:3]])
    if parts[0] == 'f':
        ids = [int(x.split('/')[0]) - 1 for x in parts[1:]]
        for x in parts[1:]:
            v, t = x.split('/')[:2]
            mapping[int(v) - 1] = int(t) - 1
        for a, b in [(0, 1), (1, 2), (2, 0)]:
            edges.add((min(ids[a], ids[b]), max(ids[a], ids[b])))
canonical = np.array(canonical)
target_uv = np.array([vt[mapping[i]] for i in range(468)])
look = np.c_[uv1[:, 0], 1 - uv1[:, 1]]
tri = index.reshape(-1, 3)
valid = ((look >= 0) & (look <= 1)).all(1)
good = valid[tri].all(1)
a, b, c = look[tri[:, 0]], look[tri[:, 1]], look[tri[:, 2]]
den = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
anchors, weights = [], []
for point in target_uv:
    w0 = ((b[:, 1] - c[:, 1]) * (point[0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (point[1] - c[:, 1])) / np.where(np.abs(den) < 1e-14, 1, den)
    w1 = ((c[:, 1] - a[:, 1]) * (point[0] - c[:, 0]) + (a[:, 0] - c[:, 0]) * (point[1] - c[:, 1])) / np.where(np.abs(den) < 1e-14, 1, den)
    w2 = 1 - w0 - w1
    inside = np.flatnonzero(good & (np.abs(den) >= 1e-14) & (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6))
    if len(inside):
        t = inside[0]
        anchors.append(to_unique[tri[t]])
        weights.append([w0[t], w1[t], w2[t]])
    else:
        d = ((look - point) ** 2).sum(1) + (~valid) * 1e3
        i = to_unique[int(d.argmin())]
        anchors.append([i, i, i])
        weights.append([1, 0, 0])
anchors, weights = np.array(anchors), np.array(weights)
marks = (heads[:, anchors] * weights[None, :, :, None]).sum(2)  # bases × 468 × 3

# Les bases n'ont pas la même hauteur dans leur repère : alignement rigide sur Vivian par le crâne (loin des repères, au-dessus du menton).
reference_head = heads[BASES.index('vivian')]
chin = marks[BASES.index('vivian'), 152, 1]
gap = np.full(len(reference_head), np.inf)
for start in range(0, 468, 64):
    gap = np.minimum(gap, ((reference_head[:, None] - marks[BASES.index('vivian'), start:start + 64][None]) ** 2).sum(2).min(1))
cranium = np.flatnonzero((np.sqrt(gap) > .03) & (reference_head[:, 1] > chin))
for b in range(len(BASES)):
    source, goal = heads[b, cranium], reference_head[cranium]
    a0, g0 = source.mean(0), goal.mean(0)
    U, _, Vt = np.linalg.svd((source - a0).T @ (goal - g0))
    Q = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T
    shift = np.linalg.norm(a0 - g0) * 1000
    heads[b] = (heads[b] - a0) @ Q.T + g0
    print(BASES[b], 'recalage', round(float(shift), 1), 'mm, résidu crâne', round(float(np.sqrt(((heads[b, cranium] - goal) ** 2).sum(1).mean())) * 1000, 2), 'mm')
marks = (heads[:, anchors] * weights[None, :, :, None]).sum(2)

# Paires miroir d'après le modèle canonique.
mirror = np.array([int(((canonical - canonical[i] * [-1, 1, 1]) ** 2).sum(1).argmin()) for i in range(468)])
central = np.abs(canonical[:, 0]) < 1e-3
mirror[central] = np.flatnonzero(central)[[int(np.argmin(np.abs(np.flatnonzero(central) - i))) for i in np.flatnonzero(central)]]

y = image[:468].copy()
# Bouche fermée : la fente de la photo n'est pas une forme de lèvre.
opening = image[14] - image[13]
lower = [14, 87, 178, 88, 95, 317, 402, 318, 324, 17, 84, 181, 91, 146, 314, 405, 321, 375, 15, 16, 85, 86, 179, 180, 89, 90, 96, 315, 316, 403, 404, 319, 320, 325]
y[lower] -= opening * .85

# Paupières lourdes de la photo : MediaPipe suit le bord du fard plus que le bord libre, on l'abaisse d'environ 1 mm (haut) et remonte 0,5 mm (bas).
y[[246, 161, 160, 159, 158, 157, 173, 466, 388, 387, 386, 385, 384, 398], 1] += 7
y[[7, 163, 144, 145, 153, 249, 390, 373, 374, 380], 1] -= 3

# Visibilité dans ref-face.png : à droite du bord des cheveux ou sous la lisière, le repère est deviné par MediaPipe.
crop = image[:468] - CROP
edge = np.interp(crop[:, 1], [150, 520, 740, 960, 1100, 1450], [1040, 1110, 1170, 1300, 1270, 1120])
visibility = np.where(crop[:, 0] > edge - 15, 0., 1.)
visibility[crop[:, 1] < 235] = 0
inner = [13, 82, 81, 80, 191, 78, 312, 311, 310, 415, 308, 14, 87, 178, 88, 95, 317, 402, 318, 324]
visibility[inner] = 0
print('Repères visibles :', int(visibility.sum()), '/ 468')


def rotation(v):
    x, y, z = v
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


def project(points, pose):
    # Image : y vers le bas. Tête : y vers le haut, z vers la caméra.
    p = (points - centre) @ rotation(pose[:3]).T
    return np.c_[p[:, 0], -p[:, 1]] * np.exp(pose[3]) + pose[4:6]


def residual(points, pose):
    return ((project(points, pose) - y) * visibility[:, None]).ravel()


def solve_pose(points, pose):
    damping = 1e-3
    for _ in range(80):
        r = residual(points, pose)
        J = np.column_stack([(residual(points, pose + np.eye(6)[i] * 1e-5) - r) / 1e-5 for i in range(6)])
        step = np.linalg.solve(J.T @ J + np.eye(6) * damping, -J.T @ r)
        if (residual(points, pose + step) ** 2).sum() < (r ** 2).sum():
            pose = pose + step
            damping = max(1e-7, damping * .5)
        else:
            damping *= 5
    return pose


mean = marks.mean(0)
centre = mean.mean(0)
pose = np.array([0, 0, 0, np.log(np.ptp(y[:, 1]) / np.ptp(mean[:, 1])), *y[visibility > 0].mean(0)])
# Plusieurs départs en lacet : la vue de trois-quarts a deux minima proches.
candidates = [solve_pose(mean, pose + np.array([0, yaw, 0, 0, 0, 0])) for yaw in (-.6, -.3, 0, .3, .6)]
pose = min(candidates, key=lambda p: (residual(mean, p) ** 2).sum())

# Alternance pose / mélange. Le mélange reste près de la moyenne : on cherche une famille de formes, pas un ajustement du bruit.
w = np.ones(len(BASES)) / len(BASES)
prior = w.copy()
ridge = 1.2e-4 * np.exp(pose[3]) ** 2
for _ in range(12):
    points = (w[:, None, None] * marks).sum(0)
    pose = solve_pose(points, pose)
    R = rotation(pose[:3])
    s = np.exp(pose[3])
    basis = np.array([(np.c_[(m @ R.T)[:, 0], -(m @ R.T)[:, 1]] * s).ravel() for m in marks]).T
    v = np.repeat(visibility, 2)
    target = (y - (np.c_[-(centre @ R.T)[0] * np.ones(468), (centre @ R.T)[1] * np.ones(468)] * s + pose[4:6])).ravel()
    A = basis * v[:, None]
    sol = np.linalg.solve(A.T @ A + np.eye(len(BASES)) * ridge + 1e3 * np.ones((len(BASES), len(BASES))),
                          A.T @ (target * v) + ridge * prior + 1e3 * np.ones(len(BASES)))
    w = np.clip(sol, -.15, .75)
    w /= w.sum()
points = (w[:, None, None] * marks).sum(0)
pose = solve_pose(points, pose)
rms = float(np.sqrt((residual(points, pose) ** 2).sum() / max(1, 2 * visibility.sum())))
print('Pose (degrés) tangage, lacet, roulis :', np.round(np.degrees(pose[:3]), 1), 'échelle', round(float(np.exp(pose[3])), 1), 'px/m')
print('Mélange :', dict(zip(BASES, np.round(w, 3))), 'résidu', round(rms, 1), 'px')

# Déplacements D par paire : mesures des deux côtés, partagées par symétrie, régularisées.
owner = np.minimum(np.arange(468), mirror)
ids = np.unique(owner)
slot = {int(k): i for i, k in enumerate(ids)}
R = rotation(pose[:3])
s = np.exp(pose[3])
n = len(ids)
A = np.zeros((2 * 468, 3 * n))
b = (y - project(points, pose)).ravel()
for i in range(468):
    k = slot[int(owner[i])]
    sign = np.array([-1., 1, 1]) if i != owner[i] else np.ones(3)
    if canonical[i, 0] == 0 or central[i]:
        sign = np.ones(3)
    rows = R[:2] * s * [[1], [-1]]
    A[2 * i:2 * i + 2, 3 * k:3 * k + 3] = rows * sign * visibility[i]
    b[2 * i:2 * i + 2] *= visibility[i]
L = np.zeros((3 * len(edges), 3 * n))
row = 0
FINE = {33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466,
        61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409}
for u, v in edges:
    if owner[u] == owner[v]:
        continue
    edge_weight = .1 if u in FINE and v in FINE else 1.
    for axis in range(3):
        su = -1. if axis == 0 and u != owner[u] else 1.
        sv = -1. if axis == 0 and v != owner[v] else 1.
        L[row, 3 * slot[int(owner[u])] + axis] += su * edge_weight
        L[row, 3 * slot[int(owner[v])] + axis] -= sv * edge_weight
        row += 1
L = L[:row]
smooth, small = (.35 * s) ** 2, (.05 * s) ** 2
# Paupières et lèvres portent l'identité à petite échelle : lissage dix fois plus faible sur leurs arêtes.
depth = np.ones(3 * n)
depth[2::3] = 4  # la profondeur reste prudente : une seule vue
D = np.linalg.solve(A.T @ A + smooth * L.T @ L + small * np.diag(depth), A.T @ b).reshape(-1, 3)
# Sur l'axe, aucun déplacement latéral.
for i in np.flatnonzero(central):
    D[slot[int(owner[i])], 0] = 0
disp = np.array([D[slot[int(owner[i])]] * ([-1, 1, 1] if i != owner[i] else 1) for i in range(468)])
after = float(np.sqrt((residual(points + disp, pose) ** 2).sum() / max(1, 2 * visibility.sum())))
print('Résidu après déplacements', round(after, 1), 'px ; déplacement max', round(float(np.linalg.norm(disp, axis=1).max()) * 1000, 1), 'mm')

np.savez(out / 'fit.npz', pose=pose, centre=centre, weights=w, displacement=disp, points=points, visibility=visibility, target=y, anchors=anchors, barycentric=weights, heads=heads, to_unique=to_unique)
(out / 'fit.json').write_text(json.dumps({'bases': BASES, 'weights': w.tolist(), 'pose': pose.tolist(), 'centre': centre.tolist(), 'rmsBeforePx': rms, 'rmsAfterPx': after,
    'pitchYawRollDegrees': np.degrees(pose[:3]).tolist(), 'visible': int(visibility.sum()), 'note': 'La reprojection ne mesure pas la ressemblance.'}, indent=1))
