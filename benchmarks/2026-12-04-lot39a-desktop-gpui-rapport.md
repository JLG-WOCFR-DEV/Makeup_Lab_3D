# Lot 39a — Fondation du studio natif Rust `apps/desktop-gpui/` (`gpui-kit` + `gpui-fast` + `nsh-platform-macos` + `makeup-render`)

Branche `t3/lot39a-desktop-gpui-nsh`. La nouvelle application autonome [`apps/desktop-gpui/`](../apps/desktop-gpui/Cargo.toml) pose la fondation du studio natif macOS en Rust pur (`#![forbid(unsafe_code)]` sur tous les fichiers sources et tests), adossée aux moteurs partagés `crates/makeup-render` (`wgpu 30.0.1`) et `crates/makeup-core`, à `gpui-kit 0.8.0` + `gpui-fast 0.1.10`, et à `nsh-platform-macos 0.7.2` pour la préparation Native Shell / Vibrancy.

## Dépendances verrouillées (Rust 1.97.1 stable)

Toutes les versions sont épinglées dans [`apps/desktop-gpui/Cargo.toml`](../apps/desktop-gpui/Cargo.toml) et [`apps/desktop-gpui/Cargo.lock`](../apps/desktop-gpui/Cargo.lock), alignées sur les versions validées au Lot 36 (aucune dépendance nightly) :

| Composant | Version verrouillée | Notes |
| --- | --- | --- |
| `wgpu` / `makeup-render` | `=30.0.1` / path `../../crates/makeup-render` | Contexte Metal headless, compute WGSL (`deposit`, `erase`, `compose_km`, `reduce_totals`), Peau PBR et `DynamicRenderTarget`. |
| `makeup-core` | path `../../crates/makeup-core` | `Product`, `Parameters`, `PigmentModel::PigmentKmV1`, `region_code`. |
| `gpui-kit` + `gpui-fast` | `=0.8.0` (`gpui-fast`, `component`) + `=0.1.10` | L'ensemble des crates `gpui-fast-*` est épinglé à `0.1.10` (et `gpui-component-macros` à `0.8.0`) afin d'empêcher la résolution transitive vers `gpui-fast-macros 0.1.20` qui échoue en E0658 (`trim_prefix`) sur Rust 1.97.1 stable. |
| `nsh-platform-macos` | `=0.7.2` (`default-features = false`) | Liaison Native Shell macOS (`AppOptions`, `Appearance::Dark`, `ActivationPolicy::Regular`, `Limits::standalone`, `transparent` synchronisé sur Liquid Glass / Opaque). |
| `pollster` / `image` | `=0.4.0` / `0.25` (`default-features = false`) | Exécution synchrone Metal + emballage BGRA `RenderImage`. |

## Architecture livrée (« Liquid Glass » / Sillage)

| Module | Fichier | Rôle et contrats |
| --- | --- | --- |
| Thème Liquid Glass | `apps/desktop-gpui/src/theme.rs` | Tokens exacts `Fluid-simulation` / Sillage : fond `#06080c`, TitleBar `34 px` `#0b0d1238` (Vibrancy) / `#0b0d12` (opaque), bordure `#ffffff1c`, dock/boutons `#10121a6b` (42 %), panneau gauche `#0d0e14b3` (70 %), menu clic droit `#0d0e14c4` (77 %), bordure verre `#ffffff2b`, texte `#f7f5f0` / secondaire `#b6b7b9`, actif ivoire `#e7e8d8` (texte `#16171b`), focus `#fff3a7`, et bascule `.solid-ui` `#16171d`. |
| État & clamping menu | `apps/desktop-gpui/src/state.rs` | État unifié (`RenderSettings`, `BrushSettings`, `SectionToggles`, `BrushContextMenu`), 4 presets d'éclairage, `Neutral`/`AgX`, symétrie, réserve pinceau, mode Miroir de loge et fonction déterministe `clamp_context_menu_position` garantissant le maintien sous la TitleBar `34 px` et dans les bornes de la fenêtre. |
| Profil Native Shell | `apps/desktop-gpui/src/shell.rs` | `NativeShellProfile` expose `build_nsh_app_options` (`nsh_platform_macos::AppOptions`) et `build_gpui_window_options` (`TitlebarOptions { appears_transparent: true, traffic_light_position }`, `app_owns_titlebar_drag: true`, `WindowBackgroundAppearance::Blurred` en mode Liquid Glass / `Opaque` en mode `.solid-ui`). |
| Pont rendu `wgpu` Metal | `apps/desktop-gpui/src/viewport.rs` | `MakeupViewportRenderer` pilote `RenderContext`, `PaintPipeline`, `SkinPipeline`, `DynamicRenderTarget` (pré-allouée `1024²`, `allocation_count == 1`), `SkinMesh::create_face_dome`, `SkinTextures::create_synthetic_skin` et 5 calques `makeup-core` (`leftCheek`, `rightCheek`, `upperLip`, `lowerLip`, `gloss`), rend en hors-écran RGBA8 puis convertit en `Arc<RenderImage>` BGRA pour GPUI. |
| Overlays GPUI & entrée | `apps/desktop-gpui/src/ui.rs`, `src/main.rs` | Viewport plein écran interactif (clic gauche dépôt/gomme GPU, clic droit menu contextuel pinceau façon Photoshop ancré/clampé + fermeture `Escape`), TitleBar custom `34 px`, panneau gauche d'options graphiques à 4 sections repliables (*Rendu & Peau PBR*, *Éclairage & Tone Mapping*, *Visage vivant & Salon*, *Performance*) et dock vertical flottant pinceaux (cibles `≥ 44 px`). |
| Preuve capture masquée | `apps/desktop-gpui/tests/gpui_capture.rs` | Test `harness = false` sur le thread principal macOS ouvrant une fenêtre masquée GPUI (`show: false`), rendant le viewport Metal + overlays Liquid Glass, puis ouvrant le menu clic droit à `(640, 400)` et vérifiant les pixels rendus via `window.render_to_image()`. |

## Mesures vérifiées sur Apple M4 (macOS 27.0.1, Rust 1.97.1, Portly)

Exécution bornée supervisée par Portly (`/Applications/Portly.app/Contents/Resources/portly-cli temp ... --path apps/desktop-gpui --timeout 30m`). Aucune fenêtre visible n'a été ouverte pendant les vérifications.

| Vérification | Commande | Résultat mesuré |
| --- | --- | --- |
| Formatage | `cargo fmt --check` | **Vert** (0 diff) |
| Tests unitaires + Metal offscreen | `cargo test --locked -- --nocapture` (`src/lib.rs`) | **6 / 6 réussis** en `0,18 s` (thème Liquid Glass / Opaque, clamping menu clic droit, état studio, `nsh-platform-macos::AppOptions`, rendu Metal `512²` & `768²` avec `allocation_count = 1` et conversion `RenderImage` BGRA) |
| Preuve composition GPUI fenêtre masquée | `tests/gpui_capture.rs` (`cargo test --locked`) | **Réussie** (`1280 × 800`, **`433 265` px peau PBR**, **`527 790` px chrome Liquid Glass**, **`65 240` px modifiés** à l'ouverture du menu contextuel clic droit ; passe Metal+KM `9,238 ms` en profil debug, `646,220 ms` bout en bout incluant ouverture fenêtre masquée et 2 captures) |
| Qualité statique | `cargo clippy --locked --all-targets -- -D warnings` | **Vert** (`0` erreur, `0` avertissement sur la crate) |
| Build release macOS (`aarch64-apple-darwin`) | `cargo build --locked --release` (`opt-level = "s"`, `panic = "abort"`, `strip = "debuginfo"`) | **Vert** en **`4 min 04 s`** (build à froid complet avec `gpui-kit`, `gpui-component`, `nsh-platform-macos`, `wgpu`, `makeup-render` et `makeup-core`) |
| Poids du binaire release | `stat -f %z target/release/makeup-desktop-gpui` | **`23 014 336` octets** (`21,95 Mio` / `23,01 Mo`) |
| Sonde release Metal sans fenêtre | `target/release/makeup-desktop-gpui --headless-check` | **`Apple M4` · `Metal`**, `512 × 512`, passe `compose_km` + `SkinPipeline` **`4,766 ms`** (incluant `wait_idle`), `allocs = 1`, `nsh = 0.7.2`, démarrage complet **`321,897 ms`** |

## Découvertes techniques et limites restantes vers 120 FPS zéro-copie

- **Bug amont `use_display_p3` dans `gpui-fast-apple 0.1.10`** : activer `WindowOptions { use_display_p3: true, .. }` déclenche une panique `objc2` en profil debug sur `-[CAMetalLayer setColorspace:]` (`expected '^{CGColorSpace=}', found '^v'`). `NativeShellProfile` laisse donc `display_p3: false` tant que la pile reste sur `gpui-fast 0.1.10`.
- **Pont CPU/BGRA actuel vs zéro-copie GPU 120 FPS** : cette fondation Lot 39a relit la cible hors-écran `wgpu` (`read_active_rgba8_blocking`) et effectue un échange RGBA→BGRA vers `gpui_kit::RenderImage`, suffisant pour qualifier la composition complète et l'interactivité d'édition. Pour atteindre **120 FPS constants (`< 8,33 ms/image`) à 1080p/Retina**, le lot suivant devra remplacer cette relecture par un partage direct de texture Metal (`IOSurface` / `CAMetalLayer` sous-jacent ou élément GPUI `surface` alimenté sans passage CPU) et brancher la boucle de rafraîchissement sur `CVDisplayLink` / `CADisplayLink`.
- **Hébergement Native Shell complet** : `nsh-platform-macos 0.7.2` est lié, compilé et configuré via `NativeShellProfile::build_nsh_app_options`, tandis que la boucle de fenêtre active repose sur `gpui-kit` (`WindowBackgroundAppearance::Blurred`). L'hébergement direct d'une vue NSH (`AppView`) ou d'un `NSVisualEffectView` dédié derrière la `CAMetalLayer` reste une étape dédiée, tout comme le chargement de l'avatar MetaHuman glTF/GLB complet (Lot 38b) et la pression stylet native.
- **Périmètre préservé** : aucune modification n'a été apportée dans `apps/web-studio/`, `packages/`, `crates/makeup-core/`, `crates/makeup-render/`, `experimental/rust-spike/` ni aux fichiers racine npm.

## Reproduction locale

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
dir="$PWD/apps/desktop-gpui"
job=$("$portly" temp 'cargo fmt --check && cargo test --locked -- --nocapture && cargo clippy --locked --all-targets -- -D warnings && cargo build --locked --release' --path "$dir" --timeout 30m)
"$portly" wait "$job"
```
