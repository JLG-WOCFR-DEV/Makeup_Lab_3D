# « Mon visage » : essai (26 décembre 2026)

Question : des photos suffisent-elles à régler nos 26 curseurs pour approcher un visage ? **Réponse : pas assez pour promettre une ressemblance.** Rien n'est ajouté à l'app.

## Méthode

Le lecteur de repères de l'essayage photo a lu nos neuf visages rendus dans la page, sous cinq angles et avec des curseurs connus : 405 prises, toutes reconnues. Aucune image n'a été écrite ni regardée. Un calcul séparé cherche ensuite la forme. L'essai décisif cache un visage au calcul, qui doit l'approcher à partir des huit autres.

L'écart est mesuré sur 468 points du visage, après mise à la même taille.

## Approcher un visage inconnu

| Départ | Écart moyen |
|---|---|
| Un de nos visages, pris au hasard | 3,46 mm |
| Le visage choisi d'après la photo | 2,72 mm |
| Visage choisi et curseurs, une photo | 2,54 mm (mieux 6 fois sur 9) |
| Visage choisi et curseurs, **trois photos** | **2,22 mm** (mieux 9 fois sur 9) |
| Meilleur résultat possible avec nos curseurs, forme exacte connue | 1,62 mm |

- **La ressemblance manque** : même avec trois photos, le résultat reste plus proche d'un de nos visages que de la personne, 9 fois sur 9.
- **Deux causes** : plusieurs curseurs ont presque le même effet vus en photo, et nos curseurs ne savent pas tout faire (plafond à 1,62 mm).
- **Mélanger nos neuf visages** relève le plafond à 1,30 mm, mais le résultat depuis trois photos ne bouge pas (2,18 mm).
- Régler le calcul autrement ne change rien : de 2,22 à 2,37 mm.

## Ce qui marche bien

Les proportions, elles, sont bien lues sur une seule photo de face (72 comparaisons) :

| Proportion | Corrélation avec la vraie mesure |
|---|---|
| Largeur de la bouche | 0,98 |
| Largeur du visage | 0,96 |
| Écart des yeux | 0,95 |
| Ouverture de l'œil, hauteur des lèvres | 0,93 |
| Largeur de l'œil, mâchoire | 0,92 |
| Largeur du nez, tempes | 0,85 |
| Largeur du menton | 0,39 : inutilisable |

## Limites

- Vraies photos : **non exécuté**. Les visages d'essai sont nos têtes 3D, sans expression, avec une lumière douce : c'est le cas favorable.
- Aucun critère de réussite chiffré n'avait été fixé avant l'essai.

## Suite

- « Mon visage » : écarté en l'état. À rouvrir si la morphologie gagne de nouveaux curseurs.
- Piste plus sûre : **conseils d'après une photo**, à partir des seules proportions bien lues, vers les guides qui existent déjà.

Retour arrière : supprimer `scripts/photo-shape-collect.mjs` et `scripts/photo-shape-fit.py`, que l'app n'utilise pas.
