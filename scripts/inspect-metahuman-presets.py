"""List Epic's local MetaHuman presets and the editor API that applies them; read-only."""
from pathlib import Path
from datetime import datetime, timezone
import json
import unreal

root = Path(__file__).resolve().parents[1]
folder = '/MetaHumanCharacter/Optional/Presets'


def methods(cls):
    return {name: (getattr(cls, name).__doc__ or '')[:1500] for name in dir(cls)
            if not name.startswith('_') and callable(getattr(cls, name, None))}


content = Path('/Volumes/Dev/Unreal-engine/UE_5.8/Engine/Plugins/MetaHuman/MetaHumanCharacter/Content/Optional/Presets')
unreal.AssetRegistryHelpers.get_asset_registry().scan_paths_synchronous([folder], True)
presets = []
for file in sorted(content.glob('*.uasset')):
    path = f'{folder}/{file.stem}.{file.stem}'
    asset = unreal.load_asset(path)
    entry = {'path': path, 'class': asset.get_class().get_name() if asset else None}
    if asset and entry['class'] == 'MetaHumanCharacter':
        for prop in ['has_high_resolution_textures', 'fixed_body_type', 'has_face_dna_blendshapes']:
            try:
                entry[prop] = bool(asset.get_editor_property(prop))
            except Exception as error:  # Property names can differ between engine updates.
                entry[prop] = 'error: ' + str(error)
        try:
            entry['face_texture_types'] = [str(k) for k in asset.get_editor_property('synthesized_face_textures_info')]
        except Exception as error:
            entry['face_texture_types'] = 'error: ' + str(error)
        try:
            entry['skin_settings'] = str(asset.get_editor_property('skin_settings'))[:600]
        except Exception as error:
            entry['skin_settings'] = 'error: ' + str(error)
    presets.append(entry)
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'engine': unreal.SystemLibrary.get_engine_version(),
    'saved': True, 'folder': folder, 'presets': presets,
    'subsystem_methods': methods(unreal.MetaHumanCharacterEditorSubsystem),
    'character_methods': methods(unreal.MetaHumanCharacter),
    'cloud_requested': False, 'character_created': False,
}
output = root / 'pipeline/metahuman/presets-inspection.json'
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
unreal.log('MAKEUP_METAHUMAN_PRESETS=' + str(output))
