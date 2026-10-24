#!/usr/bin/env python3
"""Compile and link one Metal kernel with all generated artifacts on the NVMe."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import subprocess

root = Path(__file__).resolve().parents[1]
output = root / 'pipeline/metahuman/MakeupAvatarLab/Intermediate/MetalSmoke'
output.mkdir(parents=True, exist_ok=True)
source = output / 'probe.metal'
source.write_text('#include <metal_stdlib>\nusing namespace metal;\nkernel void makeup_probe(device float* out [[buffer(0)]], uint id [[thread_position_in_grid]]) { out[id] = float(id) * 2.0f; }\n')
commands = [
    ['xcrun', '--sdk', 'macosx', 'metal', '--version'],
    ['xcrun', '--sdk', 'macosx', 'metal', '-c', str(source), '-fmodules-cache-path=' + str(output / 'ModuleCache'), '-o', str(output / 'probe.air')],
    ['xcrun', '--sdk', 'macosx', 'metallib', str(output / 'probe.air'), '-o', str(output / 'probe.metallib')],
]
results = []
for command in commands:
    result = subprocess.run(command, capture_output=True, text=True)
    results.append({'command': command, 'exit_code': result.returncode, 'stdout': result.stdout[:4000], 'stderr': result.stderr[:4000]})
    if result.returncode:
        break
library = output / 'probe.metallib'
passed = len(results) == 3 and all(r['exit_code'] == 0 for r in results) and library.is_file() and library.stat().st_size > 0
report = {
    'completed_at': datetime.now(timezone.utc).isoformat(),
    'status': 'passed' if passed else 'failed',
    'scope': 'compile and link, not GPU dispatch', 'results': results,
    'metallib_bytes': library.stat().st_size if passed else None,
    'metallib_sha256': hashlib.sha256(library.read_bytes()).hexdigest() if passed else None,
}
(root / 'pipeline/metahuman/metal-smoke.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
raise SystemExit(0 if passed else 1)
