"""Export the neutral head geometry locally; high-resolution skin/DCC export is a later step."""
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
character = unreal.load_asset('/Game/Characters/MetaHumans/' + name)
if character is None:
    raise RuntimeError('Créer le personnage neutre avant cet export.')
subsystem = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
if not subsystem.try_add_object_to_edit(character):
    raise RuntimeError('Impossible d’ouvrir le personnage pour l’export géométrique.')
run_id = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
package_path = f'/Game/Exports/{name}_' + run_id
try:
    params = unreal.MetaHumanGeometryExportParams()
    params.project_path = package_path
    params.head_skeletal_mesh = True
    params.body_skeletal_mesh = False
    params.full_body_skeletal_mesh = False
    params.overwrite_existing_assets = False
    unreal.MetaHumanCharacterExportBlueprintLibrary.export_geometry(character, params)
    assets = []
    for path in unreal.EditorAssetLibrary.list_assets(package_path, True, False):
        mesh = unreal.load_asset(path)
        if mesh is None or mesh.get_class().get_name() != 'SkeletalMesh':
            continue
        if not unreal.EditorAssetLibrary.save_loaded_asset(mesh, False):
            raise RuntimeError('La sauvegarde du maillage exporté a échoué.')
        asset_file = root / 'pipeline/metahuman/MakeupAvatarLab/Content' / (path.removeprefix('/Game/').split('.')[0] + '.uasset')
        assets.append({'asset': path, 'uasset': str(asset_file), 'bytes': asset_file.stat().st_size, 'sha256': hashlib.sha256(asset_file.read_bytes()).hexdigest()})
    if not assets:
        raise RuntimeError('Aucun SkeletalMesh exporté ; consulter le log MetaHuman.')
    report = {
        'completed_at': datetime.now(timezone.utc).isoformat(),
        'engine': unreal.SystemLibrary.get_engine_version(),
        'saved': True, 'package_path': package_path, 'assets': assets,
        'cloud_requested': False, 'skin_textures_exported': False,
        'materials': 'topologie de contrôle, sans peau haute résolution',
        'web_export_created': False,
    }
    output = reports / 'geometry-stage.json'
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    unreal.log('MAKEUP_METAHUMAN_GEOMETRY=' + str(output))
finally:
    if subsystem.is_object_added_for_editing(character):
        subsystem.remove_object_to_edit(character)
