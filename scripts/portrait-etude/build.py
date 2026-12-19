"""Construit une base d'étude depuis output/portraits/<id>/fit.npz, dans avatars/etude-<id> (dérivé local non versionné).
python build.py <sydney|scarlett> [peau source]. Sans fit : ancienne étude mono-vue.
UV0, UV1 et indices restent ceux de Vivian ; cou, cils, coque des yeux et sourcils suivent la même déformation.
"""
import hashlib, json, shutil, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).parent))
from glb import Glb, primitives

avatars = root / 'apps/web-studio/public/assets/avatars'
person = sys.argv[1]
skin_source = sys.argv[2] if len(sys.argv) > 2 else 'vivian'
suffix = sys.argv[3] if len(sys.argv) > 3 else ''
work = root / 'output/portraits' / person
source, target = avatars / skin_source, avatars / f'etude-{person}{suffix}'
fit = np.load(work / 'fit.npz')
heads, to_unique, weights, disp, landmarks = fit['heads'], fit['to_unique'], fit['weights'], fit['displacement'], fit['points']
extra = work / 'sculpt.npy'
portrait = json.loads((Path(__file__).parent / 'portraits.json').read_text())[person]
BASES = ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri', 'aera', 'asha', 'ada', 'tuya']
BASE = BASES.index(skin_source)
manifest = json.loads((source / 'manifest.json').read_text())
vivian = heads[BASE]


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def nearest_distance(points, sites):
    best = np.full(len(points), np.inf)
    for start in range(0, len(sites), 64):
        d = ((points[:, None, :] - sites[None, start:start + 64, :]) ** 2).sum(2)
        best = np.minimum(best, d.min(1))
    return np.sqrt(best)


viv_marks = (heads[BASE][fit['anchors']] * fit['barycentric'][:, :, None]).sum(1)
distance = nearest_distance(vivian, viv_marks)
# Le mélange d'identités vaut sur le visage et s'efface vers le crâne, les oreilles et le cou : cheveux et buste restent calés.
mask = 1 - smoothstep(.012, .05, distance)
blended = (weights[:, None, None] * heads).sum(0)
shaped = vivian + (blended - vivian) * mask[:, None]

# Champ biharmonique : déplacements des repères, zéro loin du visage.
far = np.flatnonzero(distance > .04)
far = far[np.linspace(0, len(far) - 1, 260).astype(int)]
centres = np.r_[landmarks, shaped[far]]
values = np.r_[disp, np.zeros((len(far), 3))]
K = np.sqrt(((centres[:, None] - centres[None]) ** 2).sum(2))
coefficients = np.linalg.solve(K + np.eye(len(K)) * 1e-4, values)
field = np.zeros_like(shaped)
for start in range(0, len(shaped), 2000):
    block = shaped[start:start + 2000]
    field[start:start + 2000] = np.sqrt(((block[:, None] - centres[None]) ** 2).sum(2)) @ coefficients
final = shaped + field
if extra.exists():
    final = final + np.load(extra)
# Paupière de repos : fraction du clignement Epic intégrée à la forme, le pli reste celui du rig.
lid = portrait.get('lidClose', 0)
if lid:
    motion_meta = json.loads((source / 'face-motion.json').read_text())
    buffer = (source / motion_meta['file']).read_bytes()
    for entry in motion_meta['surfaces'][0]['channels']:
        if entry['channel'] in ('blinkLeftClosed', 'blinkRightClosed'):
            ids = np.frombuffer(buffer, np.uint32, entry['count'], entry['indices'])
            values = np.frombuffer(buffer, np.int16, entry['count'] * 6, entry['deltas']).reshape(-1, 6)
            shift = np.zeros_like(final)
            shift[to_unique[ids]] = values[:, :3] * entry['positionScale'] / 32767 * .01
            final = final + shift * lid
total = final - vivian
print('Déplacement max', round(float(np.linalg.norm(total, axis=1).max()) * 1000, 1), 'mm ; médian visage', round(float(np.median(np.linalg.norm(total[distance < .01], axis=1))) * 1000, 2), 'mm')


def follow(points, k=12):
    """Déplacement de la peau autour de chaque point (pondération inverse de la distance)."""
    out = np.zeros_like(points)
    for start in range(0, len(points), 512):
        block = points[start:start + 512]
        d = ((block[:, None] - vivian[None]) ** 2).sum(2)
        order = np.argpartition(d, k, axis=1)[:, :k]
        near = np.take_along_axis(d, order, 1)
        w = 1 / (near + 1e-7)
        out[start:start + 512] = (total[order] * w[:, :, None]).sum(1) / w.sum(1, keepdims=True)
    return out


def named(data, stem, ext):
    digest = hashlib.sha256(data).hexdigest()
    return f'{stem}.{digest[:12]}.{ext}', digest


shutil.rmtree(target, ignore_errors=True)
target.mkdir()
(target / 'brows').mkdir()

glb = Glb(source / manifest['geometry'])
parts = primitives(glb)
skin = parts[0]
index = glb.accessor(skin['indices']).astype(np.int64)
new = final[to_unique]
glb.write(skin['attributes']['POSITION'], new / .01)
# Normales soudées par position (les coutures UV0 partagent le même point), tangentes réorthogonalisées.
weld, inverse = np.unique(np.round(new * 1e6).astype(np.int64), axis=0, return_inverse=True)
inverse = inverse.ravel()
tri = index.reshape(-1, 3)
face = np.cross(new[tri[:, 1]] - new[tri[:, 0]], new[tri[:, 2]] - new[tri[:, 0]])
normals = np.zeros((len(weld), 3))
for corner in range(3):
    np.add.at(normals, inverse[tri[:, corner]], face)
normals = normals[inverse]
normals /= np.linalg.norm(normals, axis=1, keepdims=True).clip(1e-12)
glb.write(skin['attributes']['NORMAL'], normals)
tangents = glb.accessor(skin['attributes']['TANGENT']).astype(np.float64)
t = tangents[:, :3] - normals * (tangents[:, :3] * normals).sum(1, keepdims=True)
t /= np.linalg.norm(t, axis=1, keepdims=True).clip(1e-12)
glb.write(skin['attributes']['TANGENT'], np.c_[t, tangents[:, 3]])
# Dents : suivent la peau. Yeux : translation rigide, le globe reste une sphère.
for i, part in enumerate(parts[1:], 1):
    p = glb.accessor(part['attributes']['POSITION']).astype(np.float64) * .01
    if len(p) == 802:
        shift = follow(p.mean(0, keepdims=True), 40)
        # Recul rigide : la paupière fermée doit repasser devant la cornée, avec la marge mesurée sur Vivian.
        shift = shift + np.array([0, 0, -portrait.get('eyeBackMm', 0) / 1000])
        glb.write(part['attributes']['POSITION'], (p + shift) / .01)
    else:
        glb.write(part['attributes']['POSITION'], (p + follow(p)) / .01)
glb.save(target / 'tmp.glb')
data = (target / 'tmp.glb').read_bytes()
geometry, geometry_sha = named(data, f'etude-{person}', 'glb')
(target / 'tmp.glb').rename(target / geometry)

details = Glb(source / manifest['eyeDetails']['file'])
for part in primitives(details):
    p = details.accessor(part['attributes']['POSITION']).astype(np.float64) * .01
    details.write(part['attributes']['POSITION'], (p + follow(p)) / .01)
details.save(target / 'tmp.glb')
data = (target / 'tmp.glb').read_bytes()
eye_file, eye_sha = named(data, 'eye-details', 'glb')
(target / 'tmp.glb').rename(target / eye_file)

lashes_meta = json.loads((source / 'eyelashes.json').read_text())
lashes = Glb(source / lashes_meta['geometry']['file'])
for part in primitives(lashes):
    p = lashes.accessor(part['attributes']['POSITION']).astype(np.float64) * .01
    lashes.write(part['attributes']['POSITION'], (p + follow(p)) / .01)
lashes.save(target / 'tmp.glb')
data = (target / 'tmp.glb').read_bytes()
lash_file, lash_sha = named(data, 'eyelashes', 'glb')
(target / 'tmp.glb').rename(target / lash_file)
lashes_meta['geometrySha256'] = geometry_sha
lashes_meta['geometry'] = {'file': lash_file, 'sha256': lash_sha, 'bytes': len(data)}
(target / 'eyelashes.json').write_text(json.dumps(lashes_meta, indent=1))

brows = json.loads((source / 'brows/brows.json').read_text())
brows['geometrySha256'] = geometry_sha
for style, entry in brows['styles'].items():
    p = np.frombuffer((source / 'brows' / entry['file']).read_bytes(), np.float32).reshape(-1, 3).astype(np.float64)
    if style == 'natural':
        print('Sourcils : distance médiane à la peau', round(float(np.median(nearest_distance(p, vivian))) * 1000, 2), 'mm')
    moved = p + follow(p)
    # Les cartes d'Epic n'ont pas de lien avec les repères photo : chaque sourcil est recalé en hauteur sur les siens.
    final_marks = (final[fit['anchors']] * fit['barycentric'][:, :, None]).sum(1)
    for sign, ids in ((-1, [46, 53, 52, 65, 55, 70, 63, 105, 66, 107]), (1, [276, 283, 282, 295, 285, 300, 293, 334, 296, 336])):
        side = (moved[:, 0] * sign > 0)
        if not side.any():
            continue
        shift = float(final_marks[ids, 1].mean() - np.median(moved[side, 1]))
        if abs(float(final_marks[ids, 0].mean()) * sign) < .01:
            sign = -sign
        moved[side, 1] += shift
        if style == 'natural':
            print('Sourcil', sign, 'décalage', round(shift * 1000, 1), 'mm')
    data = moved.astype(np.float32).tobytes()
    name, digest = named(data, style, 'bin')
    (target / 'brows' / name).write_bytes(data)
    entry.update(file=name, sha256=digest, bytes=len(data))
(target / 'brows/brows.json').write_text(json.dumps(brows, indent=1))

for name in ['neck-mapping.json', 'skin-thickness.json', 'hair-fit.json']:
    if not (source / name).exists():
        continue
    meta = json.loads((source / name).read_text())
    meta['geometrySha256' if 'geometrySha256' in meta else 'sha256'] = geometry_sha
    if name == 'hair-fit.json':
        meta['face'], meta['geometry'] = f'etude-{person}{suffix}', geometry
    (target / name).write_text(json.dumps(meta))
    if 'file' in meta:
        shutil.copy2(source / meta['file'], target / meta['file'])
for name in ['thumb.webp', 'eyelashes.' + lashes_meta['texture']['sha256'][:12] + '.png']:
    shutil.copy2(source / name, target / name)
# Le maillage garde l'ordre de Vivian : ses morphs Visage vivant restent applicables (écarts relatifs).
# Le canal d'étude broadSmile vient d'un calcul séparé, quand il existe ; les seize canaux de base sont identiques.
motion_source = root / 'output/portraits/smile-bake/vivian'
motion_source = motion_source if (motion_source / 'face-motion.json').exists() else source
motion = json.loads((motion_source / 'face-motion.json').read_text())
motion['geometrySha256'] = geometry_sha
# La paupière de repos étant déjà abaissée, le clignement est réduit pour retrouver à l'œil fermé le contact de Vivian.
closed_gap = -.68  # mm, mesuré par blink-check.py sur Vivian
gap = lambda marks: float(np.mean([marks[a, 1] - marks[b, 1] for a, b in ((159, 145), (386, 374))])) * 1000
rest_marks = (final[fit['anchors']] * fit['barycentric'][:, :, None]).sum(1)
blink_scale = (gap(rest_marks) - closed_gap) / (gap(viv_marks) - closed_gap)
print('Amplitude du clignement', round(blink_scale, 3))
for surface in motion['surfaces']:
    for entry in surface['channels']:
        if entry['channel'].startswith('blink'):
            entry['positionScale'] *= blink_scale
            entry['normalScale'] *= blink_scale
(target / 'face-motion.json').write_text(json.dumps(motion))
shutil.copy2(motion_source / motion['file'], target / motion['file'])
overrides = json.loads((work / f'textures{suffix}.json').read_text()) if (work / f'textures{suffix}.json').exists() else {}
for role, entry in manifest['textures'].items():
    if role in overrides:
        src = Path(overrides[role])
        data = src.read_bytes()
        stem = entry['file'].split('.')[0]
        name, digest = named(data, stem, 'png')
        shutil.copy2(src, target / name)
        entry.update(file=name, sha256=digest, bytes=len(data))
    else:
        shutil.copy2(source / entry['file'], target / entry['file'])
manifest.update(id=f'etude-{person}{suffix}', geometry=geometry, sha256=geometry_sha, bytes=(target / geometry).stat().st_size,
    source='Dérivé local non versionné : mélange de bases Epic, déformation par repères ; UV0/UV1 de la base source.')
manifest['eyeDetails'].update(file=eye_file, sha256=eye_sha, bytes=(target / eye_file).stat().st_size)
(target / 'manifest.json').write_text(json.dumps(manifest, indent=1))
print('Base étude', geometry, geometry_sha[:12])
