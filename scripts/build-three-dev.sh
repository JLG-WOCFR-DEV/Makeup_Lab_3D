#!/usr/bin/env bash
# Reconstruit le paquet three r188dev utilisé par cette branche, depuis un commit épinglé de la branche dev de three.js.
# three r188 n'est pas publié sur npm (jalon prévu le 25 novembre 2026) : on construit build/ depuis src/ avec la
# configuration rollup du dépôt, puis on emballe les fichiers publiés ("files" du package.json) en archive locale.
# Usage : scripts/build-three-dev.sh [sha]   — tout reste dans /Volumes/Dev/Caches/three-dev.
set -euo pipefail
SHA="${1:-8389fc19a8380da3b87d2cd91b465fad227c6e17}"
ROOT=/Volumes/Dev/Caches/three-dev
SRC="$ROOT/$SHA" TOOLS="$ROOT/tools"
VERSION="0.188.0-dev.20261109.${SHA:0:7}"
mkdir -p "$ROOT"
if [ ! -d "$SRC" ]; then
  git clone -q --filter=blob:none --no-checkout https://github.com/mrdoob/three.js.git "$SRC"
  git -C "$SRC" sparse-checkout set --no-cone /package.json /build/ /examples/jsm/ /src/ /utils/build/ /LICENSE /README.md
  git -C "$SRC" checkout -q "$SHA"
fi
if [ ! -d "$TOOLS/node_modules/rollup" ]; then
  mkdir -p "$TOOLS" && cd "$TOOLS" && [ -f package.json ] || echo '{"name":"three-build-tools","private":true}' > "$TOOLS/package.json"
  (cd "$TOOLS" && npm install --silent --no-audit --no-fund rollup@4.52.5 magic-string@0.30.21 @rollup/plugin-node-resolve@16.0.3 @rollup/plugin-terser@0.4.4)
fi
cd "$SRC"
ln -sfn "$TOOLS/node_modules" node_modules
git checkout -q -- package.json build
node node_modules/rollup/dist/bin/rollup -c utils/build/rollup.config.js
grep -q "REVISION = '188dev'" build/three.core.js
node -e "const f='package.json',p=JSON.parse(require('fs').readFileSync(f));p.version='$VERSION';delete p.scripts;delete p.devDependencies;require('fs').writeFileSync(f,JSON.stringify(p,null,2)+'\n')"
npm pack --silent --pack-destination "$ROOT"
git checkout -q -- package.json
shasum -a 256 "$ROOT/three-$VERSION.tgz"
