# « Rachel » (24 décembre 2026)

Demande : « dessine le « Rachel » ». Coupe n° 11 du catalogue. Elle s'appelle « Dégradé « Rachel » » dans la galerie, groupe
Mi-longs (`atelier-rachel`, modèle `atelier-rachel-v1`).

## Ce qui est dessiné

- 19 388 mèches. Mi-long lisse et bombé, raie presque au milieu, sans frange, pointes juste au-dessus des épaules.
- Mèches de visage étagées de la pommette au menton, qui reviennent vers la joue et laissent les yeux dégagés.
- Étages longs, environ 19 cm au sommet et 21 cm sur les côtés ; pointes peu effilées.
- Même générateur que le shag (`falls.mjs`), avec une option nouvelle et facultative : `P.fringe.turn`, une frange longue en
  mèches de visage. Cinq carrés, lob, shag et wolf cut restent identiques à l'octet.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Racines, peau, yeux, longueur, mèches de visage, coudes (`tests/hair-groom.test.ts`) | validé |
| Neuf visages, avec et sans t-shirt | validé : aucun point sous la peau, aucun recul de la chevelure |
| Même mesure plus fine sur Aoi et Neutre (plus de 7 000 points) | validé : aucun point sous la peau |
| Mouvement, boucles d'oreilles, pinceau, galerie, rechargement, carré court identique après la coupe | validé |
| Application réelle sur Neutre, Aoi et Asha | validé : aucune erreur, 60 images par seconde |
| Suite rapide | validé : 1 913 tests passés, 1 ignoré |
| `tsc`, `oxlint` | validé |
| Budget | JS initial 799 381 / 800 000 o, total 1 756 149 / 1 940 000 o, 42 pipelines sur 42 |

Le test des mèches de visage est nouveau ; ses seuils (300 mèches par côté, 60 % tournées vers la joue) sont des propositions.

## Défauts trouvés en route, corrigés dans la coupe

- Deux cheveux se pliaient près de l'oreille ; il n'y en a plus après les réglages.
- Le trait de coupe, trop bas, faisait relever les pointes de 50 mm sur quatre des neuf visages : il remonte de 1 à 2 cm.
- « Le bijou suit la coupe refaite » échouait (0,36 pour un seuil de 0,5), côtés trop légers près du lobe : 0,59 maintenant. Le
  critère n'a pas bougé.
- 55 % seulement des mèches de visage tournaient vers la joue : la courbe est plus forte, le seuil est resté à 60 %.

## Limites

- Sur Aoi et Lani, au buste plus haut, le relèvement des pointes atteint 5 cm ; il est de 4 cm sur Neutre.
- Vus de profil, quelques cheveux dépassent en petites boucles au sommet.
- Les étages se lisent bien autour du visage, peu de dos.
- Les images n'ont été regardées que sur des têtes grises (Neutre et Aoi). Aucun essai sur téléphone.
- JS initial à 619 o du plafond.

## Retour arrière

Retirer `atelier-rachel` de `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et de l'option `onShoulders` d'`avatar-hair.ts`. Les
fichiers de la coupe sont locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs rachel --install`, après la vignette.
