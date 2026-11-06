# Collisions des sourcils de Lani — 4 novembre 2026

## Résultat

Le calcul de contacts est **2,29 fois plus rapide** sur quatre poses réelles du sourcil de Lani, à coordonnées Float64 et diagnostics identiques. Le test complet de ses sourcils passe de 5,85 s (expiration du délai de 5 s) à **2,42 s**, sans augmenter ce délai. Les 95 tests ciblés passent.

Cette accélération conserve `fiber-contact-dense-v1` : mêmes capsules, rayons, ordre des paires, longueurs, ancrages, marge et arrêt après mesure du résidu. Elle ne réduit pas la densité des sourcils et ne modifie ni le gel, ni le regroupement du mascara, ni les anciens modèles v1/v2.

## Mesure avant / après

Quatre entrées sont capturées dans le vrai parcours `GroomSystem` de Lani : 887 fibres sélectionnées dans un maillage de 2 414 fibres. Chaque paire référence/accéléré est exécutée successivement sur la même entrée, deux fois. Moyenne de ces deux mesures, en millisecondes :

| Pose | Référence JavaScript | Noyau WebAssembly | Itérations conservées |
| --- | ---: | ---: | ---: |
| Coiffage sans gel, tick 0 | 442 | 203 | 28 |
| Coiffage sans gel, tick 360 | 1 280 | 550 | 39 |
| Gel, couverture 0,35 | 1 144 | 502 | 32 |
| Gel, couverture 0,85 | 805 | 346 | 37 |

Le rapport 2,29 est calculé sur la somme des huit mesures appariées. Écart maximal des coordonnées : **0** ; contacts résiduels : **0** ; pénétration maximale : **0**. Une seconde vérification du parcours complet compare également les entrées préparées et les sorties aux quatre captures antérieures, bit à bit (2,58 s). Les temps dépendent de la charge du Mac ; il ne s'agit pas de FPS du studio.

## Implémentation

- Projection des capsules et des longueurs en Rust/WebAssembly Float64 strict, sans fast-math ni fusion des opérations. Formation et attraction des groupes conservées en JavaScript. Le noyau local n'a aucun import réseau ou système.
- Chargement paresseux dans le worker existant, une seule instance par contexte ; toujours une demande en vol et seulement la dernière pose en attente. Le solveur JavaScript reste la référence et le repli si WebAssembly est indisponible.
- Réutilisation des vecteurs, quaternions et tableaux de lissage lors de la préparation et de la reconstruction des poils. Le paquet de coordonnées est figé avant l'aperçu puis copié pour son transfert ; le cache et le repli ne sont jamais détachés.
- Réutilisation du résultat du test de visée effectué pour le survol pendant le même événement de pointeur.
- Module de 48 455 octets, généré avec Rust 1.97.1 déjà installé. Le build web utilise le fichier généré et ne demande aucune installation Rust. La source, sa commande de compilation et son SHA-256 sont conservés dans le dépôt.

Ni le format du look v0.13, ni ses champs de matière, ni la persistance de l'étude ne changent. Aucune surbrillance de région n'est ajoutée.

## Vérifications

Commande exécutée par Portly, sans build ni preuve navigateur en parallèle :

```sh
npx vitest run tests/fiber-contact*.test.ts tests/fiber-interactions*.test.ts tests/fiber-groom.test.ts tests/strand-groom.test.ts tests/strand-lashes.test.ts --maxWorkers=1
```

**95/95 tests réussis** : neuf visages, trois styles de cils avec mascara chargé, distances sur les tubes rendus, racines fixes, longueurs et UV, tenue du gel, historique, anciens modèles, file du worker et libération. Les nouveaux tests comparent les bits du noyau à la référence sur huit poses synthétiques, des segments dégénérés et le repli sans WebAssembly ; un test protège l'entrée en attente contre les mutations d'aperçu.

`npm run build` et le build de `fiber-interactions-proof` réussissent. Les avertissements de taille du bundle et d'import dynamique déjà présent restent visibles.

Une première campagne lancée pendant un build a dépassé le délai sur Neutre (93/94 tests réussis). La campagne séquentielle finale réussit sans modifier les délais. Lani passe dans les deux campagnes.

La preuve isolée complète `?lani` réussit sur **WebGPU compute** et **CPU sur WebGL2** : glissers de goupillon sur les sourcils et les cils, zéro déplacement des racines, aucun contact résiduel sans mascara / mascara léger / chargé, annuler-rétablir, import JSON, archive `.makeup`, retour après changement de morphologie et de style. Positions et normales restaurées exactement ; aucune erreur de worker ou de rendu. Le noyau effectivement utilisé est `wasm`. Capture : `output/lani-perf/lani-webgpu-final.png`.

## Fluidité et limites

Le worker accélère la stabilisation des contacts ; il ne constitue pas à lui seul une optimisation de tout le rendu. La reconstruction des sections et des normales des milliers de poils reste un coût principal sur le thread de l'interface. Une mesure instrumentée des seuls sourcils reste autour de 46 ms par événement de glisser en médiane, avec un 95e percentile de 55 ms ; elle ne prouve pas un gain supplémentaire de cette phase par rapport à la mesure précédente (42 / 48 ms). Les réductions d'allocations et du second raycast sont qualifiées fonctionnellement, sans revendication de gain mesuré global.

Les corrections précédentes accompagnent l'aperçu pendant le geste, puis la dernière pose exacte le remplace à la réponse du worker. L'absence de chevauchement est vérifiée sur les poses stabilisées et sur les vrais tubes ; elle ne constitue pas une preuve de collision continue entre deux événements. La portion d'implantation 0–1 reste exclue comme dans le modèle qualifié précédent. Les mesures ne garantissent pas 60 FPS du studio complet.

Les preuves sont isolées, sans écriture IndexedDB ni remplacement de l'étude ouverte. Les données numériques et synthèses sont dans `2026-11-04-lani-collisions-mesures.json` ; captures et logs détaillés restent dans `output/lani-perf/`, hors git et sans publication d'assets Epic.
