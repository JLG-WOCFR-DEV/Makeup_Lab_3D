#!/usr/bin/env bash
# Coaching et étagère sur le même bundle figé. À lancer via Portly depuis le dépôt.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p output
out=$(mktemp -d "$PWD/output/lot5-desktop-XXXXXX")
port=${PROOF_PORT:-55439}
PERF_OUT="$out/dist" ./node_modules/.bin/vite build --config scripts/perf-qualification.vite.config.mjs >"$out/build.log" 2>&1
node scripts/perf-static-serve.mjs "$port" "$out/dist" apps/web-studio/public >"$out/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for attempt in {1..100}; do
  kill -0 "$server"
  if grep -q 'prêt sur' "$out/server.log"; then break; fi
  sleep .1
done
grep -q 'prêt sur' "$out/server.log"
origin="http://127.0.0.1:$port/"
echo "Résultats dans $out"
OUT="$out/coaching" node scripts/lot5-guidance-drive.mjs "$origin"
SHELF_URL="${origin}?step=makeup" SHELF_OUTPUT="$out/etagere" node scripts/shelf-ui-proof.mjs --desktop
