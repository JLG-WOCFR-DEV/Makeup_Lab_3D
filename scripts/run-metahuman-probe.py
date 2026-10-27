#!/usr/bin/env python3
"""Run the isolated Unreal API probe with explicit external DDC/Zen paths."""
from pathlib import Path
import argparse
import json
import os
import plistlib
import subprocess
import time

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--check-only', action='store_true')
parser.add_argument('--wait-install-seconds', type=int, default=0)
actions = parser.add_mutually_exclusive_group()
actions.add_argument('--create-neutral', action='store_true')
actions.add_argument('--export-geometry', action='store_true')
actions.add_argument('--export-fbx', action='store_true')
actions.add_argument('--request-cloud-assets', action='store_true')
actions.add_argument('--export-dcc', action='store_true')
actions.add_argument('--inspect-presets', action='store_true')
actions.add_argument('--create-from-preset', action='store_true')
parser.add_argument('--character', default='MakeupNeutral', help='Project character; a preset name for --create-from-preset.')
parser.add_argument('--render', action='store_true', help='Use Metal rendering for full-editor export; default uses SlateNullRenderer.')
args = parser.parse_args()
if not args.character.isidentifier():
    parser.error('Nom de personnage invalide.')
if args.create_from_preset and args.character == 'MakeupNeutral':
    parser.error('--create-from-preset attend le nom d’un preset Epic.')
# MakeupNeutral keeps its historical report paths; preset faces have their own folder.
reports = root / 'pipeline/metahuman' if args.character == 'MakeupNeutral' else root / 'pipeline/metahuman/faces' / args.character
if args.export_fbx and not args.render:
    parser.error('L’export FBX 5.8.4 nécessite --render.')
if args.export_dcc and not args.render:
    parser.error('L’export DCC 5.8.4 nécessite --render pour la cuisson des textures et la vignette.')
full_editor = args.export_geometry or args.request_cloud_assets or args.export_dcc
volume = Path('/Volumes/Dev')
if not os.path.ismount(volume):
    raise SystemExit('Le NVMe /Volumes/Dev doit être monté.')
manifests = volume / 'Unreal/UserData/Epic/EpicGamesLauncher/Data/Manifests'
deadline = time.monotonic() + min(max(args.wait_install_seconds, 0), 600)
while True:
    installed = []
    for path in manifests.glob('*.item'):
        try:
            item = json.loads(path.read_text())
        except (OSError, ValueError):
            continue  # The Launcher can still be writing a manifest atomically.
        if item.get('AppName') == 'UE_5.8' and not item.get('bIsIncompleteInstall', True):
            installed.append(item)
    if installed or time.monotonic() >= deadline:
        break
    time.sleep(5)
if len(installed) != 1:
    raise SystemExit('Installation UE_5.8 non terminée ou ambiguë ; aucune exécution.')
engine = Path(installed[0]['InstallLocation']).resolve()
project = root / 'pipeline/metahuman/MakeupAvatarLab/MakeupAvatarLab.uproject'
ddc = volume / 'Caches/UnrealEngine/DDC'
zen = volume / 'Caches/UnrealEngine/ZenData'
for path in [engine, project, ddc, zen]:
    if not path.resolve().is_relative_to(volume.resolve()) or not path.exists():
        raise SystemExit(f'Emplacement externe absent ou incorrect : {path}')
binary = engine / 'Engine/Binaries/Mac/UnrealEditor-Cmd'
if full_editor:
    app = engine / 'Engine/Binaries/Mac/UnrealEditor.app'
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    binary = app / 'Contents/MacOS' / info['CFBundleExecutable']
if not binary.is_file():
    raise SystemExit('UnrealEditor-Cmd absent ; aucune exécution.')
if args.create_neutral or args.create_from_preset or args.export_geometry or args.export_fbx or args.request_cloud_assets or args.export_dcc:
    proof = root / 'pipeline/metahuman/engine-probe.json'
    if not proof.is_file() or not json.loads(proof.read_text()).get('required_available'):
        raise SystemExit('Qualifier l’API installée avant la création du personnage.')
if args.export_fbx and not (reports / 'geometry-stage.json').is_file():
    raise SystemExit('Sauvegarder la géométrie avant le batch FBX.')
script = 'export-metahuman-fbx.py' if args.export_fbx else ('export-metahuman-geometry.py' if args.export_geometry else ('create-metahuman-neutral.py' if args.create_neutral else 'probe-metahuman.py'))
report_name = 'geometry-export.json' if args.export_fbx else ('geometry-stage.json' if args.export_geometry else ('character-created.json' if args.create_neutral else 'engine-probe.json'))
log_name = 'MakeupMetaHumanFBX.log' if args.export_fbx else ('MakeupMetaHumanGeometry.log' if args.export_geometry else ('MakeupMetaHumanCreate.log' if args.create_neutral else 'MakeupMetaHumanProbe.log'))
if args.request_cloud_assets:
    script, report_name, log_name = 'request-metahuman-cloud-assets.py', 'cloud-assets.json', 'MakeupMetaHumanCloud.log'
if args.export_dcc:
    script, report_name, log_name = 'export-metahuman-dcc.py', 'dcc-export.json', 'MakeupMetaHumanDCC.log'
if args.inspect_presets:
    script, report_name, log_name = 'inspect-metahuman-presets.py', 'presets-inspection.json', 'MakeupMetaHumanPresets.log'
if args.create_from_preset:
    script, report_name, log_name = 'create-metahuman-from-preset.py', 'character-created.json', 'MakeupMetaHumanPreset.log'
if args.character != 'MakeupNeutral':
    log_name = log_name.removesuffix('.log') + '-' + args.character + '.log'
log = project.parent / 'Saved/Logs' / log_name
command = [str(binary), str(project)]
if full_editor:
    # Geometry Export posts Slate notifications and cannot run as a commandlet in 5.8.4.
    command += ['/Engine/Maps/Entry', f'-ExecutePythonScript={root / "scripts" / script}']
    if not args.render:
        command.append('-nullrhi')
else:
    command += ['-AllowCommandletRendering' if args.render else '-nullrhi', '-run=pythonscript', f'-script={root / "scripts" / script}']
command += [
    '-unattended', '-nosound', '-nosplash',
    f'-LocalDataCachePath={ddc}', f'-ZenDataPath={zen}', f'-abslog={log}',
]
mode = ('full-editor-metal' if args.render else 'full-editor-nullrhi') if full_editor else ('commandlet-metal' if args.render else 'commandlet-nullrhi')
print(json.dumps({'character': args.character, 'engine': str(engine), 'project': str(project), 'ddc': str(ddc), 'zen': str(zen), 'mode': mode, 'check_only': args.check_only}, indent=2), flush=True)
if not args.check_only:
    log.parent.mkdir(parents=True, exist_ok=True)
    started = time.time()
    result = subprocess.run(command, cwd=root, env={**os.environ, 'MAKEUP_CHARACTER': args.character})
    if result.returncode:
        raise SystemExit(result.returncode)
    output = (root / 'pipeline/metahuman' if args.inspect_presets else reports) / report_name
    success_key = 'saved' if args.create_neutral or args.create_from_preset or args.export_geometry or args.export_fbx or args.request_cloud_assets or args.export_dcc or args.inspect_presets else 'required_available'
    # Require actual script output as well as a successful OS exit status.
    if full_editor:
        output_deadline = time.monotonic() + 900
        while time.monotonic() < output_deadline:
            if output.is_file() and output.stat().st_mtime >= started and json.loads(output.read_text()).get('completed_at'):
                break
            tail = log.read_text(errors='replace')[-12000:] if log.is_file() and log.stat().st_mtime >= started else ''
            if 'FPlatformMisc::RequestExit(1' in tail or 'LogExit: Exiting.' in tail:
                break
            time.sleep(2)
    if not output.is_file() or output.stat().st_mtime < started or not json.loads(output.read_text()).get(success_key):
        raise SystemExit('Le rapport attendu est absent ou invalide ; consulter le log externe.')
    print('Étape MetaHuman réussie : ' + str(output))
