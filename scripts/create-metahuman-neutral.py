"""Create a local neutral character after API qualification; no rig/cloud export request."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import unreal

root = Path(__file__).resolve().parents[1]
asset_path = '/Game/Characters/MetaHumans/MakeupNeutral'
created = not unreal.EditorAssetLibrary.does_asset_exist(asset_path)
if created:
    character = unreal.AssetToolsHelpers.get_asset_tools().create_asset(
        asset_name='MakeupNeutral', package_path='/Game/Characters/MetaHumans',
        asset_class=unreal.MetaHumanCharacter,
        factory=unreal.new_object(type=unreal.MetaHumanCharacterFactoryNew),
    )
    if character is None:
        raise RuntimeError('La factory MetaHuman n’a pas créé de personnage.')
    # The installed 5.8 header defaults foundation off and eye/blush/lip makeup to None.
    character.makeup_settings = unreal.MetaHumanCharacterMakeupSettings()
else:
    character = unreal.load_asset(asset_path)
if character is None or character.get_class().get_name() != 'MetaHumanCharacter':
    raise RuntimeError('Un asset incompatible occupe ce chemin ; aucune substitution.')
if not unreal.EditorAssetLibrary.save_loaded_asset(character, False):
    raise RuntimeError('La sauvegarde de l’asset MetaHuman a échoué.')
saved = root / 'pipeline/metahuman/MakeupAvatarLab/Content/Characters/MetaHumans/MakeupNeutral.uasset'
if not saved.is_file():
    raise RuntimeError('Le fichier uasset attendu est absent après sauvegarde.')
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'engine': unreal.SystemLibrary.get_engine_version(),
    'asset_path': character.get_path_name(),
    'saved': True,
    'created_in_this_run': created,
    'makeup_reset_to_defaults': created,
    'file': str(saved), 'bytes': saved.stat().st_size,
    'sha256': hashlib.sha256(saved.read_bytes()).hexdigest(),
    'cloud_requested': False, 'rig_requested': False, 'highres_requested': False,
    'web_export_created': False,
}
output = root / 'pipeline/metahuman/character-created.json'
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
unreal.log('MAKEUP_METAHUMAN_CREATED=' + str(output))
