# OP-10 — Corriger un détail sans refaire le look (19 décembre 2026)

Modèle : `layer-session-v1` (`apps/web-studio/src/layer-session.ts`). Aucun changement de format de look, de projet, de solveur ni de shader.

## Ce que l'on peut faire

Dans le panneau Calques (menu en bas à gauche sur bureau, onglet Calques sur mobile) :

- **Isoler** une zone ou un produit : le visage n'affiche plus que lui. Un bandeau « Vue isolée » reste visible panneau fermé, avec « Tout réafficher ».
- **Essayer une teinte** (bouton « Aperçu » dans « Changer de teinte ») : la matière posée s'affiche avec l'autre teinte. « Garder cette teinte » fait le remplacement habituel, « Quitter l'aperçu » rend l'image d'avant. Toucher la teinte elle-même la remplace directement, comme avant.
- **Verrouiller** un produit entier, ou une zone pour tous les produits. Le pinceau, le miroir, l'effacement, l'opacité, les strass et le changement de teinte la respectent ; la raison s'affiche à la place du nom de la zone.
- **Lier gauche et droite** : l'opacité réglée d'un côté s'applique aussi à l'autre côté du même produit. Les zones touchées sont écrites sous le curseur.
- **Annuler une opacité** : un réglage d'opacité s'annule maintenant à sa place parmi les gestes, des deux côtés à la fois s'ils étaient liés.

## Comment c'est fait

- Isolement et essai de teinte passent par `display(look)`, une copie d'affichage. Sans aperçu, c'est l'étude elle-même (même objet). Rien ne peut donc partir dans un export, un brouillon ou l'historique.
- Peindre, annuler, rétablir, effacer, remplacer une teinte ou toucher l'œil d'un calque met fin à l'aperçu.
- Vignettes, fiche et comparaisons montrent toujours l'étude entière ; une photo ou une vidéo garde ce qui est à l'écran.
- `gpu.sync()` lit désormais le produit dans le look affiché, pour que la teinte essayée passe par la table des calques. Mêmes lignes, même shader.
- Verrous et liaison vivent le temps de la session. Ouvrir une autre étude ou « Tout effacer » retire les verrous ; la liaison, un choix d'outil, reste.

## Vérifications

Pilote `scripts/op10-layers-drive.mjs`, par les vrais boutons, sans capture enregistrée (les images sont comparées par le script) :

| Profil | Résultat |
| --- | --- |
| Bureau 1440 × 900, WebGPU compute | 27/27 |
| Bureau 1440 × 900, repli CPU sur WebGPU | 27/27 |
| Mobile 390 × 844 tactile (Chrome de bureau), WebGPU compute | 27/27 |

Points mesurés :

- quitter un isolement ou un essai de teinte : **0 pixel** d'écart ; texte complet du look et nombre de gestes identiques pendant l'aperçu ;
- annuler une teinte gardée, ou les opacités : image d'avant (0 à 1/255) ;
- zone verrouillée : champ identique au bit près après une tentative directe et un geste miroir de l'autre côté ;
- cibles d'au moins 44 px, panneau sans débordement, bandeau au-dessus de la capsule.

Tests : `tests/layer-session.test.ts` (6). Suite complète en trois parts (2 594 tests, 1 ignoré). Deux échecs au premier passage : neuf tests d'OP-07, dont le montage n'avait pas le nouveau champ (complété, aucune assertion changée, relance verte avec les deux autres montages), et un test de bijoux sur Zuri, échoué une fois dans la passe groupée puis réussi deux fois seul (59 sur 59) ; son message n'a pas été relevé, la cause n'est donc pas établie. `lot6-shade-swap-drive` et `op08-variant-drive` : verts sur GPU
Budget : JS initial 795 821 / 800 000 o gzip, total 1 931 635 / 1 940 000 o, 42/42 pipelines au démarrage, 3 inutilisés.

## Limites

- L'essai de teinte recolore la matière déjà posée. « Garder » rejoue les gestes avec les propriétés de la nouvelle teinte : le rendu final peut différer un peu de l'essai (blush prune : 64 à 367 pixels de plus de 2/255, maximum 5/255).
- La liaison gauche/droite porte sur l'opacité. Le changement de teinte vaut déjà pour toutes les zones du produit, qui sont nommées avant de choisir.
- Un verrou n'empêche ni d'annuler un geste antérieur, ni de masquer une zone.
- Après un retour direct dans l'historique visuel, les opacités réglées après ce point gardent leur valeur ; elles ne s'annulent plus une fois une nouvelle action faite.
- Non exécuté : téléphone physique. Aucun jugement visuel n'a été fait sur images.

## Retour arrière

Annuler le commit de ce lot. Aucune donnée enregistrée ne dépend de ce modèle : les looks, projets et préférences restent lisibles tels quels.
