"""Convert the exported Epic eyebrow cards for the web (epic-brow-cards-v1), before their fit to each face.

Blender --background --factory-startup --python-exit-code 1 --python prepare-brow-cards.py -- <root> [batch]

Each style becomes a raw GLB (Epic template position, Y-up metres, tangents) and the compact atlases of
the hair cards: Attribute R coverage / G depth / B seed, Tangent RGB fibre direction / A root-to-tip, linear.
scripts/prepare-brow-fit.mjs then lays the cards on each face. Additive: a style already in the manifest is
skipped and no file is overwritten. No Epic source asset, face GLB or saved study is modified.
"""
from pathlib import Path
import hashlib
import json
import sys
import bpy
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
root = Path(args[0]).resolve()
batch = args[1] if len(args) > 1 else '20261030'
source = json.loads((root / 'pipeline/metahuman' / f'hair-export-{batch}.json').read_text())
output = root / 'apps/web-studio/public/assets/avatars/brows'
output.mkdir(exist_ok=True)
manifest_path = output / 'manifest.json'
header = {'version': 1, 'model': 'epic-brow-cards-v1', 'source': source['source'], 'batch': batch,
    'license': 'https://www.metahuman.com/license', 'atlasLayout': 'compact', 'textureColorSpace': 'linear',
    'uvConvention': 'gltf-flipY-false', 'geometry': 'epic-template-metres-y-up', 'styles': {}}
manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else header
prepared = {}
for style, record in source['styles'].items():
    if style in manifest['styles']:
        print('BROW_STYLE_SKIPPED', style)
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for entry in record['meshes']:
        path = Path(entry['file']).resolve()
        if hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']:
            raise RuntimeError('Sourcils modifiés : ' + str(path))
        bpy.ops.import_scene.fbx(filepath=str(path), use_anim=False)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    files = {'geometry': f'{style}.glb', 'attribute': f'{style}-attribute.png', 'tangent': f'{style}-tangent.png'}
    clash = [name for name in files.values() if (output / name).exists()]
    if clash:
        raise SystemExit('Fichiers déjà présents, non écrasés : ' + ', '.join(clash))
    material = bpy.data.materials.new('Epic_Brow_Cards')
    material['makeupSurface'] = 'brows'
    bounds = np.array([[np.inf] * 3, [-np.inf] * 3])
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(material)
        for p in obj.data.polygons:
            p.material_index = 0
        co = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
        # Y-up as exported: (x, z, -y).
        co = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
        bounds = np.array([np.minimum(bounds[0], co.min(0)), np.maximum(bounds[1], co.max(0))])
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(output / files['geometry']), export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True, export_normals=True, export_tangents=True,
        export_texcoords=True, export_skins=False, export_animations=False, export_extras=True,
        export_copyright='Epic Games MetaHuman; https://www.metahuman.com/license')
    for entry in record['textures']:
        path = Path(entry['file']).resolve()
        if hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']:
            raise RuntimeError('Atlas de sourcils modifié : ' + str(path))
        role = 'attribute' if 'Attribute' in path.name else 'tangent'
        img = bpy.data.images.load(str(path), check_existing=False)
        img.colorspace_settings.name = 'Non-Color'
        size = 2048 if role == 'attribute' else 512
        if list(img.size) != [size, size]:
            img.scale(size, size)
        img.filepath_raw = str(output / files[role])
        img.file_format = 'PNG'
        img.save()
        bpy.data.images.remove(img)
    prepared[style] = {'sourceName': record['name'], 'batch': batch, 'lod': 0, **files,
        'templateBounds': bounds.round(5).tolist(),
        'triangles': sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes),
        'files': {name: {'bytes': (output / name).stat().st_size,
                         'sha256': hashlib.sha256((output / name).read_bytes()).hexdigest()} for name in files.values()}}
    print('BROW_STYLE', style, json.dumps({k: v for k, v in prepared[style].items() if k != 'files'}))
if prepared:
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else header
    for style, entry in prepared.items():
        if style in manifest['styles']:
            raise SystemExit('Style ajouté entre-temps : ' + style)
        manifest['styles'][style] = entry
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
