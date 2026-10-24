"""Inspect the installed Unreal Python API; no cloud request and no character mutation."""
from pathlib import Path
from datetime import datetime, timezone
import json
import unreal

root = Path(__file__).resolve().parents[1]
required = ['MetaHumanCharacter', 'MetaHumanCharacterEditorSubsystem', 'MetaHumanCharacterExportBlueprintLibrary']
names = required + [
    'MetaHumanDCCExportParams', 'MetaHumanGeometryExportParams',
    'MetaHumanCharacterTextureRequestParams', 'MetaHumanCharacterAutoRiggingRequestParams',
]
factories = [name for name in dir(unreal) if 'MetaHuman' in name and 'Factory' in name]
classes = {}
for name in names + factories:
    cls = getattr(unreal, name, None)
    classes[name] = {
        'available': cls is not None,
        'doc': (getattr(cls, '__doc__', '') or '')[:16000],
    }
library = getattr(unreal, 'MetaHumanCharacterExportBlueprintLibrary', None)
methods = {}
for name in ['export_dcc', 'export_geometry', 'export_dna', 'export_materials']:
    method = getattr(library, name, None)
    methods[name] = {'available': method is not None, 'doc': (getattr(method, '__doc__', '') or '')[:16000]}
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'engine': unreal.SystemLibrary.get_engine_version(),
    'classes': classes,
    'export_methods': methods,
    'required_available': all(classes[name]['available'] for name in required),
    'cloud_requested': False,
    'character_created': False,
}
output = root / 'pipeline/metahuman/engine-probe.json'
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
unreal.log('MAKEUP_METAHUMAN_PROBE=' + str(output))
if not report['required_available']:
    raise RuntimeError('Les classes MetaHuman requises ne sont pas toutes disponibles ; voir engine-probe.json.')
