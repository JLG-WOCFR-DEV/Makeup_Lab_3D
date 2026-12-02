# Lot 36 — décision sur le noyau Rust et les interfaces Web et macOS

**No-Go pour la voie A sur la pile testée. Go pour le noyau partagé de la voie B.** Le même compute WGSL et le même rendu Rust s’exécutent sur Metal et sur le Web. Le module Web seul pèse **53 186 octets gzip**. Avec une fenêtre et un contrôle GPUI Web monothread, il atteint **3 567 501 octets gzip** avant la police et le JavaScript. Le seuil de décision de 3,5 Mo est dépassé de 67 501 octets, en unités décimales. Dans les deux navigateurs, le contrôle DOM est accessible par rôle et au clavier. Le contrôle GPUI répond au toucher mais échoue aux deux autres vérifications.

La décision autorise un premier port de noyau numérique vers `makeup-core` et une interface de rendu étroite dans `makeup-render`, avec comparaison au bit près contre les noyaux actuels. La livraison du Desktop à 120 FPS, le remplacement de Three.js et le remplacement du repli WebGL2 restent des décisions ultérieures. Le spike est autonome dans [experimental/rust-spike](../experimental/rust-spike/).

## Ce qui compile avec Rust 1.97.1

Mac mini Apple M4, macOS 27.0.1, Cargo 1.97.1, cibles `aarch64-apple-darwin` et `wasm32-unknown-unknown`. Compilations locales supervisées par Portly, sans modification de compilateur ni activation de fonctionnalités nightly. Les versions de la démonstration sont fixées dans son [Cargo.lock](../experimental/rust-spike/Cargo.lock).

| Composant | Versions et cible testées | Résultat local |
| --- | --- | --- |
| `gpui-kit`, `gpui-fast`, `gpui-component` | Kit/Component 0.8.0, Fast 0.1.10, macOS | Compilation, édition de liens, ouverture d’une fenêtre masquée, bouton Component et composition Metal vérifiée par relecture de pixels. Construction de développement observée en 247,12 s. |
| Kit 0.12.0, Fast 0.1.20 | macOS et WASM avec `component`, sans fonctionnalités par défaut | Échec natif E0658 dans `gpui-fast-macros` sur `trim_prefix` (146,31 s). En WASM, E0658 dans `gpui-fast` sur `std::mem::DropGuard` (153,80 s). La chaîne de compilation s’arrête dans les dépendances avant le code du prototype. |
| Kit 0.11.0, Fast 0.1.19 | Kit complet avec Component, macOS et WASM | Échec natif E0658 dans `gpui-fast-macos` et `gpui-pre-macos` sur `map_or_default` (109,06 s). En WASM, Kit active les threads des dépendances de plateforme et `wasm_thread` 0.3.3 échoue avec E0554 (43,79 s). |
| `gpui_web`, `gpui-pre-web`, `gpui-fast-web` | Index crates.io et compilations WASM | Les entrées exactes `gpui_web` et `gpui-web` répondent HTTP 404. Le manifeste de Kit utilise `gpui_web` comme alias de `gpui-pre-web`. La compilation individuelle monothread de Pre Web 0.3.9 réussit (94,65 s). Le contrôle de 0.3.15 échoue dans `gpui-pre-macros` sur `trim_prefix`. La variante Web exécutable utilise directement Fast et Fast Platform 0.1.10, avec Fast Web 0.1.10 monothread. Le poids mesuré inclut cette UI fonctionnelle et exclut le catalogue Component du Desktop. |
| Native Shell de Longbridge | `nsh-platform-macos` et `nsh-platform-web` 0.7.2, options par défaut désactivées | Deux crates sondes compilées avec leurs dépendances sur les cibles respectives (102,01 s et 134,60 s). Le test porte sur les bibliothèques de plateforme. L’hébergement d’une application NSH dans GPUI reste à qualifier. Le paquet `nsh` 0.4.2 désigne le shell de terminal de nuta. |
| `wgpu` | 30.0.1 verrouillée pour Metal et WebGPU | Compute, rasterisation et relecture GPU réussis. Fast WGPU 0.1.10 exige exactement 30.0.1. Le noyau autonome 30.0.2 a également compilé et rendu sur Metal. Sa résolution conjointe avec Fast 0.1.19 échoue car cette version exige aussi 30.0.1. |

Sources des noms et des familles de dépendances. [GPUI Kit](https://github.com/longbridge/gpui-kit), [GPUI Fast](https://github.com/longbridge/gpui-fast), [GPUI Component](https://github.com/longbridge/gpui-component), [index publié de GPUI Pre Web](https://index.crates.io/gp/ui/gpui-pre-web), [Native Shell de Longbridge](https://github.com/longbridge/nsh), [shell de nuta](https://github.com/nuta/nsh).

## Charge mesurée

Un compute projette les neuf sommets de trois faces d’un tétraèdre. Le tampon est successivement utilisé comme stockage et comme tampon de sommets. La passe de rendu produit une texture RGBA8 de 256 × 256. Le banc vérifie le fond noir, le pixel central rose et la surface couverte. Le M4 et les navigateurs rendent 17 412 pixels couverts. Le navigateur DOM dessine directement dans la texture du canvas WebGPU.

Le panneau GPUI consomme le même rendu hors écran. Le spike relit 262 144 octets RGBA, les convertit en BGRA pour `RenderImage`, puis laisse GPUI composer l’image et le contrôle. Sous macOS, `render_to_image` retrouve **6 185 pixels de la face rose** dans la fenêtre masquée. Cette copie et cette lecture permettent de vérifier l’intégration graphique. Un viewport animé sans passage par le CPU demanderait un autre pont.

### Poids livré au navigateur

Octets exacts, fichiers hors assets 3D. Profil Cargo release `opt-level=s`, `wasm-bindgen` 0.2.130 cible Web, Binaryen 133 `wasm-opt -Oz`, gzip `-9n`. Le module exporte une fonction asynchrone utilisée dans le navigateur. Les deux variantes incluent le shader et la vérification des pixels.

| Artefact | Noyau avec coquille DOM | Noyau avec GPUI Web |
| --- | ---: | ---: |
| WASM Cargo brut | 1 461 454 | 17 590 353 |
| WASM Cargo brut gzip | 319 152 | 4 528 787 |
| WASM livré après bindgen et `-Oz` | 129 148 | 9 295 928 |
| **WASM livré gzip** | **53 186** | **3 567 501** |
| Liaison JavaScript brute / gzip | 55 500 / 10 831 | 164 125 / 24 377 |
| **WASM + liaison JS gzip** | **64 017** | **3 591 878** |
| Police additionnelle brute / gzip | 0 | 556 216 / 263 837 |
| Mémoire linéaire WASM après la première image | 1 835 008 | 7 012 352 |
| Compilation Cargo release, cible vierge | 7,73 s | 2 min 36 s |
| Durée du script complet, optimisation, compression et mesure incluses | 8,25 s | 221,54 s |

Sans police enregistrée, le backend GPUI Web échouait à résoudre la police système et ses familles de repli. La démonstration charge Noto Sans depuis le paquet Cargo déjà verrouillé, avec sa licence, à côté du module. Les 3 855 715 octets gzip de la variante avec police excluent le petit document HTML et la licence. Les 64 017 octets de la variante DOM mesurent la liaison et le rendu minimal. Le budget de 1,5 Mo du studio hybride complet reste à vérifier avec ses vrais shaders et outils.

Les deux constructions utilisent trois jobs Cargo, deux répertoires de cible et de compilation initialement vides, un registre et un sccache déjà alimentés. Les temps écoulés dépendent également de la charge des autres projets sur ce Mac.

### Ouverture, navigateurs et interaction

Chaque essai lance un nouveau processus de navigateur et un nouveau contexte sans profil utilisateur. Serveur sur la boucle locale, HTTP sans cache, viewport de 390 × 844 avec toucher émulé. Les valeurs sont des médianes de trois ouvertures depuis le début de la navigation. Le chronomètre attend la relecture GPU ou le rappel GPUI après composition puis deux images du navigateur. Les caches système et pilote restent en place. Les temps ne comprennent ni un téléchargement mobile ni le lancement du navigateur.

| Plateforme et parcours | Temps médian (min–max) | Bouton trouvé par rôle et nom | Tab puis Entrée | Toucher |
| --- | ---: | ---: | --- | --- |
| Chrome 158.0.8127.89, DOM et canvas | 102,9 ms (95,6–103,0) | 1 | Réussi | Réussi |
| Chrome, GPUI Web monothread | 120,8 ms (116,6–136,8) | 0 | Échec | Réussi |
| WebKit Playwright 27.2, DOM et canvas | 158 ms (149–188) | 1 | Réussi | Réussi |
| WebKit Playwright 27.2, GPUI Web monothread | 174 ms (174–256) | 0 | Échec | Réussi |
| Safari.app 27.0.1, Safari iOS et VoiceOver | Non mesurés | — | — | — |

La sonde utilise le même libellé et vérifie le changement de visibilité de la géométrie. Le contrôle GPUI déclare un rôle, un libellé, un ordre de tabulation et un gestionnaire de touche. L’arbre accessible interrogé par Playwright ne l’expose dans aucun des deux moteurs. Le test part du chargement de la page, sans clic préalable dans le canvas. Une qualification complète demanderait également lecteur d’écran, navigation inverse, focus visible et appareils tactiles réels.

Chrome et WebKit exécutent le WebGPU du prototype. Safari distribue WebGPU depuis la version 26.0. Le test WebKit headless documente le comportement du moteur testé, et la recette de Safari distribué reste ouverte. Avec `navigator.gpu` masqué, WebGL2 reste disponible dans Chrome et les deux builds échouent à obtenir un adaptateur utilisable. Le repli de la coque GPUI pour ses dessins 2D ne peut assurer le compute de ce noyau. La voie B doit donc conserver le repli existant du Studio pendant la migration. [Annonce WebKit pour Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)

### Cache Metal sur disque

Le M4 annonce `PIPELINE_CACHE=false` avec le backend Metal publié. Pour tester la faisabilité d’un cache binaire sur les **vrais descripteurs produits par wgpu**, le pilote copie `wgpu-hal` 30.0.1 dans un workspace temporaire et applique un correctif uniquement à son backend Metal. Le build normal utilise la crate publiée. Le correctif ajoute les descripteurs compute et rendu nommés du banc à deux `MTLBinaryArchive`. Les lectures imposent `FailOnBinaryArchiveMiss`. Les archives totalisent **53 664 octets** (16 080 pour le compute et 37 584 pour le rendu). Le témoin négatif donne l’archive de rendu au pipeline compute et Metal refuse la fonction `project`. [Prise en charge de PIPELINE_CACHE dans wgpu](https://docs.rs/wgpu/latest/wgpu/struct.Features.html#associatedconstant.PIPELINE_CACHE), [archives de pipelines selon Apple](https://developer.apple.com/documentation/metal/creating-binary-archives-from-device-built-pipeline-state-objects)

| Processus natif release, scène 256² | Création shaders, liaisons et pipelines | Première image contrôlée depuis main | Durée du processus |
| --- | ---: | ---: | ---: |
| Écriture dans un répertoire vierge | 211,63 ms | 259,72 ms | 462,91 ms |
| Deuxième lancement, relecture stricte | 1,25 ms | 45,37 ms | 62,95 ms |
| Troisième lancement, relecture stricte | 2,13 ms | 122,77 ms | 142,62 ms |
| wgpu publié sans archive applicative, trois processus, médiane | 1,38 ms | 33,05 ms | 40 ms |

Sur la série précédente, les deux processus de lecture ont duré 36,26 ms chacun et les archives ont les mêmes empreintes SHA-256. Le témoin sans archive bénéficie aussi des caches du système. Ces chiffres démontrent le hit sur disque et le respect de 0,5 s pour la petite scène hors écran. Ils ne permettent pas d’attribuer tous les écarts à l’archive. La fenêtre GPUI de développement avec capture met 258,9 à 442,3 ms pour l’ouverture et la composition côté GPUI, après le rendu wgpu. Les trois processus complets durent 0,37 à 2,03 s. Le pic d’empreinte processus mesuré par `time -l` est d’environ 110 Mo pour le noyau et de 112 Mo avec GPUI. Il inclut des allocations CPU et système. La VRAM n’a pas été mesurée.

## Portée de la décision

| Critère de la feuille de route | Décision |
| --- | --- |
| Voie A, WASM gzip ≤ 3,5 Mo, Safari et ergonomie mobile/clavier | **No-Go.** Dépassement mesuré de 1,9 % en Mo décimaux. Le budget technique de 3 Mo est aussi dépassé. Même en adoptant 3,5 Mio, le clavier et l’exposition sémantique du contrôle échouent et Safari distribué reste à qualifier. |
| Voie B, partage du noyau et DOM léger | **Go pour le prochain port numérique.** Le rendu partagé fonctionne et la marge de taille du prototype permet d’intégrer un noyau réel et de comparer ses champs avec la référence TS. DialKit et les contrats de projet restent les points d’intégration de l’application courante. |
| Desktop GPUI à 120 FPS, stylet et ouverture du studio complet | **Go conditionnel pour une seconde preuve.** Mesurer une tête glTF locale texturée, une surface native partagée, le redimensionnement, les temps de trame au 95e centile sur un écran 120 Hz et la pression d’un vrai stylet. Le banc actuel vérifie un bouton et un tétraèdre statique. Le budget de 8,33 ms par image et la cible stylet < 8 ms restent ouverts. |
| Industrialisation du cache | Préférer un support amont ou maintenir explicitement le correctif. Pour des scènes variables, il faut une clé par GPU, pilote, shader et descripteur, une écriture atomique et une récupération après invalidation. Le correctif du banc cible uniquement ses deux pipelines fixes. |

## Compatibilité du dépôt et reproduction

Les trois répertoires `packages/*-kernel` contiennent des sources compilées directement par `rustc`. Trois manifestes sous `experimental/rust-spike/kernels` les relient au workspace par `lib.path`. La compilation Cargo des trois `cdylib` pour WASM réussit. `paint-flow-kernel` conserve son gestionnaire de panique spécifique à `wasm32` et exige cette cible. Le seul membre par défaut est le spike. Le script historique régénère **6 503 octets**, avec une sortie TypeScript identique à la version suivie. `npm run typecheck`, les **4 tests** de `tests/paint-flow-kernel.test.ts` et `npm run build` passent.

Depuis le worktree, la commande suivante lance une preuve bornée via Portly. Utiliser un répertoire de cible distinct pour le HAL instrumenté. Les commandes de la table sont à exécuter de la même façon depuis le dossier expérimental.

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
spike="$PWD/experimental/rust-spike"
job=$("$portly" temp 'cargo run --locked --release' --path "$spike" --timeout 30m)
"$portly" wait "$job"
```

| Preuve | Commande |
| --- | --- |
| Composition Metal + GPUI en fenêtre masquée, contrôle des pixels | `cargo run --locked --features capture` |
| Deux archives persistantes dans un nouveau sous-dossier de `dist/`, relectures et témoin négatif | `CARGO_TARGET_DIR="$PWD/target/metal" python3 metal/probe.py` |
| Trois noyaux historiques avec Cargo | `cargo build --locked --release --target wasm32-unknown-unknown -p fiber-contact-kernel -p fiber-reconstruction-kernel -p paint-flow-kernel` |
| Construction Web et tailles | `./build-web.sh core && ./build-web.sh ui` |
| Chrome headless, DOM puis GPUI | `node browser.mjs && node browser.mjs --ui` |
| WebKit headless, DOM puis GPUI | `node browser.mjs --webkit && node browser.mjs --webkit --ui` |
| WebGL2 avec WebGPU masqué dans Chrome | `node browser.mjs --sans-webgpu && node browser.mjs --sans-webgpu --ui` |

Le banc navigateur utilise le module Playwright existant via `PLAYWRIGHT_MODULE` et accepte le chemin du lanceur WebKit via `WEBKIT_EXECUTABLE`. Il ouvre et ferme son serveur HTTP éphémère. Le workspace npm du Studio n’importe aucun de ces fichiers. Les builds WASM, fontes et archives Metal restent dans les sorties locales ignorées.
