"""Export the authorized, cloud-prepared neutral character through Epic's DCC API."""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import os
import unreal

root = Path(__file__).resolve().parents[1]
name = os.environ.get('MAKEUP_CHARACTER', 'MakeupNeutral')
# MakeupNeutral keeps its historical report paths; preset faces have their own folder.
reports = root / 'pipeline/metahuman' if name == 'MakeupNeutral' else root / 'pipeline/metahuman/faces' / name
sources = root / 'assets-source/metahuman' if name == 'MakeupNeutral' else root / 'assets-source/metahuman/faces' / name
cloud_path = reports / 'cloud-assets.json'
cloud = json.loads(cloud_path.read_text())
character_file = root / f'pipeline/metahuman/MakeupAvatarLab/Content/Characters/MetaHumans/{name}.uasset'
if not cloud.get('saved') or not cloud.get('has_high_resolution_textures') or hashlib.sha256(character_file.read_bytes()).hexdigest() != cloud['file_sha256']:
    raise RuntimeError('Le personnage ne correspond pas aux données cloud sauvegardées.')
output = sources / ('dcc-' + datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S'))
output.mkdir(parents=True, exist_ok=False)
report_path = reports / 'dcc-export.json'
report = {'started_at': datetime.now(timezone.utc).isoformat(), 'engine': unreal.SystemLibrary.get_engine_version(),
    'character': cloud['character'], 'character_sha256': cloud['file_sha256'], 'output': str(output),
    'bake_makeup': False, 'cloud_requested': False, 'saved': False, 'stage': 'loading'}

def checkpoint(stage):
    report['stage'] = stage
    report['updated_at'] = datetime.now(timezone.utc).isoformat()
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    unreal.log('MAKEUP_DCC_STAGE=' + stage)

checkpoint('loading')
character = unreal.load_asset(cloud['character'])
subsystem = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
if character is None or not subsystem.try_add_object_to_edit(character):
    raise RuntimeError('Impossible d’ouvrir le personnage pour l’export DCC.')
try:
    if not character.get_editor_property('has_high_resolution_textures'):
        raise RuntimeError('Les textures sources ne sont pas présentes dans l’asset chargé.')
    params = unreal.MetaHumanDCCExportParams()
    params.external_path = str(output)
    params.bake_make_up = False
    params.compress_in_zip_file = False
    checkpoint('exporting')
    unreal.MetaHumanCharacterExportBlueprintLibrary.export_dcc(character, params)
    manifest_path = output / name / 'ExportManifest.json'
    if not manifest_path.is_file():
        raise RuntimeError('L’API DCC n’a pas produit le manifeste final attendu.')
    manifest = json.loads(manifest_path.read_text())
    files = [p for p in output.rglob('*') if p.is_file()]
    dna = [p for p in files if p.suffix.lower() == '.dna' and p.stat().st_size > 0]
    maps = [p for p in files if p.suffix.lower() == '.png' and 'Maps' in p.parts and p.stat().st_size > 0]
    if not dna or not maps:
        raise RuntimeError('L’export DCC est incomplet : DNA ou textures manquants.')
    report.update(saved=True, rig_prerequisite_verified=True, manifest=manifest, files=[
        {'file': str(p), 'bytes': p.stat().st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in files],
        completed_at=datetime.now(timezone.utc).isoformat())
    checkpoint('exported')
    cloud['rig_success_verified'] = True
    cloud['rig_verified_by'] = str(report_path)
    cloud_path.write_text(json.dumps(cloud, ensure_ascii=False, indent=2) + '\n')
except Exception as error:
    report['error'] = str(error)
    checkpoint('failed')
    raise
finally:
    if subsystem.is_object_added_for_editing(character):
        subsystem.remove_object_to_edit(character)
