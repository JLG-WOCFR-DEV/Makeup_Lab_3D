"""Bounded Unreal commandlet with the same NVMe DDC/Zen paths as the qualified avatar pipeline."""
from pathlib import Path
import json
import os
import subprocess
import sys
import time

root = Path(__file__).resolve().parents[1]
volume = Path('/Volumes/Dev')
engine = volume / 'Unreal-engine/UE_5.8'
project = root / 'pipeline/metahuman/MakeupAvatarLab/MakeupAvatarLab.uproject'
ddc = volume / 'Caches/UnrealEngine/DDC'
zen = volume / 'Caches/UnrealEngine/ZenData'
if not os.path.ismount(volume) or any(not p.exists() for p in [engine, project, ddc, zen]):
    raise SystemExit('Moteur, projet ou caches externes absents.')
# Optional batch name (see export-metahuman-hair.py); the original three styles by default.
batch = sys.argv[1] if len(sys.argv) > 1 else '20261024'
log = project.parent / f'Saved/Logs/MakeupHairExport-{batch}.log'
started = time.time()
command = [str(engine / 'Engine/Binaries/Mac/UnrealEditor-Cmd'), str(project),
           '-AllowCommandletRendering', '-run=pythonscript', f'-script={root / "scripts/export-metahuman-hair.py"}',
           '-unattended', '-nosound', '-nosplash', f'-LocalDataCachePath={ddc}', f'-ZenDataPath={zen}', f'-abslog={log}']
result = subprocess.run(command, cwd=root, timeout=2400, env={**os.environ, 'MAKEUP_HAIR_BATCH': batch})
report = root / 'pipeline/metahuman' / ('hair-export.json' if batch == '20261024' else f'hair-export-{batch}.json')
if result.returncode or not report.exists() or report.stat().st_mtime < started or not json.loads(report.read_text()).get('saved'):
    raise SystemExit('Export de mèches incomplet ; voir ' + str(log))
print('Coiffures exportées localement : ' + str(report))
