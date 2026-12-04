# Lot 38b — Pipelines matériaux WGSL dans `crates/makeup-render` (Cheveux, Yeux/Cornée, Cils, Strass/Bijoux)

Branche `t3/lot38b-makeup-render-materials`. Le Lot 38b complète la crate [`makeup-render`](../crates/makeup-render/Cargo.toml) (`wgpu = "=30.0.1"`, `#![forbid(unsafe_code)]`, zéro dépendance DOM) avec quatre pipelines matériaux PBR/optiques WGSL alignés sur les contrats de référence du studio (`hair-shading.ts`, `eye-shading.ts`, `eye-color.ts`, `eye-surround.ts`, `eyelashes.ts`, `eyelash-color.ts`, `jewelry.ts`, `avatar-jewelry.ts`), une cible hors-écran MSAA 4× (`MsaaRenderTarget`) dédiée à **alpha-to-coverage**, des uniformes typés `bytemuck::Pod` (16-octets alignés) et la qualification complète sur **Apple M4 Metal** + **`wasm32-unknown-unknown --release`**.

## Ce qui est livré

| Module / Shader | Fichiers | Contrats portés et caractéristiques |
| --- | --- | --- |
| Cible MSAA 4× & utilitaires communs | `src/context.rs`, `src/common.rs` | `MsaaRenderTarget` (couleur + profondeur MSAA 4× + texture de résolution 1× RGBA8, `allocation_count == 1`, viewport dynamique sans réallocation) ; `StudioCameraUniform` (`#[repr(C)]`, `bytemuck::Pod`, 272 o) partageant caméra, éclairage studio 3 points et ambiante hémisphérique. |
| Cheveux Kajiya-Kay / Marschner + A2C | `src/hair_pipeline.rs`, `src/shaders/hair_kajiya_kay.wgsl` | `HairPipeline` (variantes MSAA 4× **alpha-to-coverage** + 1×), `HairUniform` (`bytemuck::Pod`, 352 o), `HairTintPreset` (`HAIR_TINTS`). Lobes `R` (cuticule, Fresnel `n = 1,55`), `TRT` (interne teinté) et `TT` (contre-jour renforcé sur pointes fines `hair-shading-v16`), direction de fibre lue depuis `Tangent` (`RGB`, bitangente inversée glTF, `A` = racine → pointe pour fondu racine doux), couverture/profondeur/variation depuis `Attribute` (`R/G/B`), anti-aliasing `fwidth` en espace écran. |
| Yeux & Cornée + Hétérochromie | `src/eye_pipeline.rs`, `src/shaders/eye_cornea.wgsl` | `EyePipeline`, `EyeUniform` (`bytemuck::Pod`, 384 o), `EyeColorPreset` (`eye-color-v3`), `measure_iris_luminance` (`0,05..0,125` UV). Double couche : substrat iris/sclère submergé + cornée claire GGX (`roughness = 0,02`/`0,07`) + Fresnel Schlick (`IOR 1,376`/`1,336`), parallaxe de réfraction cornéenne, **uniformes indépendants œil gauche (`+X`) et œil droit (`-X`)** pour l’hétérochromie, anneau limbique et **bande de ménisque lacrymal** concave en bord inférieur (`tear-meniscus-v1`). |
| Cils | `src/eyelash_pipeline.rs`, `src/shaders/eyelash.wgsl` | `EyelashPipeline` (variantes 1× et MSAA 4× A2C), `EyelashUniform` (`bytemuck::Pod`, 352 o), `EyelashColorPreset` (`EYELASH_COLORS`). Rubans/fibres de cils avec masque alpha, courbure paramétrique racine → pointe (`t²`), atténuation de pointe, assombrissement racine et teinte/intensité indépendantes par rangée supérieure / inférieure (`eyelash-color-v2`, `detailFloor = 0,8`, `detailGain = 0,2`). |
| Strass & Bijoux PBR | `src/jewelry_pipeline.rs`, `src/shaders/jewelry_pbr.wgsl` | `JewelryPipeline`, `JewelryUniform` (`bytemuck::Pod`, 320 o), `JewelryMetalPreset` (Argent, Or jaune, Or rose, Titane noir) et `JewelryGemPreset` (Strass diamant `IOR 2,42`, Cristal, Cristal rose, Améthyste). Mode Métal PBR (`metallic = 1`, `roughness = 0,22`) et mode Gemme/Strass à IOR élevé, **dispersion chromatique RGB** aux angles rasants et double lobe spéculaire net. |
| Façade WASM & tests Metal | `src/lib.rs`, `tests/material_pipelines.rs` | Exports publics + compilation des 4 nouveaux pipelines dans `probe_webgpu_pipelines` (`wasm32` sans DOM) ; 5 nouveaux tests (1 unitaire layout/Pod/presets + 4 tests hors-écran Metal M4). |

## Mesures sur vrai GPU Metal (Mac mini Apple M4)

Exécuté via Portly (`cargo test --locked --release -- --nocapture --test-threads=1`), Rust `1.97.1`, `wgpu 30.0.1`, adaptateur `Apple M4` (`backend = Metal`). Chaque temps de rendu est la médiane de 11 images après 3 images de chauffe, synchronisées par `device.poll(PollType::wait_indefinitely())` hors relecture CPU.

### 1. Qualification des 4 nouveaux pipelines matériaux (512², profil `release`)

| Pipeline | Vérifications effectuées | Mesures exactes (Metal M4) | Temps médian GPU (512²) | Statut |
| --- | --- | --- | ---: | :---: |
| **Cheveux Kajiya-Kay (`HairPipeline`)** | Cible `MsaaRenderTarget` 4× (`allocation_count = 1`), pixels non noirs, **alpha-to-coverage** vs 1×, test pur couverture 50 % sur fond blanc, mélanine Brun vs Blond | `185 257 px` couverts ; A2C vs 1× : **`71 884 px`** (`moy = 40,91 / 255`, `max = 225`) ; couverture 50 % centre R : **`158` (MSAA 4× A2C)** vs **`60` (1×)** ; Brun vs Blond : `185 257 px` (`moy = 46,55 / 255`) | **`0,964 ms`** | Validé |
| **Yeux & Cornée (`EyePipeline`)** | Pixels non noirs, **hétérochromie** œil gauche (`+X`, bleu) vs œil droit (`-X`, vert), hétérochromie vs symétrique, **ménisque lacrymal** actif vs désactivé | `75 525 px` couverts ; œil gauche (`+X`) `B - G = +65,7`, œil droit (`-X`) `G - B = +70,8` ; hétéro vs sym : **`18 148 px`** (`moy = 50,82 / 255`) ; ménisque : **`10 526 px`** (`moy = 3,12`, `max = 56 / 255`) | **`0,937 ms`** | Validé |
| **Cils (`EyelashPipeline`)** | Pixels non noirs (1× et MSAA 4× A2C), cils natifs vs teintés (bleu supérieur / prune inférieur) | `85 554 px` couverts (`84 597 px` en MSAA 4×) ; natifs vs teintés : **`85 554 px`** (`moy = 56,99 / 255`, `max = 146`) | **`0,916 ms`** | Validé |
| **Strass & Bijoux (`JewelryPipeline`)** | Pixels non noirs, Métal Or jaune vs Strass Diamant (`IOR 2,42`), **dispersion chromatique RGB** (`0,065` vs `0`), métaux Or / Argent / Or rose sur tore | `133 734 px` couverts ; Métal vs Strass : **`133 734 px`** (`moy = 105,68 / 255`, `max = 211`) ; dispersion RGB : **`27 154 px`** (`moy = 2,39`, `max = 10`) ; Or vs Argent `113 304 px`, Or vs Or rose `113 084 px` | **`0,580 ms`** | Validé |

### 2. Non-régression Lot 38a (`tests/render_parity.rs`, même exécution release)

- `flow` WGSL vs `makeup-core` CPU : `4,768e-7` en 256² (`2,52 ms`), `3,576e-7` en 1024² (`5,77 ms`).
- `compose_km` overlay (`color`/`transmit`/`surface`) et baked : **`0/255`** (0 canal divergent).
- `reduce_totals` GPU vs CPU : **`1,070e-10`** ; conservation `flow` : `5,684e-12` ; bilan `erase` : `2,274e-12`.
- `SkinPipeline` : `allocs = 1`, `52 468 px` modifiés (`moy = 11,00 / 255`), `1,769 ms` (512²) / `2,228 ms` (1024²) sous charge concurrente du Mac.

## Compilation `wasm32-unknown-unknown --release` et poids

Compilé via Portly avec `cargo build --locked --release --target wasm32-unknown-unknown`, lié par `wasm-bindgen 0.2.130 --target web` et optimisé par `wasm-opt -Oz --converge` (zéro dépendance DOM).

| Artefact | Octets bruts | Octets gzip (`gzip -9n`) | Évolution vs Lot 38a (gzip) |
| --- | ---: | ---: | ---: |
| `makeup_render.wasm` (Cargo release `wasm32-unknown-unknown`) | `1 494 772` | `324 647` | `+10 942` o |
| **`makeup_render_bg.wasm` (après `wasm-bindgen` + `wasm-opt -Oz`)** | `202 199` | **`65 932`** | **`+10 446` o** |
| `makeup_render.js` (liaison JS WebGPU sans DOM) | `60 401` | `11 640` | `+44` o |
| **Total livré (`_bg.wasm` + `.js`)** | `262 600` | **`77 572`** | **`+10 490` o** |

## Vérifications et reproduction locale

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
job=$("$portly" temp 'cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo clippy --locked --target wasm32-unknown-unknown -- -D warnings && cargo test --locked --release -- --nocapture --test-threads=1 && cargo build --locked --release --target wasm32-unknown-unknown' --path "$PWD/crates/makeup-render" --timeout 30m)
"$portly" wait "$job"
```

- `cargo fmt --check` : vert.
- `cargo clippy --locked --all-targets -- -D warnings` : 0 erreur, 0 avertissement.
- `cargo clippy --locked --target wasm32-unknown-unknown -- -D warnings` : 0 erreur, 0 avertissement.
- `cargo test --locked --release -- --nocapture --test-threads=1` : **9 / 9 tests réussis** (5 `material_pipelines` + 4 `render_parity`).
- `cargo build --locked --release --target wasm32-unknown-unknown` : vert (`65 932` o gzip après `wasm-bindgen` + `wasm-opt -Oz`).
