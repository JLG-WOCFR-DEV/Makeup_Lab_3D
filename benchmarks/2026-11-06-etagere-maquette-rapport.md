# Maquette de l'étagère en split — 6 novembre 2026

Première version jouable de l'étagère, dans l'interface réelle, pour juger la
disposition avant de modeler le meuble dans Blender. Le meuble et ses
emballages sont procéduraux : ils servent à régler les proportions et le
rangement, pas à montrer le rendu final.

## Ce qui est en place

- **Trois états.** Rail fin (56 px) par défaut au-dessus de 800 px ; étagère et
  visage côte à côte ; rayon ouvert (présentoir, teintes, pinceaux ou trousse).
- **Onze rayons.** Les neuf collections, plus Pinceaux et La trousse, dans
  l'ordre d'une routine : teint en haut, yeux, lèvres, outils en bas
  (`shelf-categories.ts`, grille de 3 × 4 contrôlée par un test).
- **Boutons DOM.** Chaque rayon est un vrai bouton posé sur l'ouverture du
  meuble par projection. Sans WebGL, les mêmes boutons forment une grille.
- **Sous 800 px.** Aucun changement : pas de rail, liste actuelle de Les collections.

## Décisions

| Sujet | Décision | Raison |
| --- | --- | --- |
| Refermer le meuble | Au clic (Utiliser, Ajouter, Peindre, Échap), jamais à la fin d'une tâche | La scène ne doit pas changer de taille pendant un geste ; `addProduct` peut durer 2 s |
| Échap | Ignoré pendant un geste sur la scène | Même raison |
| Largeur | Pas d'animation, changement net | Chaque redimensionnement réalloue les cibles de rendu et réinitialise l'historique temporel des cheveux |
| Pendant l'étagère | Trousse, outils et inspecteur masqués, sans être démontés | Leur état est conservé ; seul le présentoir de l'inspecteur est libéré pour ne pas garder deux contextes WebGL |
| Ratio | 1,15 / 1 au-dessus de 1 000 px, 1 / 1 en dessous | La barre de vues doit tenir sur une ligne à côté du meuble |
| Rendu du meuble | À la demande, une image par taille | Aucun coût par image quand rien ne bouge |

Le meuble n'est relié au visage par aucun état : il reste indépendant du look,
du projet et de `studio.ts`.

## Vérification

`scripts/shelf-ui-proof.mjs` : interface réelle, Chrome for Testing sur WebGPU,
profil vierge, aucune action Enregistrer, aucun geste.

| Fenêtre | Scène, rail | Scène, étagère ouverte | FPS affiché, étagère ouverte |
| --- | --- | --- | --- |
| 1440 × 900 | 896 × 779 | 651 × 779 | 60 |
| 1100 × 760 | 634 × 639 | 493 × 639 | 60 |
| 900 × 700 | 434 × 579 | 430 × 579 | 60 |
| 390 × 844 | 390 × 570, sans étagère | — | — |

Aucune erreur de console, aucun défilement horizontal, toutes les cibles à 44 px
au moins. Choisir un produit referme le meuble, Échap remonte d'un niveau, le
mode focus masque meuble et rail, et le présentoir de l'inspecteur fonctionne
toujours après son extraction dans `CollectionBrowser`. La valeur FPS est celle
de la barre d'état en profil vide, pas une mesure de charge.

## Limites

- Pas de peinture réelle vérifiée à côté du meuble : la scène est plus petite,
  mais aucun geste n'a été tracé dans ce parcours.
- Les outils (taille, estompe) sont masqués quand le meuble est ouvert ; seuls
  les raccourcis clavier restent disponibles.
- Icônes provisoires dans le rail ; à remplacer par des vignettes du meuble.
- Pas de transition de caméra entre le meuble et un rayon.
- Les Collections restent aussi dans l'inspecteur au-dessus de 800 px : doublon
  à retirer si la maquette est validée.
- Au rendu final, le meuble et la trousse devront être modelés dans Blender,
  et les fards, peu lisibles de face, présentés autrement.
