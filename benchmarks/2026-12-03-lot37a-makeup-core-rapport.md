# Lot 37a — premier noyau Rust partagé

La crate [makeup-core](../crates/makeup-core/Cargo.toml) fournit le domaine, les archives, le flux et le score en natif et en WASM. Le harnais compare les entrées et sorties avec le Studio TypeScript de `fff7ef9`. L’intégration au Studio, le port des autres solveurs et les mesures de FPS relèvent des lots suivants.

## Contrats exécutables

| Module | Entrée et garantie vérifiée |
| --- | --- |
| `domain` | `MakeupLook::parse` valide les schémas 0.1.0 à 0.24.0 puis les références des calques, produits et gestes, les modèles de surface, les chronologies, les réserves et les plafonds de rejeu. Les événements de teinte sont parcourus en sens inverse pour vérifier la trousse finale et les ancrages de nettoyage. Les types Serde conservent les champs optionnels propres à chaque version. Le script Cargo compile les 24 schémas du dépôt en une table commune. |
| `project_io` | `decode(bytes, mask)` et `encode(project, mask)` vérifient le SHA-256 du masque canonique fourni. Le manifeste v2 valide le profil de visage. L’archive contient exactement quatre entrées. Le lecteur contrôle les tailles, les trois SHA-256 du manifeste, les tuiles, les canaux, le tick, les réserves et le bilan matière. Limites de 48 Mio jusqu’à v0.14 et de 96 Mio ensuite. Écriture ZIP niveau 0, lecture des méthodes Stored et Deflate. |
| `flow` | `advance` lit le champ précédent et écrit dans un tampon distinct. Les faces sont traitées dans l’ordre gauche, droite, haut, bas. P, B, V et V + matière libérée sont arrondis en Float32 au même point que dans le noyau historique. Le halo reste en lecture seule. |
| `scoring` | `challenge_grid` réduit la composition en conservant le groupe majoritaire, la couverture et les couleurs pondérées. `score_challenge` rend le total, les quatre axes avec les diagnostics par groupe et la carte thermique. Les seuils de masse sont 10⁻⁶ et 2, l’IoU est calculée par région, les gradients utilisent les cellules adjacentes et le côté le moins chargé est nommé au-delà de 15 % d’écart. |

La feature Cargo `wasm`, active par défaut sur la cible WASM, expose quatre fonctions à JavaScript. Les types et signatures de la liaison sont générés sous `target/web/makeup_core.d.ts`. `validate_look_json(text)` renvoie la version validée. `flow_step(field, mask, patchJSON, coefficientsJSON, steps)` actualise le Float32Array fourni. `score_challenge(currentJSON, targetJSON)` accepte des grilles dont les vecteurs sont des tableaux JSON et renvoie le score en JSON. `decode_project_summary(bytes, mask)` valide l’archive entière avant de rendre son résumé JSON. Les quatre appels ont été exécutés sous Node. Le noyau interdit le code Rust `unsafe` dans ses sources.

## Mesures et parité

| Artefact | Octets | Octets gzip |
| --- | ---: | ---: |
| WASM Cargo release | 787 829 | 226 998 |
| WASM livré après wasm-bindgen et `wasm-opt -Oz` | 470 833 | 196 240 |
| Liaison JavaScript | 12 137 | 2 856 |

Le module livré utilise **196 240 octets gzip** sur un budget de 250 000. Le module et sa liaison JS totalisent 199 096 octets gzip, compressés séparément avec `gzip -9n`.

Les 24 versions de schéma, les variantes supplémentaires de masque en v0.8 et v0.24, un journal de changement de teinte valide et les six looks publiés sont acceptés par TypeScript, Rust natif et WASM. Les trois lecteurs rejettent les 35 contre-exemples du harnais.

### Archives

Les six études publiées sont rejouées avec le moteur TypeScript et leurs masques canoniques à 1024². TypeScript encode le checkpoint, Rust natif le décode et le réencode, puis TypeScript vérifie le look, le profil, le masque, la disposition et les empreintes des trois champs. WASM ouvre indépendamment chaque archive TypeScript. Deux projets supplémentaires vérifient le zéro signé du champ historique et les huit canaux d’une réserve non vide. Le harnais vérifie aussi le rejet d’un masque différent et d’une altération de chacune des trois entrées référencées par le manifeste.

| Étude | Cellules | SHA-256 commun du contenu de `paint.bin` |
| --- | ---: | --- |
| historique-v1 | 87 296 | `3ceecb4ca3f27da9ccd0dd712c69798bf5605e0b808aaa3af2fd62d947fdcad3` |
| reserve-v2 | 87 296 | `01deba21a5b1cdebc3eaaaef8c8d84b493a15182c997cbc578caf3cd1670c549` |
| clean-girl | 2 135 267 | `7216fbbef93fa71f5a459643a4503080b66ae18a45c20e823ec9d484b5771f9f` |
| latte | 2 300 421 | `7c70e279b7154b107d3892f3bf8fd4e041c2ff68249c06b61bc3e6f66ee320a5` |
| smoky | 1 746 157 | `723678a7d595d0ecdfb2a40f608c5250d06991e4fc0d60a106a77ed7fc3167bd` |
| douyin | 3 245 270 | `119f839c2668d2a24dce572609fd61974c110efc2595da45f02749daf001c9dc` |
| old-hollywood | 3 763 363 | `0d2161327ce46847e3f520e73311aefeaba6e874ee4c5a82bbb4aea16c34216a` |
| soft-glam | 3 501 661 | `a77e4119381b7b491b055458057cc5e797111d134fbe0246f6d579e97628867f` |

Les empreintes individuelles des champs scalaire, matière et outil figurent dans les [goldens versionnés](../crates/makeup-core/tests/golden.json).

### Flux et score

Durées en millisecondes, médianes de sept exécutions après une chauffe. Chaque mesure native porte sur les entrées déjà décodées, en release avec `opt-level=s`. Les temps excluent le lancement des processus, le passage par la façade JS, les entrées-sorties et le rejeu de la peinture. Les mesures TypeScript utilisent V8 sur le même Mac. Le facteur est le temps TypeScript divisé par le temps Rust.

Flux sur un champ de 128², douze pas, tuile touchant deux bords et masque avec une cellule sur dix-sept exclue. Les quatre sorties comparées sont le solveur TypeScript, le noyau WASM historique, Rust natif et le nouveau WASM.

| Produit | TS (ms) | Rust (ms) | Facteur | SHA-256 commun de P/B/V/W |
| --- | ---: | ---: | ---: | --- |
| powder | 0,003042 | 0,000042 | — | `9da2b25833690324f3483f1df72e902567e8b68434e8dea61f12c3440f6ced2b` |
| cream | 5,355417 | 2,545875 | 2,10× | `1001e255fc18157888d56daebe3cceca37e086bc6fb6c3f570f8fb929123e7a1` |
| gloss | 7,152250 | 3,669750 | 1,95× | `eb36ac3ab954c9d96b3c205bb07f599a92aa08ea6e1e4a7de6f036cdf0826e28` |

Le cas poudre emprunte le retour immédiat du solveur. Sa durée reflète surtout les appels de fonctions et la résolution du chronomètre.

Sur les neuf comparaisons du défi, **l’écart de total est de 0,0 point** et les neuf cartes thermiques sont identiques au bit près, valeurs Float32 et masque d’activité compris. L’écart maximal sur les ratios des axes est de 2,78 × 10⁻¹⁶. Les libellés, les absences, le côté le moins chargé et les diagnostics numériques par région sont aussi comparés. Pour Clean girl, les cinq tableaux de chacune des deux grilles réduites en Rust et en TypeScript ont les mêmes empreintes.

| Étude contre cible | Total / 100 | TS (ms) | Rust (ms) | Facteur |
| --- | ---: | ---: | ---: | ---: |
| identique | 100,0 | 0,4722 | 0,0282 | 16,71× |
| vide | 0,0 | 0,1827 | 0,0075 | 24,37× |
| voile | 0,0 | 0,0311 | 0,0070 | 4,45× |
| voile-identique | 100,0 | 0,0515 | 0,0154 | 3,35× |
| regions | 37,5 | 0,1580 | 0,0182 | 8,69× |
| rayures | 11,5 | 0,1590 | 0,0077 | 20,63× |
| un-cote | 27,6 | 0,1360 | 0,0119 | 11,45× |
| deux-cotes | 70,8 | 0,1311 | 0,0153 | 8,58× |
| clean-girl-moitie | 59,8 | 2,8497 | 0,8666 | 3,29× |

La comparaison réelle oppose les 23 premiers gestes de Clean girl aux 46 gestes publiés, sur deux grilles de 128². Sa carte thermique a pour SHA-256 `2008ccbc23293a9a9eb6c9ccb8f0d34066e986c2c44be06c0e94894b2eb74283`. Les huit cas synthétiques utilisent des grilles de 16². Les [empreintes de référence](../crates/makeup-core/tests/golden.json) fixent aussi ces huit cartes.

## Reproduction locale

Prérequis de la mesure sur Mac mini M4 sous macOS 27.0.1 : dépendances npm du dépôt, Node 26.12.1, Rust 1.97.1 avec la cible `wasm32-unknown-unknown`, CLI wasm-bindgen 0.2.130 et Binaryen 133. Les deux commandes suivantes partent de la racine du worktree.

```sh
portly=/Applications/Portly.app/Contents/Resources/portly-cli
job=$("$portly" temp 'cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test && cargo build --locked --release --target wasm32-unknown-unknown' --path "$PWD/crates/makeup-core" --timeout 30m)
"$portly" wait "$job"

job=$("$portly" temp 'node scripts/verify-makeup-core-parity.mjs' --path "$PWD" --timeout 30m)
"$portly" wait "$job"
```

Le [harnais](../scripts/verify-makeup-core-parity.mjs) construit le pilote natif et la liaison WASM, charge les implémentations TypeScript du dépôt et utilise un répertoire temporaire. Une divergence avec une empreinte de référence, un axe au-delà de la tolérance ou un module livré de 250 000 octets gzip ou plus fait échouer la commande. Les projets et les masques de la preuve sont générés localement en mémoire.

## Vérifications du dépôt

- Rustfmt, Clippy sur toutes les cibles natives avec avertissements bloquants, 9 tests Rust, compilation WASM release et parité croisée réussis. L’adaptateur Cargo du noyau historique `paint-flow-kernel` compile également en WASM depuis le workspace du lot 36.
- `npm run build` et la vérification des validateurs générés réussissent. La suite npm complète avec les assets locaux compte 2 269 tests réussis et un test déjà marqué comme ignoré.
- Le lint npm se termine avec 44 avertissements et zéro erreur. Le contrôle de formatage global signale `packages/paint-engine/src/flow-kernel.generated.ts`. Le même contrôle échoue sur ce fichier sur `main` à `fff7ef9`. Son blob Git est identique dans les deux worktrees. Le formatage des nouveaux fichiers JS et TS est vérifié séparément.
