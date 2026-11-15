# Meuble de l'étagère

`atelier-shelf-v1` : création originale du projet, procédurale, sans mesh ni texture tiers.
Empreintes, tailles et triangles dans [atelier-shelf-v1.json](atelier-shelf-v1.json).
Détails : [rapport du 7 novembre](../../benchmarks/2026-11-07-meuble-blender-rapport.md).

```bash
/Applications/Portly.app/Contents/Resources/portly-cli temp '/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/shelf/create-shelf.py' --path "$PWD" --timeout 20m
```
