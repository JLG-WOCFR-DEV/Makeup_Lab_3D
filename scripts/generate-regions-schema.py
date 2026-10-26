"""Version the p1-regions-v2 mask (eyelids, face skin) without rewriting archived schemas."""
from pathlib import Path
import json
root = Path(__file__).resolve().parents[1]
s = json.loads((root / 'packages/domain/schemas/makeup-look.v0.5.schema.json').read_text())
s['$id'] = 'https://makeuplab.local/schemas/makeup-look-v0.6.json'
s['title'] = 'MakeupLook v0.6 — eyelid and face-skin regions'
s['properties']['schemaVersion']['const'] = '0.6.0'
s['$defs']['region']['enum'] = ['leftCheek', 'rightCheek', 'upperLip', 'lowerLip', 'leftEyelid', 'rightEyelid', 'faceSkin']
s['$defs']['atlas']['properties']['regionMaskVersion'] = {'const': 'p1-regions-v2'}
p = root / 'packages/domain/schemas/makeup-look.v0.6.schema.json'
p.write_text(json.dumps(s, ensure_ascii=False, indent=2)+'\n')
print(p)
