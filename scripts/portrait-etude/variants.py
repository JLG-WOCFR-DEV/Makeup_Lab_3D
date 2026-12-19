"""Déclinaisons locales de la base d'étude : même géométrie, peau d'une autre base."""
import json, shutil, sys
from pathlib import Path
root = Path(__file__).resolve().parents[2]
avatars = root / 'apps/web-studio/public/assets/avatars'
base = json.loads((avatars / 'etude/manifest.json').read_text())
ROLES = ['skinColor', 'skinSurface', 'skinNormal']
for id in sys.argv[1:]:
    target = avatars / ('etude-' + id)
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(avatars / 'etude', target)
    source = avatars / id
    other = json.loads((source / 'manifest.json').read_text())
    manifest = json.loads(json.dumps(base))
    for role in ROLES:
        (target / manifest['textures'][role]['file']).unlink(missing_ok=True)
        manifest['textures'][role] = other['textures'][role]
        shutil.copy2(source / other['textures'][role]['file'], target / other['textures'][role]['file'])
    manifest['id'] = 'etude-' + id
    (target / 'manifest.json').write_text(json.dumps(manifest, indent=1))
    print(target.name)
