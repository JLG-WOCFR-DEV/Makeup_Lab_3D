# Contacts entre poils et petits paquets de mascara — 3 novembre 2026

Les nouveaux passages de goupillon ajoutent des contacts entre les brins des sourcils et des cils. Les cils voisins se regroupent par deux à quatre selon la quantité de mascara effectivement déposée. Le gel sourcils conserve son effet de tenue, sans regroupement en paquets. Une réserve vide permet de coiffer avec les contacts, sans ajouter de matière. Aucune surbrillance de région n'est réintroduite.

## Modèle et intégration

Voir [FIBER_CONTACT_MODEL.md](../FIBER_CONTACT_MODEL.md). `fiber-groom-v3` est enregistré dans MakeupLook v0.13. Les anciens gestes v1/v2 gardent leur interprétation, et doivent précéder les nouveaux dans le journal. Les capsules utilisent les diamètres réels des tubes ; la distance entre segments détecte aussi les croisements entre deux sections. Les racines et la première tangente restent ancrées. Huit itérations alternent séparation et conservation des longueurs.

Le rapprochement dépend de la couverture de liant locale et voisine lue dans les champs matière, avec une adhérence légèrement renforcée par le séchage. Les groupes sont stables et séparés par œil et par rangée. Aucun transfert ni budget de produit n'est changé. La géométrie, les groupes et l'état des workers restent dérivés du look ; aucun buffer n'est ajouté à `.makeup`.

La résolution des contacts tourne dans un worker. Il n'y a qu'un calcul en vol et une demande suivante, remplacée par la plus récente. Pendant le mouvement, la dernière correction accompagne la nouvelle pose individuelle jusqu'au résultat stabilisé. Une réponse périmée ne s'applique pas à un autre journal, style ou profil. En cas d'erreur, le diagnostic est exposé et le même solveur sert de repli local.

Deux régressions de cache ont été prévenues : les centres seuls ne suffisent pas à identifier une pose, et les corrections de l'aperçu doivent être effacées sur les brins devenus immobiles. Le cache vérifie les attributs complets ; l'application restaure positions, normales et tangentes avant d'écrire le résultat. Un test reproduit explicitement le passage d'un paquet chargé à des brins sans mascara pendant un calcul asynchrone.

## Qualification

Le banc `scripts/build-fiber-interactions-proof.mjs` construit une page isolée, sans HMR ni IndexedDB. Il utilise les gestes de pointeur du Studio, une réserve vide, puis le même journal avec charge légère (0,18) et pleine (1), après douze secondes. L'étude courante n'est ni lue ni remplacée.

Les mesures sont regroupées dans [2026-11-03-collisions-cils-mesures.json](2026-11-03-collisions-cils-mesures.json). La comparaison visuelle est conservée dans `output/fiber-interactions/comparaison-webgpu.png`.

Sur le cas géométrique contrôlé, un croisement initialement pénétrant de 80 µm termine avec 4 µm de dégagement. L'écartement moyen des pointes de quatre brins passe de 300 µm sans mascara à 256,8 µm avec charge légère, puis 84,2 µm avec forte charge ; les diamètres, les longueurs et les ancrages restent respectés. Ces chiffres décrivent la fixture synthétique, pas une mesure de fibres humaines.

| Contrôle dans le Studio | Résultat |
| --- | --- |
| WebGPU compute, CPU sur WebGPU, CPU sur WebGL2 | Trois parcours réussis, aucune erreur de rendu ou de worker capturée |
| Brins orientés par les gestes synthétiques | 2 337 brins de sourcils et 120 cils |
| Déplacement des racines | Exactement nul |
| Réserve vide | Aucun paquet de mascara ; champs de produit entièrement nuls |
| Mascara léger / chargé | 64 / 66 groupes actifs ; au plus quatre membres, aucun groupe de sourcils |
| Avant/après, JSON, annuler/rétablir, `.makeup` | Positions et normales identiques bit à bit |
| Projet sauvegardé après douze secondes et rouvert | Géométrie tenue et contacts retrouvés bit à bit |
| Morphologie puis retour neutre | Forme changée, coiffage retrouvé exactement |
| Naturels → Fournis → Naturels | Nouveau style coiffé, retour exact |
| Couverture/humidité GPU contre référence CPU du même journal | Écart maximal 5,072 × 10⁻⁶ ; nul sur les chemins CPU |
| Recharge et geste combinant dépôt + coiffage | Réussis sur les trois moteurs |

Le nombre de groupes actifs décrit la zone recouverte ; la force de rapprochement augmente aussi à l'intérieur d'un groupe existant. Les compteurs `contacts` additionnent les corrections de toutes les itérations, et ne représentent pas un nombre de paires distinctes. Les parcours de pointeur sont chronométrés en temps réel ; leurs journaux ne sont pas utilisés pour affirmer une égalité géométrique entre backends. Le contrôle des lecteurs de matière compare, lui, le même journal.

Sur 48 appels de pointeur, médiane / p95 : **50,2 / 80,4 ms** en WebGPU compute, **39,8 / 98,5 ms** en CPU sur WebGPU, **27,2 / 68,3 ms** en CPU sur WebGL2. Le Mac est partagé avec d'autres chantiers. La projection coûte assez cher sur les sourcils denses pour justifier le worker ; ces mesures ne garantissent ni une fréquence d'affichage ni une latence complète.

Le bundle de production réussit et contient le worker de contacts (91,45 ko minifié). Le contrôle TypeScript du produit, des tests et des autres harness réussit en excluant uniquement `scripts/hair-jitter-proof.ts`, en cours d'édition par un chantier parallèle. `npm run build` global reste bloqué par sept erreurs de ce fichier : cinq déclarations inutilisées et deux méthodes TSL appelées sur un type `Node`. L'exclusion est conservée seulement dans `output/fiber-interactions/tsconfig-check.json`, sans assouplir la configuration du dépôt. React Doctor local sur `App.tsx` : zéro erreur, une alerte de complexité préexistante, sans API de score.

La suite complète passe **1 317 tests sur 1 322**, en 146,72 secondes avec un seul worker : 66 fichiers réussis, un fichier en échec. Les **29 nouveaux tests passent** : six contrôles du solveur et du format, cinq du transport/ordonnancement asynchrone, neuf profils de cils et neuf profils de sourcils. Les tests v1/v2, d'archives et de cache d'historique passent également. Les cinq échecs restent dans `anatomy.test.ts` et étaient déjà documentés avant ce changement : deux extrêmes Aoi, deux contrôles Lani et la symétrie des lèvres Zuri. Aucun seuil ni délai n'est modifié. La sonde `zz-probe-lips` reçoit explicitement `PROBE_OUT` vers `output/fiber-interactions/lips-probe.png` et réussit ; aucun asset n'est remplacé. Le rapport complet est `output/fiber-interactions/tests.json`.

## Limites

Ce modèle projette des contraintes géométriques ; il ne simule pas les forces, l'inertie, la friction ou la capillarité. Il n'effectue pas de collision continue pendant un mouvement rapide, ni de collision avec l'œil ou la peau. Les conflits près des racines ancrées et certaines pénétrations dans une zone dense peuvent subsister avec huit itérations. Les fibres restent procédurales, guidées par les cartes Epic.

L'aperçu pendant un glisser peut différer temporairement du résultat stabilisé. Les durées de pointeur mesurent la soumission CPU, sans inclure toute la latence du worker et sans garantir 60 images/s pour le studio complet. Le plus grand journal admissible reste à qualifier. Aucun commit ni push n'a été effectué.
