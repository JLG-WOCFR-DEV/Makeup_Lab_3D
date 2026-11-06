# Tête entière, personnalisation et portraits — 3 novembre 2026

## Problème reproduit

Sur MakeupNeutral, `faceWidth=1` v2 déplaçait l’avant de 0,600934 unité du GLB,
contre 0,000000533 à l’arrière (485 sommets de la moitié supérieure, dans les
30 % arrière de la profondeur). Un test exigeant un déplacement arrière
supérieur à 10 % du déplacement avant échouait. La cause est le poids `front`,
nul derrière le plan des yeux. Les coiffures étaient indépendantes du profil.
Ce comportement historique est conservé pour ne pas réinterpréter les projets.

## Changement livré

- `local-face-shape-v3` : largeur, hauteur et profondeur de tête agissant à l’avant,
  sur les côtés et à l’arrière, raccordées au cou ; sept réglages de tempes,
  pommettes, menton et nez. 26 paramètres au total.
- Coiffure transformée avec le crâne, y compris lors d’un chargement tardif ou
  d’un retour du cache ; matrice de repos exacte et ombre invalidée.
- Portraits complets **Élise**, **Clara**, **Maëlle**, **Inès**, aux noms fictifs,
  puis ajustement individuel. Les deux premiers explorent les directions de
  traits demandées. La ressemblance dépend fortement du personnage initial.
- Panneau « Modifier le visage » : portraits, tête entière, catégories, réglages
  fins ; largeur/longueur historiques explicitées « · avant ». Annulation séparée
  de la peinture, profil conservé dans `.makeup` v2.
- Rotation horizontale complète sur MetaHuman pour examiner le crâne. Le
  canonique reste limité à sa surface frontale.

## Vérifications

`npm run typecheck` puis les quatre suites suivantes, via Portly, un worker :
**390 tests réussis** en 43,04 s :

- `head-shape.test.ts` : 101 tests. Parseur strict v3, migration explicite,
  reconnaissance des portraits ; neuf avatars réels ; déplacement arrière pour
  les trois champs globaux, buste préservé, orientation des triangles, normales
  et tangentes valides ; portraits et dix nouveaux paramètres combinés aux deux
  bornes ; égalité bit pour bit v2/v3 sans nouveau champ ; UV et retour neutre exacts.
- `face-presets.test.ts` : 255 tests, dont les catégories ajoutées par un autre chat.
- `face-shape.test.ts` : 17 tests historiques.
- `project.test.ts` : 17 tests, dont archivage v1/v2/v3, champs Float32 intacts,
  profil invalide refusé.

`npm run build` réussi. React Doctor local v0.9.14 (`--no-score --json
--no-parallel`) : **0 erreur**, 11 avertissements sur le projet partagé, aucun
sur FaceEditor, FaceShape ou head-shape. Aucun appel à l’API de score. Les
avertissements globaux ne sont pas corrigés dans cette modification.

## Rendu réel et parcours

Harness statique `scripts/build-head-shape-proof.mjs`, servi temporairement par
Portly, avec une étude synthétique, sans IndexedDB. Les trois rapports sont verts :

| Rendu | Peinture | Résultat |
|---|---|---|
| WebGPU | WebGPU compute | Réussi |
| WebGPU | CPU reference | Réussi |
| WebGL2 | CPU reference | Réussi |

Chaque parcours capture quatre portraits de face, deux profils, trois largeurs
vues de dos et les cheveux avant/après. Il vérifie l’annulation/rétablissement,
l’archive et son import, l’invariance des hashes du look et des champs, une coupe
chargée après déformation, le retour d’une coupe en cache et sa matrice neutre
exacte. Il vérifie aussi la coiffure ajustée à Asha et le passage au canonique.
Aucune erreur de shader non capturée.

Captures et rapports : `output/head-shape-proof/{gpu,cpu,webgl}-report.json`,
`*-portraits.png`, `*-profiles.png`, `*-rear.png`, `*-hair.png`.
Les captures ont été examinées : proportions arrière visibles, portraits
équilibrés de face et de profil, raccord de coiffure conservé.

Éditeur React isolé : sélection Élise, flèche droite sur la largeur globale
(−8 → −7, « Personnalisé »), annuler (Élise et −8 restaurés), sélection Clara.
Les six gestes synthétiques restent présents. Les trois curseurs et le sélecteur
mesurent 44 px de haut. À 390 px de viewport, ils mesurent 327 px de large ;
le document mesure 375 px et ne déborde pas horizontalement. Le harness mobile
garde son canvas dans un conteneur relatif et borne les captures et rapports.

## Limites

Morphologie symétrique locale et non calibrée ; aucune reconstruction d’identité,
aucune modification du DNA ou du rig Epic. Pas de correspondance exacte promise
avec une personne réelle. Textures et avatar initial inchangés. Les coiffures
suivent les trois proportions globales, sans collisions du cheveu long avec le
corps ni adaptation aux détails locaux de tempes. Les réglages extrêmes combinés
v1+v2+v3 ne constituent pas une garantie anatomique pour toutes les combinaisons.
Le premier choix prépare les champs (~0,5–1,68 s selon le passage, y compris la
recapture WebGPU avec le banc React ouvert) ; les
choix suivants ont pris 11,5–73 ms selon la charge. Ce sont des mesures ponctuelles,
pas une qualification 1080p. Les autres travaux P0 restent ouverts.

Aucun commit, push ou accès cloud. Étude courante de l’utilisateur préservée.
