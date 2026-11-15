#!/bin/zsh
# Série de qualification alternée : pour chaque tour et chaque taille, chaque variante l'une après l'autre
# (une seule page WebGPU à la fois). Tailles : Full HD densité 1, 1440 × 900 Retina densité 2.
# Prérequis : bundles figés servis par scripts/perf-static-serve.mjs via Portly.
# Usage : portly temp 'zsh scripts/perf-qualification-run.sh <sortie> <secondes> <tours> nom=url [nom=url …]' --timeout 90m
set -u
cd "${0:A:h}/.."
out=$1; seconds=$2; rounds=$3; shift 3
for round in $(seq 1 $rounds); do for size in 1920x1080@1 1440x900@2; do for variant in "$@"; do
  name=${variant%%=*}; url=${variant#*=}; mkdir -p "$out/$name"
  PERF_URL=$url PERF_OUTPUT=$out/$name node scripts/perf-qualification-drive.mjs $size --seconds $seconds --label r$round > /dev/null 2>"$out/$name/r$round-$size.err" \
    && echo "fait $name $size tour $round (charge $(sysctl -n vm.loadavg))" || echo "échec $name $size tour $round"
done; done; done
