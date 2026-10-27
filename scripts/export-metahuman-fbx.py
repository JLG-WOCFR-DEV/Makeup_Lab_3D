"""Convert saved skeletal assets with commandlet rendering enabled and material baking disabled."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import os
import unreal

root = Path(__file__).resolve().parents[1]
name = os.environ.get('MAKEUP_CHARACTER', 'MakeupNeutral')
# MakeupNeutral keeps its historical report paths; preset faces have their own folder.
reports = root / 'pipeline/metahuman' if name == 'MakeupNeutral' else root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman' if name == 'MakeupNeutral' else root / 'assets-source/metahuman/faces' / name
stage = json.loads((reports / 'geometry-stage.json').read_text())
command_line = unreal.SystemLibrary.get_command_line().lower()
if 'nullrhi' in command_line or 'allowcommandletrendering' not in command_line:
    raise RuntimeError('Le convertisseur FBX 5.8.4 nécessite --render pour préparer ses données de mesh.')
if not unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).load_level('/Engine/Maps/Entry'):
    raise RuntimeError('Le niveau minimal nécessaire au convertisseur FBX ne se charge pas.')
run_id = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
destination = sources / ('fbx-' + run_id)
destination.mkdir(parents=True, exist_ok=False)
exports = []
for item in stage['assets']:
    asset_file = Path(item['uasset']).resolve()
    if not asset_file.is_relative_to(root / 'pipeline/metahuman/MakeupAvatarLab/Content'):
        raise RuntimeError('Source uasset hors du projet.')
    if hashlib.sha256(asset_file.read_bytes()).hexdigest() != item['sha256']:
        raise RuntimeError('Le maillage source a changé depuis la phase géométrique.')
    mesh = unreal.load_asset(item['asset'])
    if mesh is None or mesh.get_class().get_name() != 'SkeletalMesh':
        raise RuntimeError('Le maillage sauvegardé ne se recharge pas comme SkeletalMesh.')
    filename = destination / (mesh.get_name() + '.fbx')
    options = unreal.FbxExportOption()
    options.bake_material_inputs = unreal.FbxMaterialBakeMode.DISABLED
    options.level_of_detail = False
    options.export_morph_targets = False
    task = unreal.AssetExportTask()
    task.object = mesh
    task.filename = str(filename)
    task.automated = True
    task.prompt = False
    task.replace_identical = False
    task.exporter = unreal.SkeletalMeshExporterFBX()
    task.options = options
    if not unreal.Exporter.run_asset_export_task(task) or not filename.is_file() or filename.stat().st_size == 0:
        raise RuntimeError('Le FBX attendu est absent ou vide.')
    exports.append({'asset': item['asset'], 'file': str(filename), 'bytes': filename.stat().st_size, 'sha256': hashlib.sha256(filename.read_bytes()).hexdigest()})
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'engine': unreal.SystemLibrary.get_engine_version(),
    'saved': True, 'exports': exports,
    'mode': 'commandlet with Metal rendering enabled, material baking disabled, LOD0',
    'cloud_requested': False, 'skin_textures_exported': False, 'web_export_created': False,
}
(reports / 'geometry-export.json').write_text(json.dumps(report, indent=2) + '\n')
unreal.log('MAKEUP_METAHUMAN_FBX_EXPORTED')
