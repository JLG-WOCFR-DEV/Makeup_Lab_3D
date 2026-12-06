# Lot 42a — Parseur `.hair` SAFE-Hair & Renderer GPU « vraies mèches 3D » (`StrandHairPipeline`) dans `crates/makeup-render/` + intégration `apps/desktop-gpui/`

Branche `t3/lot42a-safehair-strands-gpu`. Le Lot 42a introduit un parseur/sérialiseur pure Rust du format binaire standard **Cem Yuksel `.hair`** (sorti directement par **SAFE-Hair** et **USC-HairSalon**), un pipeline GPU WGSL **« vraies mèches 3D »** (`StrandHairPipeline`, rubans orientés caméra en vertex shader avec largeur minimale anti-aliasing en espace écran, shading Marschner / Kajiya-Kay `R`+`TRT`+`TT`, mélanine compatible `HairUniform`, fondu racine doux, ombrage de profondeur racine/intérieure et **MSAA 4× alpha-to-coverage** + passe profondeur partagée) dans [`crates/makeup-render/`](../crates/makeup-render/Cargo.toml), ainsi que le sélecteur **`Hair Cards (Epic)`** vs **`Mèches 3D (SAFE-Hair)`** dans le studio natif [`apps/desktop-gpui/`](../apps/desktop-gpui/Cargo.toml).

Toutes les contraintes de sécurité et de dépendances restent strictement préservées : `#![forbid(unsafe_code)]`, `wgpu = "=30.0.1"`, zéro dépendance DOM dans `crates/makeup-render`, et versions verrouillées inchangées dans `apps/desktop-gpui/Cargo.toml` (`gpui-kit =0.8.0`, `gpui-fast* =0.1.10`, `nsh-platform-macos =0.7.2`, `gltf =1.4.1`, `image 0.25`).

## Ce qui est livré

| Module / Fichier | Rôle et contrats |
| --- | --- |
| [`crates/makeup-render/src/strand_hair.rs`](../crates/makeup-render/src/strand_hair.rs) | Parseur/sérialiseur pure Rust (`#![forbid(unsafe_code)]`, zéro `unwrap()` sur entrée) du format binaire Cem Yuksel `.hair` : en-tête 128 octets (`b"HAIR"`, compteurs, `flags`, défauts, `info[88]`), vérification de bornes avant allocation (arithmétique vérifiée contre les débordements/OOM), tableaux optionnels `segments` (`u16`), `points` (`[f32; 3]`), `thickness` (`f32`), `transparency` (`f32`), `color` (`[f32; 3]`). Méthode `fit_to_head_bounds(&mut self, head_min, head_max)` recalant les grooms en mm USC/SAFE-Hair ou en m sur la tête MetaHuman (`ada`) depuis le nuage de racines crâniennes, et générateur procédural déterministe `StrandGroom::demo_curly_waves(head_bounds, strand_count)` (12 nœuds/mèche, 72 clumps bouclés hélicoïdaux, 6 % de mèches folles frontales, évitement crâne/visage, variation par fibre). |
| [`crates/makeup-render/src/shaders/hair_strands.wgsl`](../crates/makeup-render/src/shaders/hair_strands.wgsl) | Shader WGSL de rubans de mèches orientés caméra en vertex shader (`normalize(cross(tangent, view_dir)) * expanded_half_width`), largeur minimale anti-aliasing calculée en espace écran pour éliminer le scintillement des fibres fines, shading Marschner / Kajiya-Kay (`R` + `TRT` + `TT` contre-jour), absorption mélanine (`HairUniform`), fondu racine doux, ombrage de profondeur racine/intérieure, MSAA 4× alpha-to-coverage (`fs_main`) et passe profondeur `R32Float` alignée (`fs_depth`). |
| [`crates/makeup-render/src/strand_pipeline.rs`](../crates/makeup-render/src/strand_pipeline.rs) | `StrandHairPipeline`, `StrandHairMesh` (`from_groom`, 5 attributs sommet ≤ 8 limite WebGPU, 64 o/sommet), `StrandHairUniform` (`bytemuck::Pod`, 368 o aligné 16 o, embarquant `HairUniform` + paramètres écran AA). Expose `encode_render_msaa` / `render_msaa` (`MsaaRenderTarget` 4× A2C), `encode_render_1x` / `render_1x` (`DynamicRenderTarget`), `encode_render_1x_shared_depth` (`LoadOp::Load` sur couleur et profondeur partagée) et `encode_render_depth_r32` (compositeur multi-pipelines). |
| [`crates/makeup-render/src/lib.rs`](../crates/makeup-render/src/lib.rs) | Exports publics des types `.hair` / `StrandHair*` + compilation de `StrandHairPipeline` dans la sonde `wasm32` `probe_webgpu_pipelines`. |
| [`crates/makeup-render/tests/strand_hair.rs`](../crates/makeup-render/tests/strand_hair.rs) | Tests unitaires roundtrip `.hair`, rejet propre des entrées malformées/tronquées/NaN/u32::MAX, recalage mm USC → MetaHuman, et qualification GPU réelle Apple M4 Metal 512² sur **10 000 mèches** (120 000 points de fibres). |
| [`apps/desktop-gpui/src/avatar_loader.rs`](../apps/desktop-gpui/src/avatar_loader.rs) | Résolution automatique d'un fichier `.hair` via `MAKEUP_SAFEHAIR_FILE` ou `assets-source/safehair/*.hair` (y compris depuis le dépôt git principal d'un worktree) avec recalage `fit_to_head_bounds` sur la boîte crânienne réelle d'`ada` ; repli sur `StrandGroom::demo_curly_waves` (`8 000` mèches bouclées 3D). |
| [`apps/desktop-gpui/src/state.rs`](../apps/desktop-gpui/src/state.rs), [`viewport.rs`](../apps/desktop-gpui/src/viewport.rs), [`ui.rs`](../apps/desktop-gpui/src/ui.rs), [`main.rs`](../apps/desktop-gpui/src/main.rs) | Ajout de `HairRenderMode::{Cards, Strands}`, sélecteur **`Hair Cards (Epic)`** / **`Mèches 3D (SAFE-Hair)`** dans le panneau gauche Liquid Glass (`Matériaux & Avatar`), rendu `StrandHairPipeline` MSAA 4× A2C + profondeur `R32Float` partageant la même `StudioCameraUniform`, la même teinte mélanique et le même compositeur profondeur que la tête MetaHuman `ada`, test unitaire dédié sur `ada` et télémétrie `--headless-check`. |

## Mesures vérifiées sur Apple M4 (macOS, Rust 1.97.1, `wgpu 30.0.1`, Portly)

Toutes les compilations et mesures ont été exécutées via Portly (`/Applications/Portly.app/Contents/Resources/portly-cli temp ...`) avec `~/.cargo/bin/cargo`.

### 1. Qualification `crates/makeup-render/` — Apple M4 Metal (profil `release`)

| Vérification | Commande / Test | Mesures exactes | Statut |
| --- | --- | --- | :---: |
| Formatage & lint natif + `wasm32` | `cargo fmt` + `cargo clippy --locked --all-targets -- -D warnings` + `cargo clippy --locked --target wasm32-unknown-unknown -- -D warnings` | `0` erreur, `0` avertissement | Validé |
| Suite complète `crates/makeup-render` | `cargo test --locked --release -- --nocapture --test-threads=1` | **`15 / 15` réussis** (`2` lib + `1` `glass_pipeline` + `5` `material_pipelines` + `4` `render_parity` + `3` `strand_hair`) | Validé |
| Roundtrip `.hair` & sécurité parseur | `unit_hair_binary_roundtrip_and_malformed_rejection` | Roundtrip bit à bit avec `segments` variables et `demo_curly_waves` ; rejet propre sans panique des fichiers tronqués, signature invalide, `num_points = u32::MAX`, drapeaux inconnus, `NaN`, incohérence de somme de segments | Validé |
| Recalage mm USC → MetaHuman | `unit_fit_to_head_bounds_scales_usc_millimeters_to_metahuman` | Groom ×280 + offset `[15, 1620, -45]` recalé sur boîte tête `ada` ; `StrandHairUniform = 368 o` (`% 16 == 0`), `StrandHairVertex = 64 o` | Validé |
| **Rendu 10 000 mèches Metal 512² MSAA 4× A2C** | `metal_strand_hair_10k_strands_msaa_a2c_tint_and_shared_depth` (11 images après 3 chauffes, GPU libre) | **`10 000` mèches** (`120 000` points de fibres, `240 000` sommets rubans, `220 000` triangles) ; **`140 303` px couverts** ; Brun vs Blond : **`142 211` px** (`moy = 34,74 / 255`, `max = 158`) ; MSAA 4× A2C vs 1× : **`108 501` px** (`moy = 54,87 / 255`, `max = 229`) ; profondeur partagée `DynamicRenderTarget` sur `SkinPipeline` : **`72 219` px** (centre visage intact) ; **`allocs = 1`** ; **médiane GPU : `7,007 ms`** (< budget `8,33 ms` à 120 Hz) | Validé |

### 2. Compilation `wasm32-unknown-unknown --release` et poids (`crates/makeup-render`)

Compilé avec `cargo build --locked --release --target wasm32-unknown-unknown`, lié via `wasm-bindgen 0.2.130 --target web` et optimisé par `wasm-opt -Oz --converge` (zéro DOM) :

| Artefact | Octets bruts | Octets gzip (`gzip -9n`) | Évolution vs Lot 38b (gzip) |
| --- | ---: | ---: | ---: |
| `makeup_render.wasm` (Cargo release `wasm32-unknown-unknown`) | `1 515 137` | `329 146` | `+4 499` o |
| **`makeup_render_bg.wasm` (après `wasm-bindgen` + `wasm-opt -Oz`)** | `221 987` | **`70 354`** | **`+4 422` o** |
| `makeup_render.js` (liaison JS WebGPU sans DOM) | `60 424` | `11 657` | `+17` o |
| **Total livré (`_bg.wasm` + `.js`)** | `282 411` | **`82 011`** | **`+4 439` o** |

### 3. Intégration & qualification `apps/desktop-gpui/` (Apple M4 Metal)

| Vérification | Commande | Résultat mesuré |
| --- | --- | --- |
| Formatage & Clippy | `cargo fmt --check` + `cargo clippy --locked --all-targets -- -D warnings` | **Vert** (`0` erreur, `0` avertissement) |
| Tests unitaires + Metal MetaHuman `ada` (debug) | `cargo test --locked -- --nocapture` | **`15 / 15` réussis** en `7,17 s` |
| Preuve visuelle `Cards` vs `Strands` sur `ada` | `viewport::tests::metal_strands_safehair_differs_from_cards_on_metahuman_ada` | `SAFE-Hair démo (8000 mèches)`, `176 000` triangles ; **`60 554` px** vs sans cheveux ; **`66 049` px** modifiés entre `Cards` et `Strands` ; **`61 199` px** modifiés entre Brun et Blond ; **`128 604` px** peau visage préservés ; `allocs = 1` ; `14,312 ms` en debug |
| Preuve capture fenêtre masquée GPUI | `tests/gpui_capture.rs` (`cargo test --locked`) | **Réussie** (`1280 × 800`, `MetaHuman · ada`, `5` pipelines, vue `819 × 512`, `271 329` px peau, `341 907` px hors îlots identiques au bit près, `rendus_3d_constants = true`) |
| Build release macOS (`aarch64-apple-darwin`) | `cargo build --locked --release` | **Vert** (`24 661 312` octets = `23,52 Mio`) |
| Sonde release Metal sans fenêtre | `./target/release/makeup-desktop-gpui --headless-check` | **`Apple M4` · `Metal`**, `MetaHuman · ada`, `25 095` sommets / `48 004` triangles peau, `5` pipelines, `512 × 512` `Cards` : **`11,383 ms`** · `Strands` (`8 000` mèches / `176 000` triangles) : **`12,079 ms`**, plein écran `819 × 512` : **`5,356 ms`** (+ `0,758 ms` `studio-glass-v1` sur 5 formes), **`allocs = 1`**, `nsh = 0.7.2`, démarrage **`871,656 ms`** |

## Reproduction locale

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli

# 1. Qualification crates/makeup-render (Metal M4 + WASM)
job1=$("$portly" temp '$HOME/.cargo/bin/cargo fmt --check && $HOME/.cargo/bin/cargo clippy --locked --all-targets -- -D warnings && $HOME/.cargo/bin/cargo clippy --locked --target wasm32-unknown-unknown -- -D warnings && $HOME/.cargo/bin/cargo test --locked --release -- --nocapture --test-threads=1 && $HOME/.cargo/bin/cargo build --locked --release --target wasm32-unknown-unknown' --path "$PWD/crates/makeup-render" --timeout 30m)
"$portly" wait "$job1"

# 2. Qualification apps/desktop-gpui (tests debug + gpui_capture + clippy + release + headless-check)
job2=$("$portly" temp '$HOME/.cargo/bin/cargo fmt --check && $HOME/.cargo/bin/cargo test --locked -- --nocapture && $HOME/.cargo/bin/cargo clippy --locked --all-targets -- -D warnings && $HOME/.cargo/bin/cargo build --locked --release && ./target/release/makeup-desktop-gpui --headless-check' --path "$PWD/apps/desktop-gpui" --timeout 30m)
"$portly" wait "$job2"
```
