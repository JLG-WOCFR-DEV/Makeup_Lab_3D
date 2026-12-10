# Qualification des options de rendu du lot 5 sur WebGPU compute et CPU sur WebGPU, plus WebGL2 avec WITH_WEBGL=1 (bundle figé servi sur 5411, voir le rapport 2026-11-28-lot5-qualification-moteurs).
set -e
cd /Volumes/Dev/Code/Makeup_Lab_3D
U=http://127.0.0.1:5411/
for case in off:'{}' sparkle:'{"sparkle":"makeup-sparkle-v1"}' tear:'{"tearModel":"tear-meniscus-v1"}' sss:'{"skinSubsurface":"skin-sss-v2"}'; do
  name=${case%%:*}; opts=${case#*:}
  OUT=output/lot5-qualif/$name EXAMPLE=soft-glam OPTIONS="$opts" node scripts/perf-made-up-pixels.mjs gpu=$U cpu="$U?paint=cpu" ${WITH_WEBGL:+webgl="$U?backend=webgl"} 2>&1 | tail -40 > output/lot5-qualif/$name.log
  echo "== $name"; python3 -c "import json;d=json.load(open('output/lot5-qualif/$name/ecarts.json'));print({k:{v:(x['max'],x.get('>=1',0),x.get('>=8',0)) for v,x in d[k].items()} for k in d})"
done
for o in sparkle tear sss; do DIR=output/lot5-qualif node scripts/option-effect-delta.mjs $o; done
