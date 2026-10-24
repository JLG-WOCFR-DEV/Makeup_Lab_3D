"""Compare raw FBX geometry/UV before and after Epic rig, in isolated Blender."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import sys
import bpy

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
before = json.loads((root / 'pipeline/metahuman/history/20261023_pre_cloud_geometry/geometry-export.json').read_text())
after = json.loads((root / 'pipeline/metahuman/geometry-export.json').read_text())

def read(record):
    item = record['exports'][0]
    path = Path(item['file'])
    if not path.is_relative_to(root / 'assets-source/metahuman') or hashlib.sha256(path.read_bytes()).hexdigest() != item['sha256']:
        raise RuntimeError('Source FBX non vérifiée.')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), use_anim=False)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if len(meshes) != 1:
        raise RuntimeError('Un seul maillage de tête attendu.')
    obj = meshes[0]
    return {
        'positions': [tuple(obj.matrix_world @ v.co) for v in obj.data.vertices],
        'faces': [tuple(p.vertices) for p in obj.data.polygons],
        'uvs': [[tuple(v.uv) for v in layer.data] for layer in obj.data.uv_layers],
        'material_indices': [p.material_index for p in obj.data.polygons],
        'materials': [m.name for m in obj.data.materials],
    }

a, b = read(before), read(after)
same_topology = len(a['positions']) == len(b['positions']) and a['faces'] == b['faces']
same_uv = a['uvs'] == b['uvs']
delta = max((sum((x-y)**2 for x, y in zip(p, q))**.5 for p, q in zip(a['positions'], b['positions'])), default=0) if same_topology else None
same_slots = a['material_indices'] == b['material_indices'] and a['materials'] == b['materials']
# FBX float transforms are reapplied on import. Allow one micrometre in world
# metres, far below a paint cell; topology, UV and material slots must be exact.
position_tolerance_m = 1e-6
report = {'checked_at': datetime.now(timezone.utc).isoformat(), 'before': before['exports'][0],
          'after': after['exports'][0], 'same_topology': same_topology, 'native_uv_exact': same_uv,
          'material_slots_exact': same_slots, 'max_position_delta_m': delta,
          'vertices': len(b['positions']), 'triangles': sum(len(p)-2 for p in b['faces']),
          'position_tolerance_m': position_tolerance_m,
          'compatible': same_topology and same_uv and same_slots and delta <= position_tolerance_m,
          'scope': 'Static neutral geometry; no assertion about web RigLogic or materials.'}
(root / 'pipeline/metahuman/cloud-geometry-comparison.json').write_text(json.dumps(report, indent=2)+'\n')
if not report['compatible']:
    raise RuntimeError('La géométrie après rig doit être remappée avant intégration.')
print(json.dumps(report, indent=2))
