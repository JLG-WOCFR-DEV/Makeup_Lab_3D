"""Export installed Epic groom cards (hair, eyebrows) only. No character mutation, save, cloud or download."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import os
import unreal

root = Path(__file__).resolve().parents[1]
base = '/MetaHumanCharacter/Optional/Grooms/GroomAssets/Hair'
# Batches are additive: a new batch never rewrites the qualified files of an older one.
BATCHES = {
    '20261024': {'styles': {'bob': 'Hair_S_BobLayered', 'waves': 'Hair_M_Layered', 'bun': 'Hair_S_Updo'},
                 'lods': [0], 'report': 'hair-export.json'},
    '20261026': {'styles': {
        'pixie': 'Hair_S_Pixie', 'coils': 'Hair_S_Coil', 'cornrows': 'Hair_S_Cornrows',
        'ponytail': 'Hair_S_LowPonytail', 'updo-braids': 'Hair_S_UpdoBraids', 'updo-buns': 'Hair_S_UpdoBuns',
        'bob-bangs': 'Hair_M_BobBangs', 'bob-curly': 'Hair_M_BobCurly', 'side-fringe': 'Hair_M_SideSweptFringe',
        'braids': 'Hair_M_TwistedBraids', 'long-straight': 'Hair_L_Straight', 'long-bangs': 'Hair_L_StraightBangs',
        'long-messy': 'Hair_L_MessyClumps', 'long-afro': 'Hair_L_AfroCurly'},
        'lods': [0, 1], 'report': 'hair-export-20261026.json'},
    # Eyebrow cards for epic-brow-cards-v1: same atlases (Attribute, Tangent) as the hair cards.
    '20261030': {'base': '/MetaHumanCharacter/Optional/Grooms/GroomAssets/Eyebrows', 'styles': {
        'natural': 'Eyebrows_M_Natural', 'fine': 'Eyebrows_M_Fine', 'thin': 'Eyebrows_M_Thin',
        'arch': 'Eyebrows_M_SlightArch', 'full': 'Eyebrows_M_Full', 'thick': 'Eyebrows_M_Thick'},
        'lods': [0], 'report': 'hair-export-20261030.json'},
    # 17 décembre : les autres grooms de sourcils à cartes du plugin. Les « Shaded » (S/M/L) sont exclus :
    # leur aspect vient surtout d'une texture de maquillage de peau que le studio ne reproduit pas.
    '20261217': {'base': '/MetaHumanCharacter/Optional/Grooms/GroomAssets/Eyebrows', 'styles': {
        'dense': 'Eyebrows_M_Dense', 'messy': 'Eyebrows_M_Messy', 'scraggly': 'Eyebrows_M_Scraggly/Eyebrows_L_Scraggly',
        'swept': 'Eyebrows_M_Swept', 'unruly': 'Eyebrows_M_Unruly', 'wide': 'Eyebrows_M_Wide',
        'slit': 'Eyebrows_M_Slit', 'flat-thick': 'Eyebrows_M_FlatThick', 'flat-thin': 'Eyebrows_S_FlatThin'},
        'lods': [0], 'report': 'hair-export-20261217.json'},
}
batch_id = os.environ.get('MAKEUP_HAIR_BATCH', '20261024')
batch = BATCHES[batch_id]
base = batch.get('base', base)
styles = batch['styles']
destination = root / f'assets-source/metahuman/hair-cards-{batch_id}'
destination.mkdir(parents=True, exist_ok=True)
report = {'saved': False, 'source': 'Epic MetaHuman Creator Core Data / UE 5.8.4',
          'cloud_requested': False, 'batch': batch_id, 'styles': {}}

def export(asset, path, exporter, options=None):
    if batch_id != '20261024' and path.exists():
        raise RuntimeError('Fichier déjà exporté, non écrasé : ' + str(path))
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
        # « dossier/préfixe » quand le groom ne porte pas le nom de son dossier (Eyebrows_M_Scraggly).
        folder, prefix = name.split('/') if '/' in name else (name, name)
        groom = unreal.load_asset(f'{base}/{folder}/{prefix}')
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
        for lod in batch['lods']:
            for group in range(4):
                asset_path = f'{base}/{folder}/{prefix}_CardsMesh_Group{group}_LOD{lod}'
                if not unreal.EditorAssetLibrary.does_asset_exist(asset_path):
                    # Eyebrows_M_Dense nomme ses maillages « CardMesh ».
                    asset_path = f'{base}/{folder}/{prefix}_CardMesh_Group{group}_LOD{lod}'
                if not unreal.EditorAssetLibrary.does_asset_exist(asset_path):
                    continue
                mesh = unreal.load_asset(asset_path)
                suffix = '' if lod == 0 else f'-lod{lod}'
                exported = export(mesh, destination / f'{style}-group{group}{suffix}.fbx', unreal.StaticMeshExporterFBX(), options)
                exported['lod'] = lod
                record['meshes'].append(exported)
        if not record['meshes']:
            raise RuntimeError('Aucun maillage de mèches : ' + name)
        for suffix in ['CardsAtlas_Attribute', 'CardsAtlas_Tangent']:
            texture = unreal.load_asset(f'{base}/{folder}/{prefix}_{suffix}')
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
    name = batch['report'] if report['saved'] else batch['report'].replace('.json', '-failure.json')
    (root / 'pipeline/metahuman' / name).write_text(json.dumps(report, indent=2) + '\n')
