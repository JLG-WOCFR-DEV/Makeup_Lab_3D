"""Version brush pickup and explicit cleaning without rewriting archived schemas."""
from pathlib import Path
import json
root = Path(__file__).resolve().parents[1]
s = json.loads((root / 'packages/domain/schemas/makeup-look.v0.4.schema.json').read_text())
s['$id'] = 'https://makeuplab.local/schemas/makeup-look-v0.5.json'
s['title'] = 'MakeupLook v0.5 — retained brush pickup'
s['properties']['schemaVersion']['const'] = '0.5.0'
s['$defs']['stroke']['properties']['pickup'] = {
    'type': 'object', 'required': ['model'], 'additionalProperties': False,
    'properties': {'model': {'const': 'brush-pickup-v1'}}}
s['required'].append('toolCleanEvents')
s['properties']['toolCleanEvents'] = {'type': 'array', 'maxItems': 2000, 'items': {
    'type': 'object', 'required': ['id', 'productId', 'afterStrokeId', 'tick'],
    'properties': {'id': {'$ref': '#/$defs/id'}, 'productId': {'$ref': '#/$defs/id'},
        'afterStrokeId': {'anyOf': [{'$ref': '#/$defs/id'}, {'type': 'null'}]},
        'tick': {'type': 'integer', 'minimum': 0, 'maximum': 108000}},
    'additionalProperties': False}}
p = root / 'packages/domain/schemas/makeup-look.v0.5.schema.json'
p.write_text(json.dumps(s, ensure_ascii=False, indent=2)+'\n')
print(p)
