# Hime (24 décembre 2026)

Demande : « dessine la hime ». Coupe n° 12 du catalogue. Elle s'appelle « Hime » dans la galerie, groupe Longs, après le
papillon (`atelier-hime`, modèle `atelier-hime-v1`).

## Ce qui est dessiné

- 19 165 mèches, lisses, raie au milieu.
- Une frange pleine et droite, au ras des sourcils.
- Une mèche latérale de chaque côté, coupée net à la joue.
- Des longueurs au même trait, posées sur le buste devant et derrière l'épaule (`hair-drape-fit-v1`, inchangé).
- Générateur : `scripts/hair-groom/hime.mjs`, qui part de `long-layers.mjs`.

## Option ajoutée à `falls.mjs`, facultative

`P.sides` : mèches latérales coupées net. `to` donne l'azimut où elles s'arrêtent, `polar` leur départ sur le crâne, `y` la
hauteur du trait, `ahead` leur élan vers l'avant, `clear` la distance gardée devant l'œil. Elles forment deux groupes à part :
elles ne se mêlent ni à la frange ni aux longueurs.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Neuf bustes hors navigateur, tous les points sous 1,55 m | validé : 0 sous la peau |
| Dos et t-shirt (`PART=back`), neuf visages | validé : 0 sous la peau ou le tissu |
| Pose refaite sur Neutre : 99 % des points bougent de 1,2 mm au plus (seuil proposé : 2 mm) | validé |
| Tirage identique deux fois, trois lignes nettes, aucune pliure | validé |
| Mouvement en mèches et en cartes, repos exact | validé : 47 mm au plus, 0,8 ms par pas |
| Bijoux, pinceau, forme du visage, cadre d'ombre, galerie, carré court identique après la coupe | validé |
| Salon : outils, annulation exacte, rangement, port sur Vivian et Tuya | validé |
| Application réelle sur Aoi et Tuya | validé, aucune erreur |
| Coupes de `falls.mjs` : cinq carrés, lob, shag, wolf cut, « Rachel », mulet, long dégradé, papillon | validé, empreintes identiques |
| Tests rapides, 74 tests de cheveux, types, format, lint | validé |
| Budget | validé : 666 347 o au départ, 1 758 544 o au total, 42 pipelines |
| Comparaison cartes / mèches (`PART=round`) | sans objet : une coupe dessinée reste toujours en mèches |

`PART=round` rend donc un échec sur la hime comme sur le papillon ; il passe sur les coupes qui ont des cartes (carré court,
long raide). Il n'a pas été modifié.

## Défauts trouvés et corrigés

- Le trait du bas était d'abord plus bas que le bord du buste modélisé. Quand la tête tournait, les pointes passaient dessous
  et se froissaient en boule (déplacement de 90 mm, le plafond de la physique). Le trait est remonté à la hauteur du long
  dégradé : le pic tombe à 47 mm et les pointes restent nettes.
- Un vide montrait la peau entre la frange et la mèche latérale : la frange est plus large et la mèche part vers l'avant.
- Des cheveux isolés passaient devant l'œil : ils sont écartés au dessin (`clear`).

## Limites

- Tête penchée en avant, quelques pointes s'effilochent encore dans le dos.
- De trois quarts, de fines fentes restent entre les mèches de devant et le cou.
- Hors Neutre, un ou deux cheveux par visage se déplacent de plus de 3 cm à la pose, jusqu'à 13 cm sur Tuya.
- Le bas des longueurs s'ouvre en fines fentes, dans le dos et sur la mèche de devant.
- Images regardées sur têtes grises seulement (Neutre, Aoi, Tuya). Rien n'a été essayé sur téléphone.

## Retour arrière

Retirer `atelier-hime` de `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et de l'option `drape`. Les fichiers de la coupe
sont locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs hime --install`, après la vignette.
