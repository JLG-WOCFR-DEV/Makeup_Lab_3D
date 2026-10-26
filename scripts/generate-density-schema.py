"""Version the adaptive atlas (atlas-density-v1) without rewriting earlier schemas."""
from pathlib import Path
import json
root = Path(__file__).resolve().parents[1]
s = json.loads((root / 'packages/domain/schemas/makeup-look.v0.6.schema.json').read_text())
s['$id'] = 'https://makeuplab.local/schemas/makeup-look-v0.7.json'
s['title'] = 'MakeupLook v0.7 — adaptive atlas density'
s['properties']['schemaVersion']['const'] = '0.7.0'
s['required'].append('atlasDensity')
s['properties']['atlasDensity'] = {'type': 'object', 'required': ['model'], 'additionalProperties': False,
    'properties': {'model': {'const': 'atlas-density-v1'}}}
p = root / 'packages/domain/schemas/makeup-look.v0.7.schema.json'
p.write_text(json.dumps(s, ensure_ascii=False, indent=2)+'\n')
print(p)
