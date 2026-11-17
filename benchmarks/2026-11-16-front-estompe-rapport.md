# Front polygonal et retouche du film sec — 16 novembre 2026

Le défaut signalé sur les captures de 11 h 23 provenait de deux chemins distincts : des triangles frontaux entiers sans UV de maquillage, puis un estompeur presque immobile sur film sec. Le correctif est versionné en v0.17 ; voir `SKIN_BOUNDARY_MODEL.md`. Les anciens gestes, GLB et champs ne sont pas migrés.

## Signal rouge puis correction

Le test `tests/skin-boundary.test.ts` utilise le GLB MakeupNeutral réel. Le triangle `[7444, 7450, 7446]`, dont le centre monde est approximativement `(0,04860 ; 1,65645 ; 0,09216)`, était refusé par `surfacePaintUV` : aucun centre d’outil ne pouvait y être placé. Le job Portly `tmp_56b4b9eb` échoue avant correction. Après préparation et activation de la marge de contact, le même triangle donne `(u=0,75534 ; v=0,86283)`. Désactiver l’accès restaure le refus historique.

La marge est locale au front et aux tempes, suit les arêtes du maillage et laisse les anciens triangles valides prioritaires. Le rendu rejoint progressivement la peau native sur une bande interne. Ce fondu est accompagné d’un prélèvement physique v2 : la matière sèche peut être déplacée et la partie de l’outil hors contact conserve sa charge.

Un test CPU distinct rejoue un vrai masque v5 et un film v0.16 séché 120 secondes. La fraction du pigment quittant le visage pour l’outil vaut :

| Modèle | 1 passage | 2 passages | 3 passages |
|---|---:|---:|---:|
| `brush-pickup-v1` historique | 0,096 % | 0,103 % | 0,108 % |
| `brush-pickup-v2` | 1,769 % | 3,009 % | 4,028 % |

Il s’agit du pigment porté à la fin de chaque trajet, pas de toute la matière redistribuée pendant celui-ci. Le bilan global et le rejeu Float32 exact passent ; aucun ancien stroke n’est changé. Job `tmp_49e65a88`.

## Studio réel sur trois moteurs

`scripts/skin-boundary-proof.ts` crée un Studio isolé, charge dix dépôts historiques v0.16 sur le front et les laisse sécher logiquement 120 secondes. Il envoie ensuite trois appuis/glissers de pointeur, alternativement dans les deux sens. Il n’écrit pas IndexedDB. Les images sont prises sans curseur, dans la même vue frontale immobile et sous Ring light.

Le cycle `tmp_290240dd` passe sur WebGPU compute, CPU avec rendu WebGPU et CPU avec rendu WebGL2. Les résultats et captures sont dans `output/skin-boundary-results/`.

| Vérification | WebGPU compute | CPU/WebGPU | CPU/WebGL2 |
|---|---:|---:|---:|
| Écart maximal des champs par rapport au rejeu CPU | 2,38 × 10⁻⁷ | 0 | 0 |
| Rejeu complet / undo / redo répété | exact | exact | exact |
| Archive `.makeup` | exacte | exacte | exacte |
| Retour au rendu historique v0.16 | pixel-identique | pixel-identique | pixel-identique |
| Estompe d’une étude vide | pixel-identique | pixel-identique | pixel-identique |
| Nouveau dépôt large par appui réel | passe | passe | passe |
| Erreurs GPU ou navigateur | 0 | 0 | 0 |

Le bilan global après les trois appuis reste voisin de `0,024014262`, avec moins de `10⁻⁷` d’écart autorisé au bilan initial. Les écarts maximaux des champs par rapport au dépôt sec initial atteignent respectivement `0,10498`, `0,11767` et `0,12392` : l’estompe agit sur la matière, pas seulement sur l’affichage. La réserve de pigment portée est positive après chacun des appuis. Le nouveau dépôt large provoque 12 gestes avec recharges/continuations ; son écart CPU/GPU maximal vaut `6,71 × 10⁻⁸`.

## Mesure visible de la frontière

`scripts/skin-boundary-measure.py` mesure le plus grand saut vertical de couleur du maquillage pour chaque colonne du front (x 285–514, y 245–306, image 800²). Il soustrait d’abord l’image de peau nue pour limiter la contribution de sa texture. C’est une mesure de cette scène fixe, en niveaux RGB 8 bits, et non un score perceptuel universel.

| Rendu | Avant | Après 1 passage | Après 3 passages |
|---|---:|---:|---:|
| WebGPU compute, moyenne des maxima | 30,11 | 4,15 | 4,30 |
| CPU/WebGPU | 30,12 | 4,14 | 4,33 |
| CPU/WebGL2 | 30,08 | 4,13 | 4,34 |

La baisse initiale est d’environ 86 %. La transition activée par le premier geste enlève la coupure triangulaire. Les passages suivants redistribuent le film ; ils ne sont pas présentés comme une diminution monotone de ce maximum, qui mesure aussi les variations internes du maquillage restant.

Images utiles : `webgpu-before.png`, `webgpu-pass-1.png`, `webgpu-pass-3.png`, `webgpu-new-deposit.png`. Le témoin avant montre une ligne crénelée sur tout le front ; après un passage, cette même bande rejoint progressivement la peau.

## Compatibilité et limites

Les tests géométriques passent sur MakeupNeutral, Ada, Aera, Aoi, Asha, Lani, Tuya, Vivian et Zuri : UV1 et `lidUV.xy/w` inchangés, validité interpolée des triangles mixtes de paupière identique, retour exact de z, absence d’ouverture des triangles arrière contrôlés. Les poids sont préparés au repos et suivent ensuite la géométrie déformée. Aucun neuvième tampon de sommet WebGPU n’est ajouté.

Les tests de surface continue et de prélèvement historique restent verts (21 tests dans le cycle intégré, puis 11 tests comprenant les neuf avatars). TypeScript passe. Le raccord séparé des ailes du nez est qualifié par l’agent chargé des contours ; il n’étend pas la marge du front jusque dans les narines.

La marge de contact n’autorise pas à peindre toute la tête. La transition visuelle s’active pour le look au premier nouveau geste marqué, de manière annulable ; le journal et les champs historiques restent intacts. La mobilité sèche v2 est un modèle d’usage normalisé, pas une simulation cosmétique calibrée.

Reproduction : construire `scripts/build-skin-boundary-proof.mjs`, servir `output/skin-boundary-harness` sur 5362, puis lancer `scripts/skin-boundary-drive.mjs` avec `webgpu`, `webgpu-cpu`, `webgl`, et enfin `python3 scripts/skin-boundary-measure.py`. Tous ces processus doivent passer par Portly. Aucun commit ni push effectué.
