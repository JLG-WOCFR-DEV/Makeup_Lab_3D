# Lot 37b — Portage bit à bit du moteur `paint_engine` et du domaine `v0.25` dans `crates/makeup-core`

Branche `t3/lot37b-paint-engine-rust`, depuis `main` (`933c548`). La crate [`makeup-core`](../crates/makeup-core/Cargo.toml) couvre désormais le domaine `MakeupLook` v0.1 à v0.25, les archives `.makeup`, le flux `surface-flow-v1`, le score CIELAB et le moteur de peinture CPU complet (`paint_engine`), sans aucun bloc `unsafe` (`#![forbid(unsafe_code)]`) et sans dépendance DOM.

## Ce qui est livré

| Module | Fichiers | Contrat porté |
| --- | --- | --- |
| `domain` v0.25 | `crates/makeup-core/build.rs`, `src/domain/types.rs`, `src/domain/mod.rs`, `src/domain/products.rs` | Schéma `0.25.0` compilé dans la table commune (`1..=25`), `faceGems` (plafond 400, chronologie commune `strokes`/`toolCleanEvents`/`shadeSwaps`/`faceGems`, ancrage identique au sein d’un même groupe), `product.fx` (`makeup-fx-v1`), `brush-contact-v3` + `brush-stencil-v1` (refusé sur `mode: "smudge"`), `paintMapping` facultatif (masque `p1-regions-v9` autorisé uniquement avec `paintMapping`). |
| `paint_engine::optics` | `src/paint_engine/optics.rs` | Modèles `alpha` et `pigment-km-v1` (`km_layer`, `km_over`, `km_coefficients` par recherche section d’or en 80 itérations). |
| `paint_engine::stamps` & `contact` | `src/paint_engine/stamps.rs`, `src/paint_engine/contact.rs`, `build.rs` (`subzones.rs`) | `stroke_stamps`, `grain_noise` (`u32` bit à bit identique à `Math.imul`/`>>> 0`), `brush-contact-v1/v2/v3`, six pochoirs `brush-stencil-v1` (distances signées exactes + symétrie `flip`), rasterisation scanline `face-subzones-v1` + îlots `v0.10`, `contact_area`. |
| `paint_engine::brush_transfer` & `film` | `src/paint_engine/brush_transfer.rs`, `src/paint_engine/film.rs` | Réserve finie `finite-brush-v1/v2`, profil de mascara `mascara-profile-v1`, profil de film `surface-film-v1` (canaux P/B/V/W, bilan invariant sous séchage), intervalles `flow_spans` et séchage analytique / pas 30 Hz. |
| `paint_engine::pickup` | `src/paint_engine/pickup.rs` | `brush-pickup-v1` et `brush-pickup-v2` (surface continue multi-calques `continuous-skin-v1`), `clean_tool` (réserve L/P/B/V portés & retirés). |
| `paint_engine::fx` | `src/paint_engine/fx.rs` | `makeup-fx-v1` (rotation OKLab `duochrome_shift_color`, `fresnel_weight`, `glitter_response`), `makeup-sparkle-v1`, `brow-cosmetics-v1` et `is_fuzz_coating`. |
| `paint_engine::atlas` | `src/paint_engine/atlas.rs`, `src/paint_engine/mod.rs` | `PaintAtlas` (`replay`, `advance_to_tick`, `apply_batch`, `checkpoint`, `compose`, `material_totals`, `mass`), tuiles adaptatives `atlas-density-v1..v4`, filtrage bilinéaire `layer-filter-v1`, couture `SEAM_NEIGHBOURS`, textures RGBA8 `color`, `surface`, `transmit`, `brows`, `fuzz`, `finish` et `fx.{duo,glow,params,tint}` uniquement si un calque porte un fini FX. Stockage par `Vec` sans monomorphisation `HashMap`/`BTreeMap` pour contenir la taille WASM et accélérer les boucles. |
| Façade WASM & harnais | `src/wasm.rs`, `examples/parity.rs`, `tests/core.rs`, `tests/reference.ts`, `scripts/verify-makeup-core-parity.mjs` | Nouvelles fonctions WASM `replay_look_checkpoint` et `replay_and_compose`, commande `parity paint`, tests unitaires Rust v0.25 + `paint_engine` et golden tests croisés Rust ↔ TypeScript ↔ WASM. |

## Mesures WASM (`wasm32-unknown-unknown --release` + `wasm-bindgen` + `wasm-opt -Oz`)

| Artefact | Octets bruts | Octets gzip (`gzip -9n`) |
| --- | ---: | ---: |
| `makeup_core.wasm` (Cargo release `opt-level = "s"`) | 947 131 | 278 796 |
| `makeup_core_bg.wasm` (après `wasm-bindgen` et `wasm-opt -Oz`) | 584 157 | **245 601** |
| `makeup_core.js` (liaison JS sans DOM) | 15 401 | 3 292 |

Le module livré reste **sous le budget de 250 000 octets gzip** (`245 601` octets, soit `+49 361` octets gzip par rapport au Lot 37a à `196 240` octets). Le module et sa liaison JS totalisent `248 893` octets gzip.

## Parité croisée Rust ↔ TypeScript ↔ WASM

### Validation `domain` (v0.1 à v0.25)

- Les **25 versions de schéma** (`0.1.0` à `0.25.0`), les variantes de masque `v0.8`, `v0.24`, `v0.25` (avec et sans `paintMapping`), un look `v0.25` complet (`product.fx` duochrome + paillettes + fluorescence, `brush-contact-v3` + `brush-stencil-v1`, `shadeSwaps`, `faceGems` en groupe miroir) et les six styles publiés sont acceptés à l’identique par TypeScript, Rust natif et WASM.
- Les **46 contre-exemples** (dont les 35 du Lot 37a + 11 cas négatifs `v0.25` : `p1-regions-v9` sans `paintMapping`, `product.fx` en v0.24, `brush-contact-v3` sur `mode: "smudge"`, `brush-contact-v3` sans pochoir, pochoir sur `brush-contact-v2`, strass sur geste inconnu, `swapCount` en avance sur un remplacement ultérieur, groupe de strass à ancrage scindé, groupe décroissant, identifiant d’historique dupliqué) sont rejetés par les trois moteurs.
- Tous les goldens du Lot 37a (8 archives `.makeup`, 3 familles de flux, 9 comparaisons CIELAB) conservent exactement leurs empreintes SHA-256 dans `crates/makeup-core/tests/golden.json`.

### Moteur `paint_engine` (rejeu + composition CPU à 1024²)

Durées en millisecondes, médianes de 5 exécutions après 1 chauffe sur Mac mini M4 (Rust natif `release` avec `opt-level = "s"` vs TypeScript sous Node 26.12.1 / V8, entrées déjà décodées hors chronomètre).

| Étude | Gestes | Cellules | FX | Écart max Float32 (`scalar`/`material`/`tools`) | Écart max `/255` (textures) | Bits SHA-256 identiques | TS rejeu / comp. / total (ms) | Rust rejeu / comp. / total (ms) | Gain rejeu | Gain comp. | Gain total |
| --- | ---: | ---: | :---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: |
| `clean-girl` (`km`, overlay) | 46 | 2 135 267 | non | **0** | **0/255** | oui (natif + WASM) | 484,7 / 241,9 / 728,8 | 149,4 / 19,8 / 169,2 | **3,24×** | **12,21×** | **4,31×** |
| `latte` (`km`, overlay) | 58 | 2 300 421 | non | **0** | **0/255** | oui (natif) | 721,1 / 250,9 / 982,6 | 213,3 / 23,3 / 235,8 | **3,38×** | **10,75×** | **4,17×** |
| `smoky-alpha` (`alpha`, non-overlay) | 145 | 1 746 157 | non | **0** | **0/255** | oui (natif) | 1 533,2 / 138,6 / 1 681,6 | 439,8 / 12,3 / 453,2 | **3,49×** | **11,27×** | **3,71×** |
| `complet-v025` (`km`, overlay, pochoir/pickup/erase/flow/FX) | 7 | 508 996 | oui | **0** | **0/255** | oui (natif + WASM) | 43,4 / 22,9 / 66,3 | 21,6 / 5,7 / 27,3 | **2,01×** | **4,02×** | **2,43×** |

### Lecture des mesures et limites

- **Parité bit à bit vérifiée** : sur les quatre études — couvrant `deposit` (`finite-brush-v1`/`v2`), `smudge` (`brush-pickup-v1`/`v2`), `erase`, `toolCleanEvents`, `surface-flow-v1`, `brush-contact-v1`/`v2`/`v3`, `brush-stencil-v1` (`star`, `wing` retourné), `mascara-profile-v1`, `continuous-skin-v1`, `cosmetic-surface-v1`, `makeup-sparkle-v1`, `makeup-fx-v1` (duochrome, paillettes, fluorescence), `alpha` et `pigment-km-v1` — les tampons Float32 (`scalar`, `material`, `tools`) et toutes les textures RGBA8 composées (6 sorties historiques + 4 sorties FX) sont **identiques au bit près** entre TypeScript, Rust natif et WASM (`0` d’écart Float32, `0/255`, mêmes empreintes SHA-256).
- **Gains de vitesse** : sur les trois looks réels publiés (`clean-girl`, `latte`, `smoky-alpha`), Rust natif dépasse la cible de `≥ 3×` aussi bien sur le rejeu seul (`3,24×` à `3,49×`) que sur le total rejeu + composition (`3,71×` à `4,31×`), et atteint **`10,75×` à `12,21×`** sur la composition CPU. Sur le court look synthétique `complet-v025` (7 gestes, 32 ticks d’étalement actif), le gain total est de `2,43×` car la référence TypeScript délègue déjà ses pas `surface-flow-v1` au noyau Rust/WASM du Lot 27 (`advanceFlowKernel`) et la crate Rust est compilée en `opt-level = "s"` pour respecter le budget WASM.
- **Limites hors périmètre 37b** :
  - L’intégration du module WASM dans le Studio Web (`apps/web-studio/src/`) et la suppression/délégation de `packages/paint-engine/` relèvent des lots suivants (zéro modification hors `crates/makeup-core/`, `scripts/verify-makeup-core-parity.mjs`, ce rapport et `AGENTS.md`).
  - La géométrie canonique (`RegionMasks`, `FaceShape`, `HairPicker`, `zone-outlines`) relève du sous-lot 37c ; les grilles régionales adaptatives sont fournies par l’appelant comme dans `PaintAtlas` TypeScript.
  - Note d’environnement : lors des premiers essais, `cargo test` et `cargo clippy` ont tourné sous Portly ; le démon Portly est ensuite devenu injoignable en cours de session (`Error: Portly is not running and could not be launched`), si bien que la passe finale bornée (`cargo fmt --check`, `cargo clippy`, `cargo test`, `build-wasm.sh`, `verify-makeup-core-parity.mjs`) a été exécutée directement dans le worktree (aucun serveur persistant lancé).

## Vérifications et reproduction locale

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
job=$("$portly" temp 'cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test && cargo build --locked --release --target wasm32-unknown-unknown' --path "$PWD/crates/makeup-core" --timeout 30m)
"$portly" wait "$job"

job=$("$portly" temp 'node scripts/verify-makeup-core-parity.mjs' --path "$PWD" --timeout 30m)
"$portly" wait "$job"
```

- `cargo fmt --check` : vert.
- `cargo clippy --all-targets -- -D warnings` : 0 erreur, 0 avertissement.
- `cargo test` : 11 tests unitaires et d’intégration réussis (dont 2 nouveaux tests complets `v025_domain_positive_and_negative_cases` et `paint_engine_optics_stencils_fx_and_replay_invariants`).
- `cargo build --locked --release --target wasm32-unknown-unknown` + `sh build-wasm.sh` : vert, `245 601` o gzip (< `250 000` o).
- `node scripts/verify-makeup-core-parity.mjs` : vert (25 versions, 46 rejets, 8 archives, 3 flux, 9 scores, 4 études `paint_engine` à 0 d’écart Float32 et `0/255`).
- `npx oxfmt --check scripts/verify-makeup-core-parity.mjs crates/makeup-core/tests/reference.ts` : vert.
