# Bijoux — torsades, perle, physique et placement des lèvres

## Résultat

Deux modèles Blender supplémentaires sont proposés à chacun des six lobes : **Créole · torsadée** et **Pendante · chaîne et perle**. Taille 60–150 % et quatre métaux restent indépendants par emplacement. La perle reste blanche. Les sources `.blend` et `.glb`, les références photographiques et les hashes sont décrits dans [le pipeline](../pipeline/jewelry/README.md) et [le manifeste du troisième lot](../pipeline/jewelry/blender-photo-03-v1.json).

Le contrôle DialKit **Physique des bijoux** remplace le libellé « Animer les pendantes », avec la même préférence `makeup-lab.jewelry-motion.v1`. Les corps articulés sont maintenant simulés ; les puces, fleurs, barres et piercings fixés restent rigides. Les attaches UV0, UV du maquillage, champs de matière et formats de projet ne changent pas.

## Modèles et fabrication

`scripts/jewelry/create-photo-collection-03.py` utilise Blender 5.2.1 LTS en processus borné Portly. Le connecteur Blender n'était pas connecté. Le fichier de travail interactif de l'utilisateur n'a pas été touché.

- `atelier-twist-v1` : 476 triangles d'attache + 6 116 de créole ; section torsadée à trois lobes, ouverture, charnière, raccord fixe. Pivot `(0, -0.0024, 0.0040)` m ; le dégagement évite une inclinaison excessive à 60 %.
- `atelier-pearl-chain-v1` : 476 triangles fixes + 5 348 mobiles ; deux maillons ovales, un maillon rond, raccords, calotte et perle de 7 mm à taille 100 %. Pivot `(0, -0.0015, 0.0026)` m.
- Métal et perle sont des groupes de matériaux distincts, également conservés en GLB. Le web garde une surface nacrée approchée, sans shader d'interférence mesuré.
- Les 15 fichiers référencés par les deux manifestes Blender précédents ont gardé leurs SHA-256. Aucun mesh Sketchfab téléchargé ; aucune photo embarquée dans les modèles.

## Mouvement : `jewelry-pendulum-v2`

Le sinus imposé de `pendant-sway-v1` reste exporté pour ses comparaisons historiques, mais n'est plus utilisé par `AvatarJewelry`. `jewelry-physics.ts` simule deux degrés angulaires autour de l'attache :

| Paramètre | Valeur / comportement |
| --- | --- |
| Gravité | 9,81 m/s² dans le repère de la pièce |
| Longueur équivalente | Moment d'inertie surfacique / moment de gravité, borné à 4–60 mm puis multiplié par la taille |
| Amortissement | Rapport 0,12 ; vitesse angulaire intégrée à pas fixe 1/240 s |
| Déplacement d'attache | Impulsion inertielle, bornée lors des éditions morphologiques instantanées |
| Mise en place | Petite impulsion initiale ; oscillation libre qui s'éteint, sans excitation périodique artificielle |
| Limite angulaire | 0,044 rad ≈ 2,52°, réaction inélastique à la butée |
| Contacts | Enveloppe existante 0,045 rad ; amplitude réduite par le gain de contact, pose inclinée si nécessaire |
| Pause | Horloge indépendante, réduction de mouvement, arrière-plan et longues interruptions sans rattrapage |

Les parties fixes ne sont jamais animées. Le mouvement conserve des corps rigides, leur point d'attache et le même maillage pour rendu, ombres et picking. Une modification du métal conserve l'état dynamique. Une modification de taille change la fréquence sans réinitialiser la pose.

La protection `pendant-contact-v1` reste conservatrice : peau/cou réels, cartes de cheveux entières, flexions signées et marge des fibres. Elle couvre tout le mouvement possible, sans recherche de collision à chaque frame. Un corps sans pose admissible reste masqué avec un message, puis revient lorsque l'espace le permet. La simulation ne traite pas séparément chaque maillon, ni les contacts bijou/bijou, ni la déformation des tissus ; les masses ne sont pas calibrées selon le métal.

## Correction des anneaux de lèvre : `lip-ring-fit-v1`

Le test `tests/jewelry-lip-fit.test.ts` vérifie les intersections des arêtes métalliques avec les triangles de la lèvre supérieure du GLB. Avant correction, **27 échecs sur 81 cas** : neuf visages × trois anneaux inférieurs × volume des lèvres −1/0/+1, taille 150 %. Cas minimal : Lani, labret central, volume neutre, **60 arêtes traversantes**. Commande de reproduction :

```sh
npx vitest run tests/jewelry-lip-fit.test.ts -t 'lani labret volume 0'
```

Cause : l'anneau remontait de deux rayons depuis le point de perçage ; sa taille était appliquée sans vérifier la place occupée par la lèvre opposée. La normale de peau et les dimensions du visage font varier cette place.

`LipRingFit` prépare les triangles de la lèvre supérieure sur UV1 et une couronne de voisins, puis les actualise après morphologie. Des sondes couvrent les triangles de l'anneau. La plus petite inclinaison admissible autour du perçage est retenue, avec 0,25 mm de marge, sans translation, réduction silencieuse de taille ni étirement du métal. Les points d'attache restent exactement ceux de `JewelryAnchor`.

Les **81 cas passent, anneaux visibles**, avec une erreur d'attache inférieure à 1e-12 m. Une épaisseur de lèvres extrême sur Aoi peut supprimer toute pose admissible : l'anneau est alors masqué et exclu du picking. Le retour neutre rétablit sa visibilité et efface le message. Cette récupération a son test dédié. Le cache de pose évite les recalculs lors de changements de réglages sans effet sur le bijou ; il est invalidé par la taille, le repère ou la morphologie.

Le test historique imposant que tous les bijoux restent parallèles à la normale de peau exclut désormais ces trois anneaux, dont l'inclinaison est précisément la correction demandée. Les autres bijoux gardent cette exigence ; géométrie, UV, attaches et retour neutre restent testés.

## Validation

- Six fichiers de tests bijoux : **407/407**, puis **1/1** contrôle ciblé du cache ajouté (408 cas au total). Neuf visages, toutes les morphologies existantes, modèles/métaux/tailles, ressources libérées, picking, contact, gravité, amortissement, réponse à l'attache, bornes et comparaison 30/60/144 Hz.
- `npm run build` : typecheck et build réussis. Avertissement Vite de taille de chunk toujours présent.
- React Doctor local 0.9.14 : **0 erreur, 13 avertissements**, aucun dans les modules de bijoux. Aucun appel à l'API de score.
- Interface isolée : créole gauche or à 105 %, perle droite or rose à 95 %, physique activée ; valeurs retrouvées après rechargement ; curseurs de 44 px. Aucun enregistrement de l'étude principale.
- Preuve navigateur figée : `scripts/build-jewelry-physics-proof.mjs` / `scripts/jewelry-physics-proof.ts`. 41 configurations par moteur : neuf visages, six coiffures sur le neutre, tailles 60/150 %, morphologie et undo/redo, anneaux de lèvres à 150 % sur Lani/Zuri/Neutre. Rapports détaillés consolidés dans [les mesures](2026-11-03-bijoux-physique-mesures.json).
- WebGPU compute, CPU sur WebGPU et CPU sur WebGL2 : **3 × 41 configurations réussies**, pauses pixel-identiques, look et champs bit-identiques, erreurs de pivot et d’attache nulles. Les petites créoles à 60 % restent visibles sans correction d’inclinaison au neutre.
- Captures dans `output/jewelry-blender-03-2026-11-03/`, dont `gpu-atelier-twist-or-150.png`, `gpu-atelier-pearl-chain-or-150.png` et `gpu-lani-labret-150.png`.

Les coiffures bob, waves et long-straight peuvent encore masquer les corps faute d'espace dans les enveloppes conservatrices. Ce lot améliore les bijoux ; il ne qualifie pas le P0 complet ni une simulation mécanique calibrée.
