# Lot 37c — Module `geometry` dans `crates/makeup-core` (Rust / WASM)

Branche `t3/lot37c-geometry-rust`, depuis `main` (`9e2af77`). La crate [`makeup-core`](../crates/makeup-core/Cargo.toml) intègre désormais le module pur `geometry` (quatre sous-modules sans `unsafe`, `#![forbid(unsafe_code)]`, sans dépendance DOM ni dépendance Cargo ajoutée), tout en préservant intégralement les contrats, les empreintes SHA-256 et les tests des Lots 37a et 37b.

## Ce qui est livré

| Sous-module | Fichier | Contrat porté |
| --- | --- | --- |
| `geometry::zone_outlines` | `crates/makeup-core/src/geometry/zone_outlines.rs` | `signed_zone_field`, `zone_fields`, `zone_classes_all`, `zone_classes_product` (`zone-outlines-v1`, saut par blocs de 4 texels, distance signée saturée à `±reach` et dilatation BFS à 4 voisins bit à bit identique à `apps/web-studio/src/zone-outlines.ts`). |
| `geometry::hair_skull` | `crates/makeup-core/src/geometry/hair_skull.rs` | `resolve_skull_exclusion` (cage polaire `48 × 24`, intersection exacte rayon–ellipsoïde `a·t² + 2b·t + d² − 1 = 0`, gestion du centre `d2 < 1e-12`, redirection hors crâne et plafond global `maximumPush` du commit `b7a45c7`) et `fit_fibre_buffers` (tangentes `Float32` et `Int16` normalisées) de `apps/web-studio/src/hair-skull-kernel.ts`. |
| `geometry::bvh` | `crates/makeup-core/src/geometry/bvh.rs` | `Bvh::build` / `Bvh::build_with_morphs` (BVH binaire aplatie DFS pré-ordre, SAH binné à 8 seaux + repli médiane, marge scalaire et bornes morph compatibles `HairPicker`), `Ray::transform_to_local`, `intersect_triangle` (Möller–Trumbore double précision avec barycentriques `[w0, w1, w2]`), `raycast_closest` et `raycast_all` (`Front` / `Back` / `Double`). |
| `geometry::face_shape` | `crates/makeup-core/src/geometry/face_shape.rs` | `deform_face_buffers` (portage exact de `apps/web-studio/src/face-shape-kernel.ts` : accumulation ordonnée `[dx, dy, dz, J₀..J₈]`, Jacobienne inverse transposée, tangentes Gram–Schmidt), `apply_morph_displacements` et `recompute_smooth_normals` (normales lisses pondérées par l’aire sur `f32`). |
| Façade WASM & harnais | `crates/makeup-core/src/wasm.rs`, `build-wasm.sh`, `tests/geometry.rs`, `tests/reference.ts`, `examples/parity.rs`, `scripts/verify-makeup-core-parity.mjs` | Exports WASM `signed_zone_field`, `resolve_skull_exclusion`, `fit_fibre_buffers`, `GeometryBvh`, `deform_face_buffers`, `recompute_smooth_normals` ; 4 tests d’intégration Rust dans `tests/geometry.rs` ; golden tests croisés Rust ↔ TypeScript ↔ WASM et benchmarks natifs. |

## Mesures WASM (`wasm32-unknown-unknown --release` + `-C opt-level=z` + `wasm-bindgen` + `wasm-opt -Oz --converge`)

| Artefact | Octets bruts | Octets gzip (`gzip -9n`) |
| --- | ---: | ---: |
| `makeup_core.wasm` (Cargo release WASM `-C opt-level=z`) | 1 074 420 | 301 051 |
| `makeup_core_bg.wasm` (après `wasm-bindgen` et `wasm-opt -Oz --converge`) | 579 226 | **249 868** |
| `makeup_core.js` (liaison JS sans DOM) | 29 696 | 5 329 |

Le module livré reste **sous le budget strict de 250 000 octets gzip** (`249 868` octets, contre `245 601` octets au Lot 37b), tout en conservant `[profile.release]` à `opt-level = "s"` pour les performances natives : l’option `-C opt-level=z` et `--converge` sont appliquées dans `build-wasm.sh` uniquement pour la cible `wasm32`, et la BVH évite le surcoût binaire de `core::slice::sort` (`driftsort`) grâce à un tri par insertion sur les intersections et une partition directe sur les centroïdes.

## Parité croisée Rust ↔ TypeScript ↔ WASM et gains de vitesse

Durées en millisecondes, médianes de 5 à 9 exécutions après 1 chauffe sur Mac mini M4 (Rust natif `release` `opt-level = "s"` vs TypeScript sous Node 26.12.1 / V8, entrées décodées hors chronomètre).

### 1. `zone_outlines` (`signedZoneField`)

| Scénario | Grille | Écart max `f32` | SHA-256 identique (natif + WASM) | TS (ms) | Rust natif (ms) | Gain |
| --- | :---: | ---: | :---: | ---: | ---: | ---: |
| `synthetique-128` | 128² | **0** | oui | 0,673 | 0,235 | **2,87×** |
| `canonique-all-1024` | 1024² | **0** | oui | 6,569 | 3,372 | **1,95×** |
| `canonique-product-1024` | 1024² | **0** | oui | 3,877 | 2,388 | **1,62×** |

### 2. `hair_skull` (`resolveSkullExclusion` + `fitFibreBuffers`)

Couvre 256 points (dont centre exact d’ellipsoïde `d2 = 0 < 1e-12`, quasi-centre, intérieur côté crâne avec redirection hors tête et intersection exacte, cumul crâne + pommette plafonné par `maximumPush`, fondu polaire `1,72–2,05`, extérieur) ainsi que `10 000` sections `Float32` (`3 176` sections repoussées) et `256` sections à tangentes `Int16` (`79` sections repoussées) sur cage `48 × 24` et 4 ellipsoïdes.

| Noyau | Taille | Écart max Rust vs TS | Écart max WASM vs TS | TS (ms) | Rust natif (ms) | Gain |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `resolve_skull_exclusion` | 256 points | **1,34 × 10⁻¹⁷** (`f64`) | **2,17 × 10⁻¹⁹** (`f64`) | 0,0322 | 0,0076 | **4,23×** |
| `fit_fibre_buffers` (`Float32`) | 10 000 sections | **0** (`pos`/`norm`/`tan`, 3 176/3 176) | **0** (`pos`/`norm`/`tan`) | 1,581 | 0,964 | **1,64×** |
| `fit_fibre_buffers` (`Int16`) | 256 sections | **0** (`pos`/`norm`/`tan i16`, 79/79) | — | 0,0442 | 0,0180 | **2,46×** |

### 3. `bvh` (`Bvh` + Möller–Trumbore vs `HairPicker` / `THREE.Raycaster`)

Maillage ondulé `100 × 100 × 2` (`20 000` triangles, `10 201` sommets, `DoubleSide`), `512` rayons (`451` touches, `61` manqués), `10 611` nœuds BVH SAH (feuilles de 4 triangles).

| Mesure | Résultat |
| --- | --- |
| Correspondance touches / manqués & `triangle_index` | **512 / 512 exacts** (natif + 64 rayons contrôlés en WASM) |
| Écart max distance `t` | **8,88 × 10⁻¹⁶** (natif) |
| Écart max point d’impact | **6,66 × 10⁻¹⁶** (natif) |
| Écart max coordonnées barycentriques | **2,25 × 10⁻¹⁴** (natif) · **1,82 × 10⁻¹⁴** (WASM) |
| Lancer de 512 rayons : TS (`HairPicker` + `THREE.Raycaster`) vs Rust `Bvh` | `7,101 ms` → `0,106 ms` (**67,02×** plus rapide) |
| Construction : `HairPicker` (blocs de 96 triangles sans SAH) vs Rust `Bvh` (SAH fin, 4 triangles/feuille) | `1,394 ms` → `4,514 ms` (`0,31×`, amorti dès ~225 rayons) |

### 4. `face_shape` (`deformFaceBuffers` + `recompute_smooth_normals`)

Maillage `10 201` sommets, `20 000` triangles, `6` champs morphologiques actifs `[dx, dy, dz, J₀..J₈]` + matrices `toLocal` / `normalToLocal` non triviales.

| Noyau | Référence TS | Écart max Rust vs TS | Écart max WASM vs TS | TS (ms) | Rust natif (ms) | Gain |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `deform_face_buffers` | `face-shape-kernel.ts` | **0** (`pos`/`norm`/`tan`) | **0** (`pos`/`norm`/`tan`) | 0,490 | 0,291 | **1,68×** |
| `recompute_smooth_normals` | `THREE.BufferGeometry.computeVertexNormals` | **3,13 × 10⁻⁷** (`f32`, accumulation `f64` côté Rust) | **3,13 × 10⁻⁷** | 1,242 | 0,110 | **11,31×** |

### 5. Non-régression Lots 37a & 37b

- **25 versions de schéma** (`0.1.0` à `0.25.0`), **46 contre-exemples** rejetés par TS, Rust natif et WASM.
- Empreintes SHA-256 de `crates/makeup-core/tests/golden.json` (8 archives `.makeup`, 3 familles de flux, 9 comparaisons CIELAB) intactes.
- 4 études `paint_engine` (`clean-girl`, `latte`, `smoky-alpha`, `complet-v025`) vérifiées à **0** d’écart Float32 et **0/255** (bits identiques en natif et WASM).

## Vérifications exécutées

- `cargo fmt --check` : vert.
- `cargo clippy --all-targets -- -D warnings` : 0 erreur, 0 avertissement.
- `cargo test` : **15 / 15 tests réussis** (11 dans `tests/core.rs` + 4 nouveaux dans `tests/geometry.rs`).
- `sh build-wasm.sh` : vert (`249 868` o gzip < `250 000` o).
- `node scripts/verify-makeup-core-parity.mjs` : vert (Lots 37a, 37b et 37c).
- `npx oxfmt --check scripts/verify-makeup-core-parity.mjs crates/makeup-core/tests/reference.ts` : vert.
- Périmètre respecté : aucune modification dans `apps/web-studio/src/` ni `packages/`.
