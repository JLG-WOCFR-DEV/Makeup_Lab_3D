# Reconstruction visuelle des poils de Lani — 4 novembre 2026

## Changement

`StrandGroom` et `FiberInteractions` préparent les orientations et les centres des sections comme auparavant, puis `FiberReconstruction` transforme leurs sommets par lot dans un noyau WebAssembly Float64. Le même noyau calcule les bornes du maillage depuis les positions Float32 finales. Les positions, normales, tangentes et bornes restent identiques au bit près.

Tous les poils, sommets, indices, UV et sections sont conservés. Les coefficients de flexion, le gel, le mascara, les centres du solveur de collision et ses critères de séparation sont inchangés. La reconstruction s'exécute immédiatement, sans ajouter de worker ni retarder une pose validée. Le worker de contacts garde son fonctionnement précédent.

Le module fait 20 521 octets, compilés avec Rust 1.97.1 déjà installé. Il n'a aucun import réseau ou système. Une arène de mémoire réutilisable contient des sources et des destinations distinctes ; aucun buffer nouveau n'entre dans le look ou le projet. Le repli Three.js reste disponible et prend aussi en charge les bornes avec morph targets de position. Le code source, la reconstruction et les limites sont décrits dans `packages/fiber-reconstruction-kernel/README.md`.

## Comparaison directe sur Lani

Le parcours réel `tests/fiber-interactions-brows.test.ts -t lani` charge ses 2 414 fibres de sourcils et exerce les poses sans gel, avec le temps et avec deux couvertures de gel. Un harness isolé appelle successivement la méthode antérieure et la méthode accélérée sur la même instance et les mêmes paramètres. Trois paires par appel ; la première chauffe les chemins. Le tableau additionne le meilleur des deux autres temps de chaque appel, sans inclure les hashes.

| Phase de reconstruction | Référence | Accélérée | Rapport |
| --- | ---: | ---: | ---: |
| Courbure, attributs et bornes, 7 appels | 47,13 ms | 28,33 ms | 1,66× |
| Corrections de contact, attributs et bornes, 6 appels | 37,98 ms | 17,96 ms | 2,11× |

Les hashes des attributs correspondent aux poses enregistrées avant toute modification. Le seuil de qualification de ce microbenchmark est un rapport supérieur à 1,5 pour les deux phases ; la référence seule le fait échouer. Le parcours instrumenté passe en 3,17 s, sans augmenter le délai de test.

Un premier essai transformait seulement les sommets et laissait les scans de bornes à Three.js : gain insuffisant pour les contacts. Un autre essai non apparié a été perturbé par la charge du Mac et a dépassé le délai. Les résultats retenus proviennent de la comparaison appariée ci-dessus, pas de ces mesures entre deux exécutions séparées.

## Gestes dans le navigateur

Deux bundles figés utilisent le même Studio et le même noyau de collisions. Le témoin charge les méthodes de reconstruction sauvegardées au début de cette tâche ; l'autre charge le code courant. Le scénario `?lani&profile` réalise les mêmes 40 mouvements de goupillon sur les deux sourcils, en WebGPU compute, avec réserve nulle pour isoler le coiffage. Aucun test ou build de cette tâche ne tourne en parallèle de ces mesures. Environnement : navigateur intégré de Codex sur macOS, scène de 600 × 600 px CSS ; les temps sont locaux et sensibles à la charge du Mac.

| Temps CPU par mouvement | Avant | Après | Réduction |
| --- | ---: | ---: | ---: |
| Médiane | 42,00 ms | 21,65 ms | 48,5 % |
| 95e percentile | 57,50 ms | 26,90 ms | 53,2 % |
| Moyenne | 44,06 ms | 21,97 ms | 50,1 % |

Percentile : élément `floor(0,95 × (n−1))` du tableau trié. Ce temps couvre le gestionnaire de pointeur ; il n'est ni une latence écran ni une mesure de FPS. Dans ces gestes, le temps moyen de la reconstruction individuelle passe de 10,90 à 3,78 ms par appel et celui de l'application des contacts de 16,50 à 3,92 ms. Ces phases sont incluses dans le temps global, pas additionnelles.

Les deux scènes gardent **142 799 sommets de poils**, avec les mêmes comptes de gestes. La scène optimisée utilise réellement le noyau de reconstruction (`wasm`, 120 appels) ; aucun repli ni erreur de worker. Les diagnostics finaux de contact sont identiques avant/après, avec zéro pénétration résiduelle. La capture `output/lani-visual/lani-coiffage.png` montre les sourcils avant et après coiffage.

Un premier chargement des bundles dans des sous-dossiers utilisait un chemin absolu de worker inadapté au serveur de preuve. Ces mesures ont été rejetées. Les bundles de comparaison utilisent maintenant une base relative ; le scénario court refuse de réussir si un worker échoue ou ne répond pas. Le Studio courant n'avait pas ce problème de chemin.

## Qualification

**100/100 tests réussis**, exécutés séquentiellement par Portly :

```sh
npx vitest run tests/fiber-reconstruction.test.ts tests/fiber-contact*.test.ts tests/fiber-interactions*.test.ts tests/fiber-groom.test.ts tests/strand-groom.test.ts tests/strand-lashes.test.ts --maxWorkers=1
```

Les cinq nouveaux tests couvrent les transformations non uniformes, les tangentes avec leur signe W, les sections inactives, les bornes exactes, l'agrandissement puis la réutilisation de l'arène, la géométrie vide, les morph targets et le repli sans WebAssembly. Les tests d'intégration couvrent les neuf visages et les trois styles de cils chargés de mascara, avec contrôle de séparation sur les tubes rendus, racines fixes, longueurs/UV, tenue et historique. Les modèles de coiffage précédents restent qualifiés.

Le build de production et les bundles isolés réussissent. Les avertissements existants de taille de bundle et d'import dynamique du projet restent visibles. Aucun asset Epic n'est versionné ou envoyé ; l'étude courante et son IndexedDB ne sont pas utilisés par les preuves.

Le scénario complet `?lani` réussit sur **WebGPU compute et CPU sur WebGL2** : sourcils et cils au goupillon, mascara léger/chargé, racines fixes, zéro contact résiduel, annuler/rétablir, import JSON, archive `.makeup`, changement puis retour de morphologie/style. Positions et normales sont restaurées exactement. Aucun message d'erreur du rendu ou du worker ; reconstruction WASM effectivement utilisée dans les deux parcours (306 / 486 appels respectivement, selon leurs mises à jour de matière).

## Limites

Les mesures sont des temps CPU locaux, sous charge variable, et ne garantissent pas 60 FPS du Studio complet. La courbure et la lecture des matières restent en JavaScript. L'accélération ne change pas la politique des aperçus pendant le calcul asynchrone des collisions : les contrôles d'absence de chevauchement concernent les poses stabilisées, avec la même exclusion du raccord d'implantation 0–1. Aucun seuil de collision n'est assoupli.

Les synthèses numériques sont conservées dans `2026-11-04-lani-reconstruction-mesures.json`. Les captures, bundles et traces détaillées restent sous `output/lani-visual/`, hors git.
