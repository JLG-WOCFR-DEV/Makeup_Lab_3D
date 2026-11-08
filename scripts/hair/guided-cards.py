"""guided-cards-v1 : coupes longues faites des rubans Epic Long Straight reposés sur des guides construits
(raie, balayage, mèches groupées, ondulations cohérentes), atlas et UV inchangés. Issu de l'étude de portrait du 4 novembre.

Lancement (Python de Blender, numpy) : python3 -I scripts/hair/guided-cards.py <long-glam-waves|long-curls>
Ajustées au crâne de MakeupNeutral (hair-profile.json) ; face-hair-fit-v1 les adapte ensuite aux autres visages.
Additif : une entrée existante du manifeste n'est jamais réécrite, une autre géométrie du même nom est refusée.
Chaque carte est posée en `copies` exemplaires ; le manifeste le déclare (`rendering`) pour l'ombre et les fibres.
"""
import hashlib, json, math, struct, sys
from pathlib import Path
import numpy as np
root = Path(__file__).resolve().parents[2]

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


class Glb:
    def __init__(self, path):
        data = open(path, 'rb').read()
        length = struct.unpack('<I', data[12:16])[0]
        self.gltf = json.loads(data[20:20 + length])
        offset = 20 + length
        size = struct.unpack('<I', data[offset:offset + 4])[0]
        self.binary = bytearray(data[offset + 8:offset + 8 + size])

    def accessor(self, index):
        a = self.gltf['accessors'][index]
        view = self.gltf['bufferViews'][a['bufferView']]
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        kind, size = TYPES[a['componentType']], SIZES[a['type']]
        stride = view.get('byteStride', 0)
        if stride and stride != size * np.dtype(kind).itemsize:
            raise ValueError('Accessor entrelacé non géré')
        values = np.frombuffer(self.binary, kind, a['count'] * size, start).copy()
        return values.reshape(-1, size) if size > 1 else values


def primitives(glb):
    """Primitives de tous les maillages avec leur matériau, dans l'ordre du fichier."""
    out = []
    for mesh in glb.gltf['meshes']:
        for p in mesh['primitives']:
            out.append(p)
    return out




folder = root / 'apps/web-studio/public/assets/avatars/makeup-neutral/hair'
manifest = json.loads((folder / 'manifest.json').read_text())
source = manifest['styles']['long-straight']
profile = json.loads((root / 'apps/web-studio/src/hair-profile.json').read_text())
centre = np.array([0, 1.632, .021])
grid = np.array(profile['points']).reshape(profile['rows'] + 1, profile['columns'] + 1, 3)
radii = np.linalg.norm(grid - centre, axis=2)
rng = np.random.default_rng(20261104)
CLUMP = 2 * np.pi / 18
ROOT_CLEARANCE = .003
# Les racines doivent rester à moins de 3 mm pour être ancrées : seuls les sommets sous le crâne sont repoussés.
VERTEX_CLEARANCE = .0012

# Réglages de la silhouette par coupe (rng fixe : géométrie reproductible).
PRESETS = {
    'long-glam-waves': dict(
        part=-.014, sweep_right=.90, sweep_left=.96,  # raie (x, m) ; azimut minimal à hauteur des yeux de chaque côté
        lift=.018, wave_length=.155, wave_radial=.034, wave_tangent=.042, copies=5, width=.52, floor=1.262,
        a=[(1.66, .094), (1.56, .096), (1.50, .112), (1.42, .146), (1.34, .182), (1.20, .205)],
        b=[(1.66, .104), (1.56, .102), (1.50, .112), (1.42, .130), (1.20, .146)],
        z0=[(1.66, .021), (1.50, .018), (1.42, .030), (1.20, .040)],
    ),
    'long-curls': dict(
        part=.022, sweep_right=1.02, sweep_left=.98,
        lift=.020, wave_length=.098, wave_radial=.030, wave_tangent=.038, copies=5, width=.52, floor=1.335,
        a=[(1.66, .098), (1.56, .106), (1.50, .130), (1.42, .172), (1.34, .196), (1.20, .205)],
        b=[(1.66, .106), (1.56, .110), (1.50, .124), (1.42, .146), (1.20, .152)],
        z0=[(1.66, .021), (1.50, .020), (1.42, .032), (1.20, .040)],
    ),
}
STYLE = sys.argv[1] if len(sys.argv) > 1 else 'long-glam-waves'
if STYLE not in PRESETS:
    raise SystemExit(f'Coupe inconnue : {STYLE}')
P = PRESETS[STYLE]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def table(pairs, y):
    ys, vs = zip(*sorted(pairs))
    return np.interp(y, ys, vs)


def scalp_radius(direction):
    polar = np.arccos(np.clip(direction[..., 1], -1, 1))
    u = ((np.arctan2(direction[..., 0], direction[..., 2]) + np.pi) / (2 * np.pi) % 1) * profile['columns']
    v = np.minimum(profile['rows'] - 1e-5, polar / profile['maxPolar'] * profile['rows'])
    x, y = u.astype(int), v.astype(int)
    fx, fy = u - x, v - y
    return (radii[y, x] * (1 - fx) + radii[y, x + 1] * fx) * (1 - fy) + (radii[y + 1, x] * (1 - fx) + radii[y + 1, x + 1] * fx) * fy


def path(R, length, seed):
    """Chemin d'une carte depuis sa racine : glisse sur le crâne, puis tombe en mèche ondulée."""
    d = (R - centre) / np.linalg.norm(R - centre)
    theta0, phi0 = math.atan2(d[0], d[2]), math.acos(np.clip(d[1], -1, 1))
    front = smooth(-.04, .10, R[2] - centre[2])
    part = P['part'] * (.45 + .55 * front)
    # La raie ne décale que l'avant : à l'arrière, chaque racine reste de son côté, sinon elle traverserait le visage.
    side = 1. if R[0] > (part if abs(theta0) < 1.45 else 0.) else -1.
    limit = (P['sweep_right'] if side > 0 else P['sweep_left'])
    front_e = side * max(abs(theta0) * (1 if abs(theta0) > .9 else .5) + limit * (1 - min(1, abs(theta0) / 1.6)), limit) + seed[0] * .06
    front_e = float(np.clip(front_e, -2.95, 2.95))
    # Passage progressif avant/arrière : un seuil net croisait les cartes sur le dessus de la tête.
    back_weight = float(smooth(1.15, 1.75, abs(theta0)))
    behind = back_weight > .5
    # Pas de raie à l'arrière ni de borne en azimut : la masse se recouvre sur l'axe, ±180° se rejoignent.
    theta_e = front_e + (theta0 + seed[0] * .16 - front_e) * back_weight
    layer = seed[1]  # couche de profondeur dans la masse
    # Traversée du crâne : 40 pas, dégagement croissant (volume de la racine).
    u = np.linspace(0, 1, 40)
    ease = u * u * (3 - 2 * u)
    phi_e = 1.62
    # Devant, la carte gagne la tempe en longeant la lisière avant de descendre : sinon elle coupe le front et le visage.
    sideways = ease + (smooth(0, .42, u) - ease) * (1 - back_weight)
    theta = theta0 + (theta_e - theta0) * sideways
    phi = phi0 + (phi_e - phi0) * u
    dirs = np.c_[np.sin(phi) * np.sin(theta), np.cos(phi), np.sin(phi) * np.cos(theta)]
    # À l'avant, la masse reste plaquée près de la lisière : décollée, elle laisse voir un vide sombre à la tempe.
    hug = .35 if not behind else 1.
    clearance = ROOT_CLEARANCE + (P['lift'] * hug * (1 + layer * .5)) * smooth(0, .35, u) + .006 * side * (side > 0) * hug
    top = centre + dirs * (scalp_radius(dirs) + clearance)[:, None]
    # Chute : anneau autour de la tête et du cou, élargi vers la poitrine.
    y0 = top[-1, 1]
    ys = y0 - np.linspace(.004, .80, 200)
    tau = y0 - ys
    alpha = np.full_like(ys, theta_e)
    clump = np.round(theta_e / CLUMP) * CLUMP  # pas entier de 360° : ±180° donnent la même mèche
    # Derrière, la phase varie continûment avec l'azimut : les mèches voisines restent jointives et la nuque ne s'ouvre pas.
    phase = theta_e * 2 + seed[2] * .12 if behind else (clump * 7.3) % (2 * np.pi) + seed[2] * .22
    alpha = alpha + (clump - alpha) * (.12 if behind else .7) * smooth(.08, .34, tau)
    # Les épaules séparent la masse en deux : devant et derrière.
    shoulder = smooth(1.50, 1.40, ys)
    forward = np.abs(theta_e) < 1.62
    goal = np.minimum(np.abs(alpha), 1.06) if forward else np.maximum(np.abs(alpha), 2.25)
    alpha = np.sign(alpha) * (np.abs(alpha) + (goal - np.abs(alpha)) * shoulder)
    # Le visage reste dégagé sous le menton : la masse s'écarte du cou.
    alpha = np.sign(alpha) * np.maximum(np.abs(alpha), .62 * smooth(1.56, 1.46, ys))
    a, b, z0 = table(P['a'], ys) * (1 + layer * .22), table(P['b'], ys) * (1 + layer * .22), table(P['z0'], ys)
    grow = smooth(.03, .17, tau) * (.5 if behind else 1)
    wave = 2 * np.pi * tau / (P['wave_length'] * (1 + .14 * np.sin(clump * 3.1))) + phase
    er = np.c_[np.sin(alpha), np.zeros_like(alpha), np.cos(alpha)]
    et = np.c_[np.cos(alpha), np.zeros_like(alpha), -np.sin(alpha)]
    drop = np.c_[a * np.sin(alpha), ys, z0 + b * np.cos(alpha)]
    drop += er * (P['wave_radial'] * grow * np.sin(wave))[:, None] + et * (P['wave_tangent'] * grow * np.cos(wave))[:, None]
    # Raccord doux entre le crâne et l'anneau.
    join = np.c_[top[-1][0] + 0 * ys, ys, top[-1][2] + 0 * ys]
    blend = smooth(0, .11, tau)[:, None]
    drop = join + (drop - join) * blend
    if not behind:
        # Au niveau du visage, l'anneau suit le crâne ; l'évasement commence sous la mâchoire.
        offset = drop - centre
        distance = np.linalg.norm(offset, axis=1)
        direction = offset / distance[:, None]
        valid = np.arccos(np.clip(direction[:, 1], -1, 1)) < 1.85
        close = centre + direction * (scalp_radius(direction) + .005 + .007 * (layer + 1))[:, None]
        weight = (smooth(1.49, 1.55, ys) * (1. if side < 0 else .7) * valid)[:, None]
        drop = drop + (close - drop) * weight
    line = np.r_[top, drop]
    if not behind:
        # Zone du visage interdite : aucune carte avant ne repasse sous l'azimut de sa tempe entre le front et le menton.
        offset = line - centre
        azimuth = np.arctan2(offset[:, 0], offset[:, 2])
        radial = np.hypot(offset[:, 0], offset[:, 2])
        keep = limit * .94
        band = smooth(1.42, 1.47, line[:, 1]) * smooth(1.66, 1.61, line[:, 1])
        pushed = np.where(np.abs(azimuth) < keep, side * keep, azimuth)
        turned = azimuth + (pushed - azimuth) * band
        line = np.c_[centre[0] + radial * np.sin(turned), line[:, 1], centre[2] + radial * np.cos(turned)]
    # Hors du crâne, partout.
    offset = line - centre
    distance = np.linalg.norm(offset, axis=1)
    direction = offset / distance[:, None]
    near = np.arccos(np.clip(direction[:, 1], -1, 1)) < 1.85
    need = scalp_radius(direction) + ROOT_CLEARANCE + .0005
    line = np.where((near & (distance < need))[:, None], centre + direction * need[:, None], line)
    steps = np.linalg.norm(np.diff(line, axis=0), axis=1)
    arc = np.r_[0, np.cumsum(steps)]
    return line, arc, side, behind


def load_cards():
    glb = Glb(folder / source['geometry'])
    cards = []
    for part in primitives(glb):
        p = glb.accessor(part['attributes']['POSITION']).astype(np.float64) * .01
        uv = glb.accessor(part['attributes']['TEXCOORD_0']).astype(np.float64)
        n = glb.accessor(part['attributes']['NORMAL']).astype(np.float64)
        t = glb.accessor(part['attributes']['TANGENT']).astype(np.float64)
        index = glb.accessor(part['indices']).astype(np.int64)
        parents = np.arange(len(p))

        def find(i):
            while parents[i] != i:
                parents[i] = parents[parents[i]]
                i = parents[i]
            return i
        for tri in index.reshape(-1, 3):
            r = find(tri[0])
            parents[find(tri[1])] = r
            parents[find(tri[2])] = r
        groups = {}
        for i in range(len(p)):
            groups.setdefault(find(i), []).append(i)
        faces = {}
        for tri in index.reshape(-1, 3):
            faces.setdefault(find(tri[0]), []).append(tri)
        for key, ids in groups.items():
            ids = np.array(ids)
            order = np.argsort(uv[ids, 1], kind='stable')
            remap = {int(old): new for new, old in enumerate(ids)}
            cards.append(dict(p=p[ids], uv=uv[ids], n=n[ids], t=t[ids], tri=np.vectorize(remap.get)(np.array(faces[key])), order=order))
    return cards


def main():
    cards = load_cards()
    positions, normals, tangents, uvs, indices = [], [], [], [], []
    offset = 0
    stats = []
    for copy in range(P['copies']):
        for card in cards:
            p, uv = card['p'], card['uv']
            v = uv[:, 1]
            vmin, vmax = v.min(), v.max()
            a, b = p[v <= vmin + 1e-5].mean(0), p[v >= vmax - 1e-5].mean(0)
            if vmax - vmin < 1e-6:
                continue
            root_first = np.linalg.norm(a - centre) <= np.linalg.norm(b - centre)
            t = (v - vmin) / (vmax - vmin) if root_first else (vmax - v) / (vmax - vmin)
            umid = (uv[:, 0].min() + uv[:, 0].max()) / 2
            s = np.sign(uv[:, 0] - umid)
            if vmax - vmin < 1e-6 or not (s > 0).any() or not (s < 0).any():
                continue
            gaps = np.sqrt(((p[s > 0][:, None] - p[s < 0][None]) ** 2).sum(2)).min(1)
            width = float(np.median(gaps))
            span = float(np.linalg.norm(np.diff(p[s > 0][np.argsort(t[s > 0])], axis=0), axis=1).sum())
            R = a if root_first else b
            if copy:
                source = R
                back = abs(math.atan2(R[0], R[2] - centre[2])) > 1.15
                # Devant, une racine ne descend jamais sous sa lisière : elle tomberait sur le visage.
                R = R + rng.normal(0, .011 if back else .005, 3)
                if not back:
                    R[1] = max(R[1], source[1])
                if back:
                    # Copies arrière étalées en azimut : elles ferment l'axe et les flancs sans suivre les cartes source.
                    turn = float(rng.normal(0, .13))
                    x, z = R[0], R[2] - centre[2]
                    R = np.array([x * math.cos(turn) + z * math.sin(turn), R[1], centre[2] - x * math.sin(turn) + z * math.cos(turn)])
                R = centre + (R - centre) / np.linalg.norm(R - centre) * float(scalp_radius((R - centre) / np.linalg.norm(R - centre)))
            seed = rng.normal(0, 1, 3)
            seed[1] = rng.uniform(-1, 1)
            length = span * rng.uniform(1.25, 1.6) if span > .12 else span * 1.1
            line, arc, side, behind = path(R, length, seed)
            if behind and span > .12:
                length = span * rng.uniform(1.5, 1.85)  # l'ourlet arrière reste fermé
            floor = np.flatnonzero(line[:, 1] < P['floor'] + rng.uniform(0, .022))
            length = min(length, arc[floor[0]] if len(floor) else arc[-1])
            q = np.interp(t * length, arc, np.arange(len(arc)))
            base, frac = np.minimum(q.astype(int), len(line) - 2), (q % 1)[:, None]
            centre_line = line[base] * (1 - frac) + line[base + 1] * frac
            tangent = line[base + 1] - line[base]
            tangent /= np.linalg.norm(tangent, axis=1, keepdims=True).clip(1e-9)
            radial = centre_line - centre
            radial[:, 1] *= .25
            radial /= np.linalg.norm(radial, axis=1, keepdims=True).clip(1e-9)
            across = np.cross(tangent, radial)
            across /= np.linalg.norm(across, axis=1, keepdims=True).clip(1e-9)
            normal = np.cross(across, tangent)
            # Sens d'origine : U de l'atlas le long de `across`, poignée du repère conservée.
            du0 = p[s > 0].mean(0) - p[s < 0].mean(0)
            order = np.argsort(t)
            dv0 = p[order[-1]] - p[order[0]]
            dir_v = np.sign(np.dot(dv0, b - a if root_first else a - b)) or 1.
            handed = np.sign(np.dot(np.cross(card['n'][0], card['t'][0, :3]) * card['t'][0, 3], (b - a))) or 1.
            vertex = centre_line + across * (s * width * P['width'] * .5 * (1 + .35 * np.sin(t * np.pi)))[:, None]
            outward = vertex - centre
            reach = np.linalg.norm(outward, axis=1)
            facing = outward / reach[:, None]
            on_skull = np.arccos(np.clip(facing[:, 1], -1, 1)) < 1.85
            floor_radius = scalp_radius(facing) + VERTEX_CLEARANCE
            vertex = np.where((on_skull & (reach < floor_radius))[:, None], centre + facing * floor_radius[:, None], vertex)
            tangent_attr = across
            bitangent_v = tangent * (1 if root_first else -1)
            w = np.full(len(p), card['t'][0, 3])
            flip = np.sign((np.cross(normal, tangent_attr) * w[:, None] * bitangent_v).sum(1)) * handed
            normal = normal * flip[:, None]
            positions.append(vertex)
            normals.append(normal)
            tangents.append(np.c_[tangent_attr, w])
            uvs.append(uv)
            indices.append(card['tri'] + offset)
            offset += len(p)
            stats.append((side, length))
    positions = np.concatenate(positions)
    normals = np.concatenate(normals)
    tangents = np.concatenate(tangents)
    uvs = np.concatenate(uvs)
    indices = np.concatenate(indices)
    print('Cartes', len(stats), 'triangles', len(indices), 'y', round(float(positions[:, 1].min()), 3), round(float(positions[:, 1].max()), 3), 'x', positions[:, 0].min().round(3), positions[:, 0].max().round(3))
    write(positions, normals, tangents, uvs, indices)


def write(positions, normals, tangents, uvs, indices):
    chunks = [(positions / .01).astype(np.float32).tobytes(), normals.astype(np.float32).tobytes(), tangents.astype(np.float32).tobytes(), uvs.astype(np.float32).tobytes(), indices.astype(np.uint32).tobytes()]
    binary, views = b'', []
    for chunk in chunks:
        views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(chunk)})
        binary += chunk + b'\0' * (-len(chunk) % 4)
    n = len(positions)
    p = positions / .01
    gltf = {'asset': {'version': '2.0', 'generator': 'guided-cards-v1'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
            'nodes': [{'name': STYLE, 'mesh': 0, 'scale': [.01, .01, .01]}],
            'materials': [{'name': 'hair'}],
            'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TANGENT': 2, 'TEXCOORD_0': 3}, 'indices': 4, 'material': 0}]}],
            'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': n, 'type': 'VEC3', 'min': p.min(0).tolist(), 'max': p.max(0).tolist()},
                          {'bufferView': 1, 'componentType': 5126, 'count': n, 'type': 'VEC3'}, {'bufferView': 2, 'componentType': 5126, 'count': n, 'type': 'VEC4'},
                          {'bufferView': 3, 'componentType': 5126, 'count': n, 'type': 'VEC2'}, {'bufferView': 4, 'componentType': 5125, 'count': int(indices.size), 'type': 'SCALAR'}],
            'bufferViews': views, 'buffers': [{'byteLength': len(binary)}]}
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    data = struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(binary), 0x004E4942) + binary
    name = STYLE + '.' + hashlib.sha256(data).hexdigest()[:10] + '.glb'
    existing = manifest['styles'].get(STYLE)
    if existing:
        if existing['geometry'] != name:
            raise SystemExit(f'{STYLE} existe déjà avec {existing["geometry"]} : un nouveau lot doit porter un nouveau nom.')
        print('Déjà présent', name)
        return
    (folder / name).write_bytes(data)
    entry = {**source, 'sourceName': 'Hair_L_Straight / cartes reposées sur guides (guided-cards-v1)', 'geometry': name, 'guidedBatch': '20261108', 'triangles': int(indices.size // 3),
             'rendering': {'cardCopies': P['copies'], 'fibreScale': .5}}
    entry['files'] = {name: {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}, source['attribute']: source['files'][source['attribute']], source['tangent']: source['files'][source['tangent']]}
    manifest['styles'][STYLE] = entry
    (folder / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
    print('Écrit', name, round(len(data) / 1e6, 1), 'Mo')


main()
