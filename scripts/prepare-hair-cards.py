"""Fit the exported Epic hair cards to MakeupNeutral in an isolated Blender process.

Blender --background --factory-startup --python-exit-code 1 --python prepare-hair-cards.py
    -- <root> [batch] [style ...] [--dry-run]

Linear compact atlas: Attribute.R coverage / G depth / B seed;
Tangent.RGB tangent-space fibre direction / A root-to-tip coordinate.
Additive: a style already in the manifest is skipped and an existing file is never
overwritten (the qualified 20261024 files stay byte-identical).
No Epic source asset, face UV or saved study is modified.
"""
from pathlib import Path
import hashlib
import json
import math
import sys
import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
root = Path(args[0]).resolve()
positional = [a for a in args[1:] if not a.startswith('--')]
batch = positional[0] if positional else '20261024'
only = set(positional[1:])
dry_run = '--dry-run' in args
report = 'hair-export.json' if batch == '20261024' else f'hair-export-{batch}.json'
source = json.loads((root / 'pipeline/metahuman' / report).read_text())
profile = json.loads((root / 'apps/web-studio/src/hair-profile.json').read_text())
centre = Vector((0, 1.632, .021))
grid = np.array(profile['points']).reshape(profile['rows'] + 1, profile['columns'] + 1, 3)
grid_radius = np.linalg.norm(grid - np.array(centre), axis=2)
# The first batch was placed by eye per groom template; later grooms use fit_height.
MANUAL_HEIGHT = {'bob': .13, 'waves': -.008, 'bun': .15}
# Styles whose LOD0 is too heavy for the browser use Epic's LOD1 instead (none so far).
LOD = {}
# Exported but not offered: without Epic's helmet the twisted braids leave a bare
# scalp, and the high bun duplicates the qualified one (see the 2026-10-26 report).
EXCLUDED = {'braids', 'updo-buns'}

def scalp_point(theta, polar):
    u = ((theta + math.pi)/(2*math.pi) % 1) * profile['columns']
    v = max(0, min(profile['rows']-.00001, polar/profile['maxPolar']*profile['rows']))
    x, y = int(u), int(v)
    result = Vector((0, 0, 0))
    for dy in range(2):
        for dx in range(2):
            weight = (u-x if dx else 1-u+x) * (v-y if dy else 1-v+y)
            i = ((y+dy)*(profile['columns']+1)+x+dx)*3
            result += Vector(profile['points'][i:i+3])*weight
    return result

def scalp_gap(points):
    """Signed radial distance of Y-up points to the scalp profile, and their polar angle."""
    delta = points - np.array(centre)
    radius = np.linalg.norm(delta, axis=1)
    polar = np.arccos(np.clip(delta[:, 1] / radius, -1, 1))
    u = ((np.arctan2(delta[:, 0], delta[:, 2]) + math.pi) / (2 * math.pi) % 1) * profile['columns']
    v = np.clip(polar / profile['maxPolar'] * profile['rows'], 0, profile['rows'] - 1e-5)
    x, y = np.floor(u).astype(int), np.floor(v).astype(int)
    fx, fy, x1 = u - x, v - y, np.minimum(x + 1, profile['columns'])
    scalp = (grid_radius[y, x] * (1-fx) * (1-fy) + grid_radius[y, x1] * fx * (1-fy) +
             grid_radius[y+1, x] * (1-fx) * fy + grid_radius[y+1, x1] * fx * fy)
    return radius - scalp, polar

def card_ends(obj):
    """World Y-up positions of each card's two ends. In Blender V is 1 - glTF V:
    Blender V-max is the glTF V-min end that hair-motion.ts anchors as the root."""
    mesh = obj.data
    count = len(mesh.vertices)
    co = np.empty(count * 3)
    mesh.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3) @ np.array(obj.matrix_world)[:3, :3].T + np.array(obj.matrix_world)[:3, 3]
    co = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    v = np.zeros(count)
    loops = np.empty(len(mesh.loops), dtype=np.int64)
    mesh.loops.foreach_get('vertex_index', loops)
    uv = np.empty(len(mesh.loops) * 2)
    mesh.uv_layers[0].data.foreach_get('uv', uv)
    v[loops] = uv[1::2]
    parent = np.arange(count)
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    edges = np.empty(len(mesh.edges) * 2, dtype=np.int64)
    mesh.edges.foreach_get('vertices', edges)
    for a, b in edges.reshape(-1, 2):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    labels = np.array([find(i) for i in range(count)])
    order = np.argsort(labels, kind='stable')
    splits = np.flatnonzero(np.diff(labels[order])) + 1
    roots, tips = [], []
    for card in np.split(order, splits):
        top, bottom = v[card].max(), v[card].min()
        roots.append(co[card[v[card] >= top - 1e-5]].mean(0))
        tips.append(co[card[v[card] <= bottom + 1e-5]].mean(0))
    return np.array(roots), np.array(tips)

def fit_height(roots, low=-.002, high=.006):
    """Mode of the card roots: the offset that lays most of them in a thin band over
    the scalp. Cards of a knot or a ponytail start away from the scalp and are ignored."""
    best = None
    for offset in np.arange(-.10, .30, .001):
        points = roots + np.array([0, offset, 0])
        gap, polar = scalp_gap(points)
        keep = (points[:, 1] > 1.55) & (polar < 1.85)
        score = int(((gap > low) & (gap < high) & keep).sum())
        if best is None or score > best[0]:
            best = (score, round(float(offset), 3))
    if best is None or best[0] < 20:
        raise RuntimeError('Racines introuvables près du crâne.')
    return best[1]

output = root / 'apps/web-studio/public/assets/avatars/makeup-neutral/hair'
output.mkdir(exist_ok=True)
fixtures = root / f'assets-source/metahuman/hair-cards-{batch}'
manifest_path = output / 'manifest.json'
header = {'version': 1, 'model': 'epic-hair-cards-v1', 'source': source['source'],
    'license': 'https://www.metahuman.com/license', 'atlasLayout': 'compact',
    'textureColorSpace': 'linear', 'uvConvention': 'gltf-flipY-false', 'styles': {},
    'fit': {'avatar': profile['source'], 'sha256': profile['sha256'],
            'method': 'template-height-and-scalp-clearance-v1', 'clearanceMetres': .0015}}
existing = json.loads(manifest_path.read_text()) if manifest_path.exists() else header
if existing['fit']['sha256'] != profile['sha256']:
    raise SystemExit('Manifest de coiffures ajusté pour un autre avatar.')
prepared = {}
for style, record in source['styles'].items():
    if only and style not in only or style in EXCLUDED:
        continue
    if style in existing['styles'] and not dry_run:
        print('HAIR_STYLE_SKIPPED', style, 'déjà dans le manifest')
        continue
    lod = LOD.get(style, 0)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for entry in record['meshes']:
        if entry.get('lod', 0) != lod:
            continue
        path = Path(entry['file'])
        assert hashlib.sha256(path.read_bytes()).hexdigest() == entry['sha256']
        bpy.ops.import_scene.fbx(filepath=str(path), use_anim=False)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    ends = [card_ends(obj) for obj in meshes]
    roots, tips = np.concatenate([e[0] for e in ends]), np.concatenate([e[1] for e in ends])
    automatic = fit_height(roots)
    height_offset = MANUAL_HEIGHT.get(style, automatic)
    shift = np.array([0, height_offset, 0])
    root_gap, _ = scalp_gap(roots + shift)
    tip_gap, _ = scalp_gap(tips + shift)
    # Share of cards whose anchored end (glTF V-min) is the one nearer the scalp.
    root_at_v_min = float((root_gap <= tip_gap).mean())
    print('HAIR_FIT', style, json.dumps({'lod': lod, 'automatic': automatic, 'used': height_offset,
        'cards': len(roots), 'rootAtVMin': round(root_at_v_min, 4),
        'rootGapQuantiles': np.quantile(root_gap, [.05, .25, .5, .75]).round(4).tolist()}))
    if dry_run:
        continue
    files = {'geometry': style + '.glb', 'attribute': style + '-attribute.png', 'tangent': style + '-tangent.png'}
    clash = [name for name in files.values() if (output / name).exists()]
    if clash:
        raise SystemExit('Fichiers déjà présents, non écrasés : ' + ', '.join(clash))
    adjusted = 0
    maximum_clearance = 0
    for obj in meshes:
        inverse = obj.matrix_world.inverted()
        for vertex in obj.data.vertices:
            p = obj.matrix_world @ vertex.co
            point = Vector((p.x, p.z + height_offset, -p.y))
            delta = point - centre
            radius = delta.length
            polar = math.acos(max(-1, min(1, delta.y/radius)))
            if point.y > 1.60 and polar < 1.85:
                target = (scalp_point(math.atan2(delta.x, delta.z), polar)-centre).length + .0015
                clearance = min(.03, max(0, target-radius))
                if clearance:
                    point += delta.normalized()*clearance
                    adjusted += 1
                    maximum_clearance = max(maximum_clearance, clearance)
            vertex.co = inverse @ Vector((point.x, -point.z, point.y))
        obj.data.update()
    bpy.context.view_layer.update()
    material = bpy.data.materials.new('Epic_Hair_Cards')
    material.use_nodes = True
    material['makeupSurface'] = 'hair'
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(material)
        for p in obj.data.polygons:
            p.material_index = 0
        obj.select_set(True)
    glb = output / files['geometry']
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True, export_normals=True, export_tangents=True,
        export_texcoords=True, export_skins=False, export_animations=False, export_extras=True,
        export_copyright='Epic Games MetaHuman; https://www.metahuman.com/license')
    texture_stats = {}
    for entry in record['textures']:
        path = Path(entry['file'])
        assert hashlib.sha256(path.read_bytes()).hexdigest() == entry['sha256']
        role = 'attribute' if 'Attribute' in path.name else 'tangent'
        img = bpy.data.images.load(str(path), check_existing=False)
        img.colorspace_settings.name = 'Non-Color'
        original = list(img.size)
        size = 4096 if role == 'attribute' else 512
        img.scale(size, size)
        arr = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        pixels = arr.reshape(-1, 4)
        if role == 'attribute':
            # Offline fixture only: browser picking reads the same red channel
            # directly from PNG. Flip rows from Blender's bottom-up pixel buffer.
            mask = np.rint(pixels[:, 0].reshape(size, size)[::-1] * 255).astype(np.uint8)
            (fixtures / (style + '-coverage.r8')).write_bytes(mask.tobytes())
        texture_stats[role] = {'original': original, 'size': list(img.size),
            'min': pixels.min(axis=0).tolist(), 'max': pixels.max(axis=0).tolist(),
            'mean': pixels.mean(axis=0).tolist()}
        dest = output / files[role]
        img.filepath_raw = str(dest)
        img.file_format = 'PNG'
        img.save()
        bpy.data.images.remove(img)
    prepared[style] = {'sourceName': record['name'], 'batch': batch, 'lod': lod, **files,
        'fit': {'heightOffsetMetres': height_offset, 'heightMethod': 'manual' if style in MANUAL_HEIGHT else 'root-mode-band-v1',
                'verticesAdjusted': adjusted, 'maxClearanceMetres': maximum_clearance},
        'motion': {'cards': len(roots), 'rootAtVMin': root_at_v_min},
        'triangles': sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in meshes),
        'textureStats': texture_stats,
        'files': {name: {'bytes': (output / name).stat().st_size,
                       'sha256': hashlib.sha256((output / name).read_bytes()).hexdigest()} for name in files.values()}}
    print('HAIR_STYLE', style, json.dumps({k: v for k, v in prepared[style].items() if k != 'textureStats'}))
if prepared:
    # Re-read just before writing: entries of other styles are kept as they are.
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else header
    for style, entry in prepared.items():
        if style in manifest['styles']:
            raise SystemExit('Style ajouté entre-temps : ' + style)
        manifest['styles'][style] = entry
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
