# Lot 38a — Fondation `crates/makeup-render` (`wgpu` + Compute shaders peinture WGSL + Peau PBR)

Branche `t3/lot38a-makeup-render-wgpu`, depuis `main` (`5220b55`). La crate [`makeup-render`](../crates/makeup-render/Cargo.toml) pose les fondations du moteur 3D `wgpu` (`30.0.1`, identique au Lot 36) avec `#![forbid(unsafe_code)]`, zéro dépendance DOM, dépendance directe à `crates/makeup-core`, exécution native sur **Apple M4 Metal** et compilation propre en **`wasm32-unknown-unknown --release`**.

## Ce qui est livré

| Module / Shader | Fichiers | Rôle et contrats portés |
| --- | --- | --- |
| Contexte GPU, cible dynamique & `PipelineCache` | `crates/makeup-render/src/context.rs` | `RenderContext` headless (Metal natif & WebGPU `wasm32`), détection `Features::PIPELINE_CACHE` + clé `wgpu::util::pipeline_cache_key`, attachement de `wgpu::PipelineCache` et sauvegarde atomique sur disque (`get_data()` + `.tmp` + `rename`) sans bloc `unsafe` ; `DynamicRenderTarget` allouée une seule fois à taille max (`allocation_count == 1`) avec viewport/scissor dynamiques sans réallocation ; helpers de lecture buffer/texture respectant l’alignement `COPY_BYTES_PER_ROW_ALIGNMENT` (256 o). |
| Compute peinture WGSL | `crates/makeup-render/src/paint_pipeline.rs`, `src/shaders/paint_compute.wgsl` | 5 compute pipelines WGSL : `deposit` (empreinte + grain déterministe `u32` + transfert `surface-film-v1` sur `P/B/V/W`), `erase` (effacement progressif conservatif sur le bilan `W`), `flow` (`surface-flow-v1`, 4 voisins dans l’ordre exact `(-1,0), (+1,0), (0,-1), (0,+1)`, hauteur matérialisée avant branches, ping-pong GPU), `compose_km` (`pigment-km-v1` / `alpha`, modes `overlay` et `baked` vers textures RGBA8 `color`, `transmit`, `surface`) et `reduce_totals` (réduction GPU en mémoire partagée par blocs de 512 cellules, zéro relecture de l’atlas complet). |
| Rendu Peau PBR WGSL | `crates/makeup-render/src/skin_pipeline.rs`, `src/shaders/skin_pbr.wgsl` | `SkinPipeline`, `SkinMesh` (5 attributs ≤ limite 8 WebGPU : position, normale, tangente, UV0 peau, UV1 maquillage), `SkinTextures` (albédo sRGB, normale Epic linéaire `normalScale=(1,-1)`, SRMF linéaire `F0 = 0,08 × R`), composition du film KM overlay (`R_m + T_m²·skin / (1 - R_m·skin)`), diffusion sous-cutanée adoucie atténuée par la couverture, double lobe GGX + clearcoat, éclairage studio 3 points (clé/remplissage/contour) + ambiante hémisphérique, tonemapping commutable **Neutral** / **AgX** et sortie sRGB RGBA8. |
| Façade & tests d’intégration Metal | `crates/makeup-render/src/lib.rs`, `tests/render_parity.rs` | Exports publics + point d’entrée `wasm32` sans DOM (`probe_webgpu_pipelines`) ; 4 tests d’intégration exécutés sur le vrai GPU Metal M4. |

## Mesures sur vrai GPU Metal (Mac mini Apple M4)

Exécuté via Portly (`cargo test -- --nocapture --test-threads=1` et `cargo test --release -- --nocapture --test-threads=1`), Rust `1.97.1`, `wgpu 30.0.1`, adaptateur `Apple M4` (`backend = Metal`, `Features::PIPELINE_CACHE = false`).

### 1. Parité WGSL vs `makeup-core` CPU

| Vérification | Grille / Scénario | Seuil requis | Écart mesuré | Temps GPU (release) | Statut |
| --- | --- | ---: | ---: | ---: | :---: |
| `flow` WGSL vs `makeup_core::flow::advance` | 256² (12 pas, masque multi-régions + bords) | `≤ 1,2e-6` | **`4,768e-7`** | `2,73 ms` | Validé |
| `flow` WGSL vs `makeup_core::flow::advance` | 1024² (8 pas, masque multi-régions + bords) | `≤ 1,2e-6` | **`3,576e-7`** | `5,43 ms` | Validé |
| `compose_km` overlay (`color` / `transmit` / `surface`) | 256² (3 calques : blush poudre + rouge crème + gloss) | `≤ 1/255` | **`0/255`** (0 canal sur 3 × 262 144 o) | — | Validé |
| `compose_km` baked (`km_over` sur carnation) | 256² (3 calques) | `≤ 1/255` | **`0/255`** (0 canal) | — | Validé |
| `reduce_totals` GPU vs `PaintAtlas::material_totals` CPU | 256² (`FiniteBrushPlan` + `deposit` + `erase`) | `≤ 1e-4` | **`1,070e-10`** | — | Validé |
| Conservation de masse sous 10 pas `flow` (séchage + diffusion) | 256² (`P + B + V + released`) | `≤ 1e-4` | **`5,684e-12`** | — | Validé |
| Bilan conservatif `deposit` → `erase` | 256² (`P + B + V + released`) | `≤ 1e-4` | **`2,274e-12`** | — | Validé |
| Volume relu par `reduce_totals` vs atlas | 256² (128 blocs × 32 o vs 1 048 576 o) | Zéro relecture atlas | **`4 096 o`** (`256×` moins) | — | Validé |

### 2. Rendu Peau PBR hors-écran et viewport dynamique (Apple M4 Metal)

Cible `DynamicRenderTarget` allouée une seule fois à `1024 × 1024` (`allocation_count = 1`), maillage dôme facial `64 × 64` (8 192 triangles), textures peau `256²` + atlas maquillage KM `512²`. Temps d’image = médiane de 11 images après 3 images de chauffe, synchronisées par `device.poll(PollType::wait_indefinitely())` hors lecture CPU.

| Mesure | Résultat |
| --- | ---: |
| Allocations de cible entre 512² et 1024² | **`1`** (aucune réallocation) |
| Pixels peau couverts (512² / 1024²) | `232 976` px / `931 872` px |
| Différence avant/après maquillage (512², Neutral) | **`52 468` pixels modifiés**, écart RGB moyen **`11,00 / 255`** |
| Différence tonemapping Neutral vs AgX (1024²) | Vérifiée (`max_diff ≥ 3`, `> 50 000` canaux) |
| Temps d’image GPU Metal (profil `debug`) — 512² / 1024² | `0,942 ms` / `1,286 ms` |
| **Temps d’image GPU Metal (profil `release`) — 512² / 1024²** | **`0,617 ms`** / **`1,151 ms`** |

## Compilation `wasm32-unknown-unknown --release` et poids

Compilé via Portly avec `opt-level = "s"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, puis lié par `wasm-bindgen 0.2.130 --target web` et optimisé par `wasm-opt -Oz --converge` (sans aucune dépendance DOM).

| Artefact | Octets bruts | Octets gzip (`gzip -9n`) |
| --- | ---: | ---: |
| `makeup_render.wasm` (Cargo release `wasm32-unknown-unknown`) | `1 435 695` | `313 705` |
| **`makeup_render_bg.wasm` (après `wasm-bindgen` + `wasm-opt -Oz`)** | `144 736` | **`55 486`** |
| `makeup_render.js` (liaison JS WebGPU sans DOM) | `60 347` | `11 596` |
| **Total livré (`_bg.wasm` + `.js`)** | `205 083` | **`67 082`** |

## Limites documentées (hors périmètre 38a)

- **`PipelineCache` sur Metal et `#![forbid(unsafe_code)]`** : dans `wgpu 30.0.1`, `Device::create_pipeline_cache` est `unsafe fn` et le backend Metal publié annonce `Features::PIPELINE_CACHE = false` sur Apple M4 (déjà documenté au Lot 36). `RenderContext` câble donc la détection, la clé `pipeline_cache_key()`, l’injection externe `attach_pipeline_cache(...)`, la transmission aux 6 pipelines (`cache: ctx.pipeline_cache()`) et la sauvegarde atomique `save_pipeline_cache(...)`, tout en maintenant `#![forbid(unsafe_code)]` dans `crates/makeup-render`.
- **Périmètre des sous-lots suivants** : le chargeur glTF/GLB + KTX2, `smudge`/`pickup` GPU, les pochoirs/sous-zones, les yeux/cheveux/cils/bijoux et la passe GTAO/Shooting relèvent des sous-lots **38b** et **38c**. Aucune modification n’a été apportée dans `apps/web-studio/src/`, `packages/`, `experimental/rust-spike/` ni `crates/makeup-core/`.

## Vérifications et reproduction locale

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
job=$("$portly" temp 'cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo clippy --target wasm32-unknown-unknown -- -D warnings && cargo test -- --nocapture --test-threads=1 && cargo build --release --target wasm32-unknown-unknown' --path "$PWD/crates/makeup-render" --timeout 30m)
"$portly" wait "$job"
```

- `cargo fmt --check` : vert.
- `cargo clippy --all-targets -- -D warnings` : 0 erreur, 0 avertissement.
- `cargo clippy --target wasm32-unknown-unknown -- -D warnings` : 0 erreur, 0 avertissement.
- `cargo test` (natif Metal debug + release) : **4 / 4 tests réussis**.
- `cargo build --release --target wasm32-unknown-unknown` : vert (`55 486` o gzip après `wasm-bindgen` + `wasm-opt -Oz`).
