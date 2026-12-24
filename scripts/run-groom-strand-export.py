"""Extrait les mèches des grooms Epic installés (lecture seule, local, sans réseau ni enregistrement d'asset).

Compile au besoin le petit plugin pipeline/metahuman/GroomStrandExport, puis lance son commandlet.
Usage : python3 scripts/run-groom-strand-export.py [style …]
Sorties ignorées par git : assets-source/metahuman/hair-strands-20261219/<style>.strands et .json.
"""
from pathlib import Path
import json
import os
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
volume = Path('/Volumes/Dev')
engine = volume / 'Unreal-engine/UE_5.8/Engine'
lab = root / 'pipeline/metahuman/MakeupAvatarLab'
source = root / 'pipeline/metahuman/GroomStrandExport/GroomStrandExport.uplugin'
built = lab / 'Intermediate/GroomStrandExport'
out = root / 'assets-source/metahuman/hair-strands-20261219'
ddc, zen = volume / 'Caches/UnrealEngine/DDC', volume / 'Caches/UnrealEngine/ZenData'
if not os.path.ismount(volume) or any(not p.exists() for p in [engine, lab, ddc, zen]):
    raise SystemExit('Moteur, projet ou caches externes absents.')

styles = {}
for name in ['hair-export.json', 'hair-export-20261026.json']:
    for style, record in json.loads((root / 'pipeline/metahuman' / name).read_text())['styles'].items():
        styles[style] = record['name']
# Non proposées dans le studio (voir prepare-hair-cards.py).
for style in ['braids', 'updo-buns']:
    styles.pop(style)
wanted = sys.argv[1:] or [s for s in styles if not (out / f'{s}.strands').exists()]
if not wanted:
    raise SystemExit('Toutes les coupes sont déjà extraites.')

newest = max(p.stat().st_mtime for p in source.parent.rglob('*') if p.is_file())
library = built / 'Binaries/Mac/UnrealEditor.modules'
if not library.exists() or library.stat().st_mtime < newest:
    subprocess.run([engine / 'Build/BatchFiles/RunUAT.sh', 'BuildPlugin', f'-Plugin={source}', f'-Package={built}',
                    '-TargetPlatforms=Mac', '-HostPlatforms=Mac', '-Architecture_Mac=arm64', '-Rocket', '-NoP4'], check=True)
base = '/MetaHumanCharacter/Optional/Grooms/GroomAssets/Hair'
grooms = '+'.join(f'{s}={base}/{styles[s]}/{styles[s]}' for s in wanted)
subprocess.run([engine / 'Binaries/Mac/UnrealEditor-Cmd', lab / 'MakeupAvatarLab.uproject', '-run=GroomStrandExport',
                f'-PLUGIN={built / "GroomStrandExport.uplugin"}', f'-Out={out}', f'-Grooms={grooms}',
                '-nullrhi', '-unattended', '-nosound', '-nosplash', f'-LocalDataCachePath={ddc}', f'-ZenDataPath={zen}',
                f'-abslog={lab / "Saved/Logs/GroomStrandExport.log"}'], cwd=root, timeout=1500)
missing = [s for s in wanted if not (out / f'{s}.strands').exists()]
for style in wanted:
    if style not in missing:
        report = json.loads((out / f'{style}.json').read_text())
        print(style, report['strands'], 'mèches', report['points'], 'points', [(g['groupName'], g['strands'], g['clumps'], g['rootUV']) for g in report['groups']])
if missing:
    raise SystemExit('Non extraites : ' + ', '.join(missing))
