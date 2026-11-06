# Contours de visage et formes de nez — 3 novembre 2026

## Résultat

Dans **Modifier le visage**, deux menus complètent les yeux et la bouche :

| Menu | Variantes, en plus de la forme d’origine |
| --- | --- |
| Visage · Contour | Rond, ovale, carré, allongé, en cœur |
| Nez · Forme | Fin, large, court, allongé, retroussé, pointe tombante, saillant |

Chaque catégorie remplace seulement ses propres coefficients. Les autres choix,
les réglages globaux de tête et la projection du menton sont conservés. Le choix
d’origine remet uniquement la catégorie à zéro. Les curseurs « Ajuster finement »
restent disponibles ; une modification différente du preset affiche Personnalisé.
Les portraits complets déjà présents dans le panneau gardent leur comportement.

## Implémentation et contrat

Changements de produit limités à `face-presets.ts` et `FaceEditor.tsx`.
Le contour combine huit champs ; le nez quatre. Les champs de menton, de tempes,
de pommettes, de projection du nez et de pointe existent déjà dans
`local-face-shape-v3`. Aucun changement de coefficient, de déformeur, de texture
ou de format de projet. Aucun appel Epic ni modification du look.

Les valeurs sont relatives à l’avatar ; les noms désignent une direction de
sculpture locale symétrique, pas une identité DNA ou une classification clinique.
La forme native du personnage reste perceptible. Les contrôles géométriques ne
garantissent pas l’absence d’intersection dans toute combinaison arbitraire de
curseurs poussés aux extrêmes.

## Vérifications

- Build de production avec vérification TypeScript réussi ; avertissement
  habituel de taille des chunks conservé.
- 255 tests de presets réussis sur les neuf avatars : chaque variante donne une
  géométrie distincte sans triangle retourné ; UV et retour neutre exacts,
  compatibilité v1/v2, indépendance des catégories et remise à zéro isolée.
- 16 tests du format de projet réussis.
- React Doctor 0.9.14 local, sans API de score : zéro erreur, onze avertissements
  ailleurs, aucun sur `FaceEditor.tsx`.
- Trois parcours réels réussis : WebGPU compute, CPU sur WebGPU et CPU sur
  WebGL2 ; douze variantes chacun, aucune erreur GPU, champs et réserves
  identiques, annuler/rétablir et archive v3 exacts, changement d’avatar réussi.
- Interface compilée sur une origine isolée : combinaison cœur / retroussé /
  amande / pulpeuses, annulation du nez seul, rétablissement, retour du contour
  seul à l’origine et curseur du nez au clavier affichant Personnalisé.
- À 375 × 812 : menus de 330 × 44 px, largeur du document égale à la largeur
  disponible (360 px, barre de défilement comprise), aucun débordement horizontal.
  Console de l’interface sans erreur.

Lors du premier passage, un test dans `tests/head-shape.test.ts` échouait : il attendait
un déplacement de l’arrière du crâne par `faceWidth` v2. Ce champ historique
reste frontal ; le champ global v3 est `headWidth`. Ce fichier, présent avant
l’intervention, et les coefficients historiques n’ont pas été modifiés. Le
premier passage ciblé totalisait donc 271 succès et cet échec distinct.

**Résolu, revérifié le 3 novembre à 20 h 25 (Paris).** La suite de tête entière
a depuis été corrigée dans le travail parallèle sur la v3, avant cette
revérification. Elle distingue la déformation frontale historique et les trois
champs globaux `headWidth`, `headHeight`, `headDepth`. Les assertions de
déplacement arrière restent présentes pour ces derniers ; aucune tolérance
n’a été assouplie pour faire passer l’ancien test.

Commande relancée via Portly :
`npm test -- tests/head-shape.test.ts tests/face-presets.test.ts tests/project.test.ts --maxWorkers=1`.
**373 tests réussis** en 39,27 s : 101 pour la tête entière, 255 pour les presets,
17 pour les projets. Les neuf avatars sont vérifiés, ainsi que la préservation
du buste, des UV et des anciens profils. Log : `output/head-test-verification.log`.
Voir aussi `2026-11-03-tete-portraits-rapport.md`. La suite complète du dépôt n’a
pas été relancée pour cette vérification.

Le harness `scripts/face-presets-proof.html?features=face-nose` utilise vingt
gestes synthétiques sans IndexedDB. Il compare les hashes du journal, des champs
peints et de la réserve ; vérifie annuler/rétablir, le profil v3 après encodage et
décodage `.makeup`, puis le passage sur Asha et sur le canonique. Captures locales
dans `output/contours-nez-2026-11-03/` ; synthèse des mesures dans
`2026-11-03-contours-nez-mesures.json`.

Les serveurs et onglets temporaires sont fermés à la fin ; le studio principal
Portly sur 5194 reste disponible. Aucune étude utilisateur n’a été lue ou écrite
pour ces contrôles. Aucun commit ni push.
