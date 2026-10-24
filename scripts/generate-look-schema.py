"""Extend the received v0.1 schema without modifying that archive."""
from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
schema = json.loads((root / '02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json').read_text())
schema['$id'] = 'https://makeuplab.local/schemas/makeup-look-v0.2.json'
schema['title'] = 'MakeupLook v0.2 — finite brush transfers'
schema['properties']['schemaVersion']['const'] = '0.2.0'
schema['properties']['brushReserves'] = {'type': 'object', 'propertyNames': {'$ref': '#/$defs/id'},
    'additionalProperties': {'$ref': '#/$defs/n01'}, 'maxProperties': 32,
    'description': 'Current tool reserve per product, fraction of normalized finite-brush-v1 capacity.'}
schema['required'].append('brushReserves')
schema['$defs']['stroke']['properties']['transfer'] = {'type': 'object', 'required': ['model', 'flow'],
    'properties': {'model': {'const': 'finite-brush-v1'}, 'flow': {'type': 'number', 'minimum': .1, 'maximum': 2}},
    'additionalProperties': False,
    'description': 'Absent: preserve the original v0.1 stroke solver. Present: load is the initial finite reserve.'}
schema['$defs']['stroke']['properties']['load']['description'] = 'Initial reserve fraction with finite-brush-v1; original deposit amplitude otherwise.'
output = root / 'packages/domain/schemas/makeup-look.v0.2.schema.json'
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(schema, ensure_ascii=False, indent=2)+'\n')
print(output)
