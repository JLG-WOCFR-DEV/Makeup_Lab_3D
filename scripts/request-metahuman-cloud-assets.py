"""Request Epic's neutral character rig and 2K texture sources through its supported API.

No credentials are read or supplied. EOS owns any interactive sign-in flow.
The original character file is backed up before the request, on the NVMe.
"""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import os
import shutil
import unreal

root = Path(__file__).resolve().parents[1]
name = os.environ.get('MAKEUP_CHARACTER', 'MakeupNeutral')
# MakeupNeutral keeps its historical report paths; preset faces have their own folder.
reports = root / 'pipeline/metahuman' if name == 'MakeupNeutral' else root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman' if name == 'MakeupNeutral' else root / 'assets-source/metahuman/faces' / name
report_path = reports / 'cloud-assets.json'
character_file = root / f'pipeline/metahuman/MakeupAvatarLab/Content/Characters/MetaHumans/{name}.uasset'
run_id = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
backup = sources / 'backups' / run_id / character_file.name
backup.parent.mkdir(parents=True, exist_ok=False)
shutil.copy2(character_file, backup)
report = {
    'started_at': datetime.now(timezone.utc).isoformat(),
    'engine': unreal.SystemLibrary.get_engine_version(),
    'character': f'/Game/Characters/MetaHumans/{name}.{name}',
    'backup': str(backup),
    'backup_sha256': hashlib.sha256(backup.read_bytes()).hexdigest(),
    'saved': False, 'stage': 'loading',
    'credentials_supplied_by_script': False,
    'rig_requested': False, 'texture_sources_requested': False,
    'rig_success_verified': False,
    'note': 'Rig state is native-only in Python 5.8; a later successful DCC export must verify the rig prerequisite.',
}


def checkpoint(stage):
    report['stage'] = stage
    report['updated_at'] = datetime.now(timezone.utc).isoformat()
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    unreal.log('MAKEUP_CLOUD_STAGE=' + stage)


checkpoint('loading')
character = unreal.load_asset(report['character'])
if character is None or character.get_class().get_name() != 'MetaHumanCharacter':
    raise RuntimeError('Personnage MetaHuman attendu absent ; aucune création implicite.')
subsystem = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
if not subsystem.try_add_object_to_edit(character):
    raise RuntimeError('Impossible d’ouvrir le personnage pour édition.')
try:
    report['rig_requested'] = True
    checkpoint('requesting_rig')
    rig_params = unreal.MetaHumanCharacterAutoRiggingRequestParams()
    rig_params.blocking = True
    rig_params.report_progress = False
    rig_params.rig_type = unreal.MetaHumanRigType.JOINTS_ONLY
    subsystem.request_auto_rigging(character, rig_params)
    # A void return is not a success assertion; persist even if only the rig succeeded.
    report['rig_call_returned'] = True
    report['saved_after_rig'] = bool(unreal.EditorAssetLibrary.save_loaded_asset(character, False))
    checkpoint('requesting_textures')
    texture_params = unreal.MetaHumanCharacterTextureRequestParams()
    texture_params.blocking = True
    texture_params.report_progress = False
    report['texture_sources_requested'] = True
    checkpoint('requesting_textures')
    subsystem.request_texture_sources(character, texture_params)
    report['has_high_resolution_textures'] = bool(character.get_editor_property('has_high_resolution_textures'))
    report['face_texture_types'] = [str(k) for k in character.get_editor_property('synthesized_face_textures_info')]
    report['body_texture_types'] = [str(k) for k in character.get_editor_property('high_res_body_textures_info')]
    report['saved'] = bool(unreal.EditorAssetLibrary.save_loaded_asset(character, False)) and report['has_high_resolution_textures']
    report['file_bytes'] = character_file.stat().st_size
    report['file_sha256'] = hashlib.sha256(character_file.read_bytes()).hexdigest()
    report['completed_at'] = datetime.now(timezone.utc).isoformat()
    checkpoint('textures_saved' if report['saved'] else 'cloud_prerequisite_failed')
    if not report['saved']:
        raise RuntimeError('Les sources haute résolution ne sont pas présentes après la requête Epic.')
except Exception as error:
    report['error'] = str(error)
    checkpoint('failed')
    raise
finally:
    if subsystem.is_object_added_for_editing(character):
        subsystem.remove_object_to_edit(character)
