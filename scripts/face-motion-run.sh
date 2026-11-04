#!/bin/zsh
# Reconstruit la preuve figée puis la joue sans écran. Usage : face-motion-run.sh '<requête>' [secondes] [fin]
P=/Applications/Portly.app/Contents/Resources/portly-cli
cd "${0:A:h}/.."
B=$($P temp 'node scripts/build-face-motion-proof.mjs' --path "$PWD" --timeout 5m 2>&1 | tail -1); $P wait $B >/dev/null 2>&1 || { echo build échoué; $P logs $B | tail -20; exit 1; }
C=$($P temp "node scripts/face-motion-drive.mjs '$1' ${2:-150} ${3:-gallery}" --path "$PWD" --timeout 15m 2>&1 | tail -1)
$P wait $C >/dev/null 2>&1; $P logs $C 2>&1 | grep -v -E "^\[portly\]|CVDisplayLink" | tail -12
