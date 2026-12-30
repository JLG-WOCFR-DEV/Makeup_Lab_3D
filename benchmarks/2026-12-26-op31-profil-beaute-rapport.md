# OP-31 · Mon profil beauté, premier palier (26 décembre 2026)

En ligne (`1798291084-454d`). Aucune image du visage n'a été regardée : l'avis sur l'emplacement des pointillés reste à donner.

## Ce qui est nouveau

- **« Mon profil beauté »**, en haut du panneau aux étapes Sculpter, Yeux, Lèvres et Styles. Cinq questions : forme du visage, paupière, écart des yeux, forme des yeux, lèvres. Chacune explique comment se situer et accepte « Je ne sais pas ».
- **22 conseils** : où, comment, pourquoi, avec le lien vers la source. Un trait équilibré n'en reçoit pas : il n'y a rien à corriger.
- **« Montrer où »** : l'emplacement se dessine en pointillé sur le visage, des deux côtés, avec une flèche quand il faut estomper dans un sens. On peint à travers. Il suit la vue, l'expression et la forme du visage.
- **« Donner ces traits au visage »** : le visage affiché prend des traits proches, pour s'exercer. « Rendre le visage d'avant » l'annule. Ce n'est pas un portrait.

Les réponses restent dans le navigateur. Elles ne changent ni le look ni le projet.

## Contrôles

| Contrôle | État |
|---|---|
| Parcours complet, bureau et mobile (`scripts/beauty-profile-drive.mjs`) | validé |
| Étude identique après les réponses et l'affichage ; aucun shader créé | validé |
| Un trait se pose à travers les pointillés | validé |
| Neuf visages, 22 conseils : points accrochés à la peau, tracés visibles, côtés semblables | validé |
| Crayon « lèvres fines » : débord mesuré sur la peau | validé, voir ci-dessous |
| Contrastes (4,5:1) et cibles de 44 px, bureau et mobile | validé, au plus bas 4,62:1 |
| Recette complète | 43 contrôles : 40 verts du premier coup. Trois en échec, verts après reprise : deux lectures trop tôt dans le nouveau pilote (corrigé), un test Euphoria hors délai sur le Mac saturé (inchangé) |
| Vrai téléphone, avis d'une personne sur les emplacements | non exécuté |
| Coins tombants, « sans pli » sur un visage qui a ce trait | non exécuté : aucun de nos visages ni curseurs ne l'imite |

## Défauts trouvés en vérifiant, corrigés

- Le premier tracé des lèvres fines débordait de 2,6 à 2,9 mm, alors que le conseil dit 1 mm. Il est maintenant entre 0,6 et 1,1 mm selon le visage.
- La première réponse refermait le questionnaire.
- Sur mobile, le gros plan coupait le bord externe des yeux : la vue recule une fois, jamais pendant un geste.
- La carte posée sur la scène passait sous la barre du haut quand aucune autre carte n'avait encore été ouverte.
- Le visage d'exercice était refusé sans rien dire pendant la préparation d'un produit : un message l'explique.

## Conseils d'œil replacés sur le vrai repli (30 décembre)

Sept conseils plaçaient leurs bandes d'après la ligne « creux » du visage canonique. Sur nos neuf visages, le vrai repli est 7 à 10 mm plus bas. Leurs bandes et leurs flèches partent maintenant du repli mesuré de chaque œil, avec la même mesure que le [guide du creux](2026-12-30-op25-guide-creux-rapport.md). Sans repli mesurable, rien n'est dessiné.

| Contrôle, neuf visages | État |
|---|---|
| Bord du bas au-dessus du repli | validé : 0,1 à 0,5 mm au-dessus |
| Peau nue sous le sourcil | validé : 1,7 à 7,1 mm (1 exigé) |
| Repli mesurable sur les visages d'exercice (Neutre, Aoi, Ada) | validé, cinq jeux de réponses |
| Parcours au bureau et sur mobile simulé | validé |
| Avis d'une personne sur les nouveaux emplacements | **non exécuté** |

Retour arrière : retirer `fold: true` et remettre les anciennes bandes des sept conseils dans `beauty-profile.ts`.

## Limites

- Les emplacements viennent de règles de marques (Charlotte Tilbury, L'Oréal, MAC). Elles se contredisent parfois, par exemple pour le blush d'un visage en cœur : le conseil le dit.
- Ils sont les mêmes en proportion pour tous les visages. Ils ne mesurent pas encore la personne.

## Retour arrière

Retirer `beauty-profile.ts`, `BeautyProfile.tsx`, `PlacementGuide.tsx`, `placement-overlay.ts`, `beauty-profile.css`, leur branchement dans `App.tsx` et la clé `makeup-lab.beauty-profile.v1`. Aucun projet n'en dépend.
