"""Duplicate one of Epic's local MetaHuman presets into the project; no cloud request."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import os
import unreal

root = Path(__file__).resolve().parents[1]
name = os.environ['MAKEUP_CHARACTER']
if not name.isidentifier() or name == 'MakeupNeutral':
    raise RuntimeError('Nom de personnage invalide pour un preset.')
preset_folder = '/MetaHumanCharacter/Optional/Presets'
unreal.AssetRegistryHelpers.get_asset_registry().scan_paths_synchronous([preset_folder], True)
preset_path = f'{preset_folder}/{name}.{name}'
preset = unreal.load_asset(preset_path)
if preset is None or preset.get_class().get_name() != 'MetaHumanCharacter':
    raise RuntimeError('Preset MetaHuman local absent : ' + preset_path)
asset_path = '/Game/Characters/MetaHumans/' + name
created = not unreal.EditorAssetLibrary.does_asset_exist(asset_path)
if created:
    character = unreal.EditorAssetLibrary.duplicate_asset(preset_path, asset_path)
else:
    character = unreal.load_asset(asset_path)
if character is None or character.get_class().get_name() != 'MetaHumanCharacter':
    raise RuntimeError('Un asset incompatible occupe ce chemin ; aucune substitution.')
if not unreal.EditorAssetLibrary.save_loaded_asset(character, False):
    raise RuntimeError('La sauvegarde du personnage a échoué.')
saved = root / f'pipeline/metahuman/MakeupAvatarLab/Content/Characters/MetaHumans/{name}.uasset'
if not saved.is_file():
    raise RuntimeError('Le fichier uasset attendu est absent après sauvegarde.')
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'engine': unreal.SystemLibrary.get_engine_version(),
    'preset': preset_path, 'asset_path': character.get_path_name(),
    'saved': True, 'created_in_this_run': created,
    'file': str(saved), 'bytes': saved.stat().st_size,
    'sha256': hashlib.sha256(saved.read_bytes()).hexdigest(),
    'cloud_requested': False, 'rig_requested': False, 'highres_requested': False,
}
output = root / 'pipeline/metahuman/faces' / name / 'character-created.json'
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
unreal.log('MAKEUP_METAHUMAN_PRESET_CREATED=' + str(output))
