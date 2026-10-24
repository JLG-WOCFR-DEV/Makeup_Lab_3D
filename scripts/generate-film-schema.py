"""Versioned film timeline schema, without changing the earlier formats."""
from pathlib import Path
import json
root = Path(__file__).resolve().parents[1]
s = json.loads((root / 'packages/domain/schemas/makeup-look.v0.2.schema.json').read_text())
s['$id'] = 'https://makeuplab.local/schemas/makeup-look-v0.3.json'
s['title'] = 'MakeupLook v0.3 — surface film timeline'
s['properties']['schemaVersion']['const'] = '0.3.0'
tick = {'type': 'integer', 'minimum': 0, 'maximum': 108000}
s['properties']['simulation'] = {'type': 'object', 'required': ['model', 'tick'], 'properties': {
    'model': {'const': 'surface-film-v1'}, 'tick': tick}, 'additionalProperties': False}
s['required'].append('simulation')
s['$defs']['stroke']['properties']['material'] = {'type': 'object', 'required': ['model'],
    'properties': {'model': {'const': 'surface-film-v1'}}, 'additionalProperties': False}
sample = s['$defs']['stroke']['properties']['samples']['items']['$ref'].split('/')[-1]
s['$defs'][sample]['properties']['simulationTick'] = tick
p = root / 'packages/domain/schemas/makeup-look.v0.3.schema.json'
p.write_text(json.dumps(s, ensure_ascii=False, indent=2)+'\n')
print(p)
