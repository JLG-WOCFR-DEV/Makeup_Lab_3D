"""Export installed Epic hair cards only. No character mutation, save, cloud or download."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import unreal

root = Path(__file__).resolve().parents[1]
destination = root / 'assets-source/metahuman/hair-cards-20261024'
destination.mkdir(parents=True, exist_ok=True)
base = '/MetaHumanCharacter/Optional/Grooms/GroomAssets/Hair'
styles = {'bob': 'Hair_S_BobLayered', 'waves': 'Hair_M_Layered', 'bun': 'Hair_S_Updo'}
report = {'saved': False, 'source': 'Epic MetaHuman Creator Core Data / UE 5.8.4',
          'cloud_requested': False, 'styles': {}}

def export(asset, path, exporter, options=None):
    task = unreal.AssetExportTask()
    task.object = asset
    task.filename = str(path)
    task.automated = True
    task.prompt = False
    task.replace_identical = True
    task.exporter = exporter
    if options:
        task.options = options
    if not unreal.Exporter.run_asset_export_task(task) or not path.is_file() or path.stat().st_size == 0:
        raise RuntimeError('Export absent : ' + str(path))
    return {'asset': asset.get_path_name(), 'file': str(path), 'bytes': path.stat().st_size,
            'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}

try:
    unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).load_level('/Engine/Maps/Entry')
    for style, name in styles.items():
        record = {'name': name, 'meshes': [], 'textures': []}
        report['styles'][style] = record
        groom = unreal.load_asset(f'{base}/{name}/{name}')
        if groom:
            record['cards'] = []
            for card in groom.get_editor_property('hair_groups_cards'):
                textures = card.get_editor_property('textures')
                try:
                    invert_uv = card.get_editor_property('bInvertUV')
                except Exception:
                    invert_uv = 'not exposed by Python'
                record['cards'].append({'group': card.get_editor_property('group_index'),
                    'lod': card.get_editor_property('lod_index'), 'invertUV': invert_uv,
                    'layout': str(textures.get_editor_property('layout')),
                    'textures': [t.get_path_name() if t else None for t in textures.get_editor_property('textures')]})
        options = unreal.FbxExportOption()
        options.bake_material_inputs = unreal.FbxMaterialBakeMode.DISABLED
        options.level_of_detail = False
        options.collision = False
        for group in range(4):
            asset_path = f'{base}/{name}/{name}_CardsMesh_Group{group}_LOD0'
            if not unreal.EditorAssetLibrary.does_asset_exist(asset_path):
                continue
            mesh = unreal.load_asset(asset_path)
            record['meshes'].append(export(mesh, destination / f'{style}-group{group}.fbx', unreal.StaticMeshExporterFBX(), options))
        if not record['meshes']:
            raise RuntimeError('Aucun maillage de mèches : ' + name)
        for suffix in ['CardsAtlas_Attribute', 'CardsAtlas_Tangent']:
            texture = unreal.load_asset(f'{base}/{name}/{name}_{suffix}')
            if not texture:
                raise RuntimeError('Texture de mèches absente : ' + name + '/' + suffix)
            result = export(texture, destination / f'{style}-{suffix}.png', unreal.TextureExporterPNG())
            result['srgb'] = texture.get_editor_property('srgb')
            record['textures'].append(result)
        unreal.log('MAKEUP_HAIR_EXPORTED_' + style)
    report['saved'] = True
except Exception as error:
    report['error'] = str(error)
    raise
finally:
    report['completed_at'] = datetime.now(timezone.utc).isoformat()
    name = 'hair-export.json' if report['saved'] else 'hair-export-failure.json'
    (root / 'pipeline/metahuman' / name).write_text(json.dumps(report, indent=2) + '\n')
