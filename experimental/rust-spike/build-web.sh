#!/bin/sh
set -eu
cd "$(dirname "$0")"
variant=${1:-core}
case "$variant" in
  core) set -- ;;
  ui) set -- --features ui ;;
  *) echo "Usage : $0 [core|ui]" >&2; exit 2 ;;
esac
cargo build --locked --release --target wasm32-unknown-unknown --lib "$@"
target=$(cargo metadata --format-version 1 --no-deps | python3 -c 'import json,sys; print(json.load(sys.stdin)["target_directory"])')
raw="$target/wasm32-unknown-unknown/release/makeup_rust_spike.wasm"
out="dist/$variant"
mkdir -p "$out"
wasm-bindgen --target web --no-typescript --out-name spike --out-dir "$out" "$raw"
wasm-opt -Oz "$out/spike_bg.wasm" -o "$out/optimized.wasm"
mv "$out/optimized.wasm" "$out/spike_bg.wasm"
for file in "$raw" "$out/spike_bg.wasm" "$out/spike.js"; do
  echo "$(basename "$file") octets=$(wc -c < "$file") gzip=$(gzip -9nc "$file" | wc -c)"
done

if [ "$variant" = ui ]; then
  fonts=$(cargo metadata --locked --format-version 1 --features ui --filter-platform wasm32-unknown-unknown | python3 -c 'import json,sys,pathlib; p=next(x for x in json.load(sys.stdin)["packages"] if x["name"]=="cosmic-text"); print(pathlib.Path(p["manifest_path"]).parent / "fonts")')
  cp "$fonts/NotoSans-Regular.ttf" "$fonts/NotoSans-LICENSE" "$out/"
  echo "Police Noto Sans octets=$(wc -c < "$out/NotoSans-Regular.ttf") gzip=$(gzip -9nc "$out/NotoSans-Regular.ttf" | wc -c)"
fi
