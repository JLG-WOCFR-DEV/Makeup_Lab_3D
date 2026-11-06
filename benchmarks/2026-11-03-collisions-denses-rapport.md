# Chevauchements dans les zones denses — 3 novembre 2026

Le correctif traite les intersections restantes entre poils, particulièrement dans les paquets de cils chargés de mascara. Il conserve les racines, les longueurs de chaque segment et les diamètres. Les groupes de deux à quatre cils continuent de dépendre de la matière réellement présente. Aucun dépôt, budget de produit, format de projet ni contrôle de rendu n’est modifié.

## Cause et correction

L’ancienne résolution v3 s’arrêtait après huit itérations. La projection finale des longueurs pouvait recréer des intersections, sans mesure du résidu. En outre, la première section libre était immobilisée avec la racine : les contacts proches de cette section avaient trop peu de liberté pour se desserrer.

Un cas minimal de quatorze brins voisins reproduisait une pénétration résiduelle de 0,3402 µm après l’ancien solveur. Le contrôle réel « Volume », épaisseur 1,6 et densité 1,8, faisait apparaître des pénétrations beaucoup plus marquées. Ces mesures sont des distances entre capsules géométriques, pas des observations de fibres humaines.

`fiber-contact-dense-v1` corrige numériquement v3 :

- La racine reste fixe ; la première section libre peut fléchir et sa correction est appliquée au maillage.
- Chaque contact produit un déplacement borné, avec relaxation contrôlée pour accélérer la séparation.
- La longueur de chaque segment est restaurée, puis le voisinage et les distances sont vérifiés de nouveau.
- Le calcul s’arrête sur la séparation mesurée, entre huit et 128 itérations. Les diagnostics exposent la convergence, le nombre de pénétrations restantes et leur profondeur maximale sur les rayons réels.
- Un arbre de boîtes mis à jour et des buffers réutilisés limitent le coût des zones denses. Les paires suivent un ordre déterministe. Les fibres devenues immobiles sont écartées des passes intermédiaires, avec contrôle global obligatoire avant validation.

Voir [FIBER_CONTACT_MODEL.md](../FIBER_CONTACT_MODEL.md) pour les paramètres et limites. La géométrie v3 est recalculée avec ce correctif lors de la lecture d’un look existant ; les modèles historiques v1/v2 gardent leur chemin inchangé. La réponse reste calculée dans le worker, avec aperçu pendant le geste et rejet des réponses périmées.

## Qualification

Les **61 tests ciblés passent** : six contrôles de base, cinq tests denses synthétiques, cinq contrôles asynchrones, 27 cas de cils denses (neuf visages × trois styles), neuf contrôles de cils historiques et neuf de sourcils. Aucun délai de test n’a été augmenté. Les tests couvrent des paquets synthétiques croisés, le desserrement près de la racine, les groupes chargés, le transport asynchrone et les profils MetaHuman disponibles. La campagne dense compare les styles Naturels, Fournis et Volume (ce dernier avec épaisseur et densité maximales), avec couverture de mascara 0,95 et séchage 0,8. Elle relit les tubes Float32 effectivement rendus après la réponse du worker, en plus du contrôle de la géométrie calculée. La limite du contrôle indépendant est 0,1 µm, les racines doivent rester exactement fixes et l’erreur relative de longueur inférieure à 10⁻⁹.

Le harness `scripts/build-fiber-interactions-proof.mjs`, option `?dense`, vérifie le Studio avec de vrais événements de pointeur, avant/après, réserve vide, mascara léger/chargé après douze secondes, annuler/rétablir, JSON, archive `.makeup`, morphologie et changement de style. Il attend la stabilisation des contacts et des lectures GPU. Il ne lit ni ne remplace l’étude IndexedDB de l’utilisateur.

Les **trois parcours denses passent** : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2. Le diagnostic donne zéro pénétration restante, sans mascara, avec charge légère et avec charge forte, sur les sourcils et les cils. Les racines restent fixes ; avant/après, JSON, historique et archive après douze secondes retrouvent positions et normales bit à bit. Aucun échec de worker ni erreur de rendu n’est capturé.

Avec la charge forte, le scénario active 213 petits groupes, au plus quatre membres et 812 cils regroupés. La résolution stabilisée demande 13 itérations sur les sourcils et 14–15 sur les cils. Les différences entre parcours GPU/CPU reflètent leurs gestes chronométrés ; ce ne sont pas des journaux identiques. Le contrôle des lecteurs de matière compare bien le même journal.

Les appels de pointeur ont une médiane / p95 de 56,6 / 126,5 ms (GPU), 48,4 / 127,9 ms (CPU sur WebGPU) et 31 / 90,5 ms (WebGL2), sur 62 mesures par parcours. Ces durées incluent le travail du Studio pendant les gestes, pas seulement la soumission des contacts, et n’établissent aucune garantie de fluidité pour le studio complet. La capture lisible est `output/fiber-dense/comparaison-webgl.png`.

Les résultats finaux et les captures sont regroupés dans `output/fiber-dense/` ; les mesures résumées sont dans `2026-11-03-collisions-denses-mesures.json`.

La compilation globale `npm run build` et le bundle de preuve réussissent. La suite complète exécutée pendant les travaux parallèles compte **1 430 réussites sur 1 475 tests** (222 s, un seul worker). Elle signale cinq échecs d’anatomie déjà documentés, 39 échecs dans `jewelry.test.ts` sur le chantier de bijoux, et un dépassement du délai de cinq secondes sur le parcours complet des sourcils Lani (6,06 s). Le même parcours avait réussi en 4,63 s dans la campagne ciblée, mais sa revérification isolée dépasse aussi le délai (8.30 s). Le coût de ce cas reste donc une limite identifiée, et pas un contrôle de performance validé. Aucun délai n’a été augmenté et les résultats complets sont conservés dans `output/fiber-dense/tests.json` ; cette exécution ne permet donc pas de déclarer toute la suite verte.

## Limites

Le court raccord d’implantation entre la racine et la première section reste exclu des capsules, comme auparavant. Les implantations elles-mêmes ne sont pas déplacées. Les contacts restent discrets et bornés : aucune garantie de convergence pour toute géométrie imaginable, ni collision avec la peau ou l’œil, ni simulation de forces ou de friction. L’aperçu pendant le geste peut encore montrer une intersection temporaire avant la réponse stabilisée.

Les fibres sont procédurales et guidées par les cartes Epic. Aucun asset d’avatar, commit ou push n’est ajouté par ce correctif.
