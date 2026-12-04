# Lot 39b — Tête MetaHuman `.glb`, 5 pipelines matériaux Lot 38b, caméra orbitale & peinture 3D BVH dans `apps/desktop-gpui/`

Branche `t3/lot39b-desktop-gpui-metahuman`. Le studio natif Rust [`apps/desktop-gpui/`](../apps/desktop-gpui/Cargo.toml) (`#![forbid(unsafe_code)]` conservé sur l'ensemble des sources et tests) charge désormais la vraie tête **MetaHuman `.glb`** locale (`ada.4ab97aae1367.glb` + textures Epic PNG, yeux, cils `eyelashes.*.glb`, cartes cheveux `bob.glb` recalées via `hair-fit.json` et bijoux faciaux/créoles), branche les **5 pipelines matériaux WGSL** de `crates/makeup-render` avec profondeur cohérente sur GPU, ajoute la **caméra orbitale** (clic droit + glisser, molette, recadrage `R`) cohabitant avec le **clic droit bref Photoshop** (`< 5 px` et `< 350 ms`), ainsi que la **peinture 3D interactive** au pointeur par lancer de rayon **BVH `makeup_core::geometry::bvh`**.

## Dépendances verrouillées (Rust 1.97.1 stable)

Toutes les versions existantes restent strictement verrouillées (`gpui-kit =0.8.0`, `gpui-fast* =0.1.10`, `nsh-platform-macos =0.7.2`, `wgpu =30.0.1`, `pollster =0.4.0`), avec deux ajouts pure Rust dans [`apps/desktop-gpui/Cargo.toml`](../apps/desktop-gpui/Cargo.toml) :

| Ajout | Version / features | Rôle |
| --- | --- | --- |
| `gltf` | `=1.4.1`, `default-features = false`, `features = ["names", "utils"]` | Parsing binaire GLB (tête MetaHuman, yeux, cils, cheveux), matrices de nœuds et lecture d'attributs (`POSITION`, `NORMAL`, `TANGENT`, `TEXCOORD_0`, `TEXCOORD_1`). |
| `image` | `0.25`, `default-features = false`, `features = ["png"]` | Décodage PNG pure Rust des textures Epic (`head_basecolor`, `head_normal`, `head_srmf`, `eyes_color`, `eyelashes`, `bob-attribute`, `bob-tangent`) + emballage BGRA `RenderImage`. |

## Architecture livrée

| Module | Fichier | Rôle et contrats |
| --- | --- | --- |
| Chargeur MetaHuman & BVH | `apps/desktop-gpui/src/avatar_loader.rs` | Résout automatiquement les assets locaux (`MAKEUP_AVATAR_DIR`, racine du dépôt, dépôt git principal depuis un worktree via `.git`, ou `/Volumes/Dev/Code/Makeup_Lab_3D`) avec repli procédural autonome. Extrait UV0 peau et **UV1 canonique `(u, 1.0 - v_glTF)`**, normalise tous les sous-maillages (peau, yeux `+X`/`-X`, cils, cheveux `hair-fit.json`, bijoux) dans le même repère studio et construit une **BVH SAH `makeup_core::geometry::bvh`** (`30 237` nœuds sur les `48 004` triangles peau d'Ada, rayons arrière hors atlas exclus). |
| État caméra, gestes & matériaux | `apps/desktop-gpui/src/state.rs` | Ajoute `OrbitCameraState` (azimut, élévation bornée `[-0,85 ; +0,85]` rad, zoom borné `[0,85 ; 4,20]`, projection rayon NDC ↔ monde exacte, `reset()`), `RightClickGesture` (distinction déterministe `< 5 px` & `< 350 ms` → menu contextuel Photoshop vs glisser/appui long → orbite), réglages matériaux (**Hétérochromie** œil gauche `+X` / œil droit `-X`, visibilité cheveux + teinte, cils, bijoux, mode **Or / Argent / Or rose / Diamant**) et `PaintStampRecord` pour annulation fidèle. |
| Scène 5 pipelines & composition GPU | `apps/desktop-gpui/src/viewport.rs` | Exécute `PaintPipeline` (`deposit`, `erase`, `advance_flow` pour l'estompe, `compose_km`, `reduce_totals`) + les **5 pipelines de `crates/makeup-render`** (`SkinPipeline`, `EyePipeline` avec hétérochromie et ménisque lacrymal, `EyelashPipeline`, `HairPipeline` en **MSAA 4× alpha-to-coverage**, `JewelryPipeline` métaux PBR / gemme Diamant IOR 2,42) partageant une même `StudioCameraUniform`. Des passes profondeur `R32Float` (opaque + cutout alpha cheveux/cils) et un shader de composition plein écran fusionnent les 5 couches dans `DynamicRenderTarget` (`allocation_count == 1`). |
| Interface Liquid Glass & interactions | `apps/desktop-gpui/src/ui.rs`, `src/main.rs` | Section **Matériaux & Avatar** dans le panneau gauche Liquid Glass, compteur de dépôts + bouton **Recadrer (R)** dans la TitleBar `34 px`, bouton **Réinit.** + **Annuler** fidèle dans le dock, peinture 3D continue par clic gauche + glisser (conversion `ObjectFit::Contain` → NDC → BVH → UV canonique → symétrie `1 - u`), orbite clic droit + glisser, clic droit bref Photoshop clampé, molette zoom et raccourci `R`. |
| Preuve capture masquée GPUI | `apps/desktop-gpui/tests/gpui_capture.rs` | Fenêtre masquée GPUI `1280×800` vérifiant la vraie tête MetaHuman `.glb` + 5 pipelines Metal + overlays Liquid Glass + ouverture du menu contextuel clic droit. |

## Mesures vérifiées sur Apple M4 (macOS 27.0.1, Rust 1.97.1, Portly)

Exécution bornée supervisée par Portly (`/Applications/Portly.app/Contents/Resources/portly-cli temp ... --path apps/desktop-gpui --timeout 30m`, job `tmp_5d8cd1e4`, sortie `0`). Aucune fenêtre visible n'a été ouverte.

| Vérification | Commande | Résultat mesuré |
| --- | --- | --- |
| Formatage | `cargo fmt --check` | **Vert** (`0` diff) |
| Tests unitaires + Metal 5 pipelines | `cargo test --locked -- --nocapture` (`src/lib.rs`) | **9 / 9 réussis** en **`3,28 s`** |
| Chargeur MetaHuman `.glb` + BVH | `avatar_loader::tests::loads_real_metahuman_glb_and_bvh_raycast_hits_face_under_1ms` | **`MetaHuman · ada`** : **`25 095` sommets peau**, **`48 004` triangles peau**, **`92 603` triangles totaux**, **`30 237` nœuds BVH**, raycast BVH en **`0,0087 ms`** (`8,7 µs`) à `UV canonique (0,501, 0,493)`, arrière du crâne exclu de l'atlas |
| Rendu 5 pipelines + Peinture 3D + Undo + Orbite | `viewport::tests::metal_5_pipelines_metahuman_render_paint_and_orbit_modify_pixels` | **`113 743` px peau** (`512²`), **`5 385` px modifiés** par dépôt pinceau 3D BVH (avec `undo_last_stroke` exact), **`107 519` px modifiés** par orbite + hétérochromie + bijoux Diamant, **`11,281 ms`** (debug), **`allocs = 1`** sur `512² → 768²` |
| Preuve capture fenêtre masquée GPUI | `tests/gpui_capture.rs` (`cargo test --locked`) | **Réussie** (`1280 × 800`, `MetaHuman · ada`, `5` pipelines, **`260 548` px peau**, **`705 635` px chrome Liquid Glass**, **`63 516` px modifiés** à l'ouverture du menu contextuel clic droit ; `11,659 ms` GPU en debug, `3 627,616 ms` bout en bout) |
| Qualité statique | `cargo clippy --locked --all-targets -- -D warnings` | **Vert** (`0` erreur, `0` avertissement) |
| Build release macOS (`aarch64-apple-darwin`) | `cargo build --locked --release` | **Vert** en **`2 min 37 s`** |
| Poids du binaire release | `stat -f %z target/release/makeup-desktop-gpui` | **`24 529 200` octets** (`23,39 Mio` / `24,53 Mo`) |
| Sonde release Metal sans fenêtre | `target/release/makeup-desktop-gpui --headless-check` | **`Apple M4` · `Metal`**, `MetaHuman · ada`, `25 095` sommets / `48 004` triangles peau (`92 603` triangles totaux), **`5` pipelines actifs**, `512 × 512`, **`5,507 ms`** GPU Metal release (incluant `compose_km`, 5 passes matériaux dont Cheveux MSAA 4× alpha-to-coverage, passes profondeur, composition finale et `wait_idle`), **`allocs = 1`**, `nsh = 0.7.2`, démarrage complet **`1 098,657 ms`** |

## Observations techniques et périmètre

- **Budget GPU release 5 pipelines** : à `5,507 ms` à `512²` (incluant les 5 pipelines matériaux Lot 38b, l'alpha-to-coverage MSAA 4× cheveux, les passes profondeur et la composition finale + synchronisation CPU), la passe Metal complète tient sous le seuil `8,33 ms` d'un rafraîchissement `120 Hz`. L'étape suivante pour tenir `120 FPS` en résolution Retina plein écran reste le partage zéro-copie Metal (`IOSurface` / `CAMetalLayer`) et l'unification d'une passe profondeur partagée dans `makeup-render`.
- **Périmètre strict respecté** : seules les entrées de `apps/desktop-gpui/`, ce rapport `benchmarks/2026-12-04-lot39b-desktop-gpui-metahuman-rapport.md` et la synthèse `AGENTS.md` ont été modifiées ; aucune modification dans `apps/web-studio/`, `packages/`, `crates/makeup-core/`, `crates/makeup-render/` ni les fichiers racine npm.

## Reproduction locale

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
dir="$PWD/apps/desktop-gpui"
job=$("$portly" temp 'cargo fmt --check && cargo test --locked -- --nocapture && cargo clippy --locked --all-targets -- -D warnings && cargo build --locked --release && ./target/release/makeup-desktop-gpui --headless-check' --path "$dir" --timeout 30m)
"$portly" wait "$job"
```
