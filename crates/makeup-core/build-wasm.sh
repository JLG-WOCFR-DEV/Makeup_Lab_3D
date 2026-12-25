#!/bin/sh
# À lancer sous Portly. Le module livré s'importe depuis le Web ou depuis Node.
set -eu
cd "$(dirname "$0")"
target_dir=$(cargo metadata --format-version 1 --no-deps | python3 -c 'import json,sys; print(json.load(sys.stdin)["target_directory"])')
cargo_flags="${RUSTFLAGS:-} -C opt-level=z"
RUSTFLAGS="$cargo_flags" cargo build --locked --target wasm32-unknown-unknown --release --features wasm
raw="$target_dir/wasm32-unknown-unknown/release/makeup_core.wasm"
out="$target_dir/web"
mkdir -p "$out"
wasm-bindgen --target web --out-dir "$out" "$raw"
module="$out/makeup_core_bg.wasm"
if command -v wasm-opt >/dev/null; then
    wasm-opt -Oz --converge "$module" -o "$module.opt"
    mv "$module.opt" "$module"
fi
for file in "$raw" "$module" "$out/makeup_core.js"; do
    echo "$(basename "$file") $(wc -c < "$file" | tr -d ' ') octets, $(gzip -9nc "$file" | wc -c | tr -d ' ') gzip"
done
gzip_size=$(gzip -9nc "$module" | wc -c)
# La parité compare d'abord les résultats et contrôle la taille à la fin (SIZE_LATER=1).
if [ "${SIZE_LATER:-0}" != 1 ] && [ "$gzip_size" -ge 250000 ]; then
    echo "Le module dépasse le budget de 250 000 octets gzip." >&2
    exit 1
fi
