"""Add explicit flow switches without changing deposit or archived schemas."""
from pathlib import Path
import json
root = Path(__file__).resolve().parents[1]
s = json.loads((root / 'packages/domain/schemas/makeup-look.v0.3.schema.json').read_text())
s['$id'] = 'https://makeuplab.local/schemas/makeup-look-v0.4.json'
s['title'] = 'MakeupLook v0.4 — timed surface flow'
s['properties']['schemaVersion']['const'] = '0.4.0'
sim = s['properties']['simulation']
sim['properties']['model']['const'] = 'surface-flow-v1'
sim['required'].append('flowEvents')
sim['properties']['flowEvents'] = {'type': 'array', 'minItems': 1, 'maxItems': 100, 'items': {
    'type': 'object', 'required': ['tick', 'enabled'], 'properties': {
        'tick': {'type': 'integer', 'minimum': 0, 'maximum': 108000},
        'enabled': {'type': 'boolean'}}, 'additionalProperties': False}}
p = root / 'packages/domain/schemas/makeup-look.v0.4.schema.json'
p.write_text(json.dumps(s, ensure_ascii=False, indent=2)+'\n')
print(p)
