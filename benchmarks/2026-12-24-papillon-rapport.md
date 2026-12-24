# Papillon (24 décembre 2026)

Demande : « dessine le papillon ». Coupe n° 19 du catalogue. Elle s'appelle « Papillon » dans la galerie, groupe Longs,
après le long dégradé (`atelier-butterfly`, modèle `atelier-butterfly-v1`).

## Ce qui est dessiné

- 18 880 mèches, raie au milieu, sommet gonflé.
- Un étage court s'arrête autour de la mâchoire et rebique vers l'extérieur ; les mèches du visage partent en arrière, comme
  deux ailes.
- Les longueurs du long dégradé sont gardées, posées sur le buste devant et derrière l'épaule (`hair-drape-fit-v1`, inchangé).
- Générateur : `scripts/hair-groom/butterfly.mjs`, qui part de `long-layers.mjs`.

## Options ajoutées à `falls.mjs`, toutes facultatives

- `P.fringe.flick` : pointes des mèches de visage rejetées en arrière. Avec elle, un cheveu s'arrête avec sa mèche.
- `P.layers.above` : hauteurs entre lesquelles les pointes rebiquent. Sous 1,56 m, la pose sur le buste prend une pointe
  relevée pour une mèche sans appui et la redresse : une aile se dessine à la mâchoire, pas plus bas.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Neuf bustes hors navigateur, tous les points sous 1,55 m | validé : 0 sous la peau |
| Dos et t-shirt (`PART=back`), neuf visages | validé : 0 sous la peau ou le tissu |
| Pose refaite sur Neutre : 99 % des points bougent de moins de 2 mm (seuil proposé) | validé |
| Tirage identique deux fois, deux longueurs franches, ailes des deux côtés, aucune boucle, aucune pliure | validé |
| Mouvement en mèches et en cartes, repos exact | validé : 32 mm au plus, 1 ms par pas |
| Bijoux, pinceau, forme du visage, cadre d'ombre, galerie, carré court identique après la coupe | validé |
| Salon : outils, annulation exacte, rangement, port sur Aoi et Tuya | validé |
| Application réelle sur Aoi et Tuya | validé, aucune erreur |
| Coupes de `falls.mjs` : cinq carrés, lob, shag, wolf cut, « Rachel », mulet, long dégradé | validé, empreintes identiques |
| Tests rapides, 45 tests de coupes, types, format, lint | validé |
| Budget | validé : 666 311 o au départ, 1 758 640 o au total, 42 pipelines |

Le port de la coiffure du salon sur Aoi et Tuya a été vérifié avant le retrait d'un dernier cheveu plié, sur 18 881 ; le reste
a été repassé sur le fichier final.

## Défauts trouvés et corrigés

- Premier essai : un casque court sur des longueurs trop maigres. La transition est plus large et les longueurs plus fournies.
- Une trentaine de mèches s'enroulaient à la tempe : le cheveu, plus long que sa mèche, tournait autour de la pointe du guide.
- La fente notée à droite sur le long dégradé, entre les mèches de visage et le côté, n'existe pas ici : la frange et le côté
  partent dans le même sens (`back` à 0). Le long dégradé garde la sienne.
- Les côtés tenaient trop peu une boucle longue (0,265 pour 0,5 exigé). Ils sont plus fournis et plus près de l'oreille : 0,71.
- Un cheveu court repliait sa pointe à la lisière, près du lobe : il est écarté au dessin.

## Limites

- De profil, une bordure de petites boucles dépasse à la raie, comme sur les coupes voisines.
- Sur Vivian et Tuya, un cheveu plié sur l'épaule se déplie d'environ 12 cm.
- De face, un cheveu isolé dépasse à droite, à hauteur de pommette.
- Images regardées sur têtes grises seulement (Neutre, Vivian, Asha, Tuya). Rien n'a été essayé sur téléphone.

## Retour arrière

Retirer `atelier-butterfly` de `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et de l'option `drape`. Les fichiers de la
coupe sont locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs butterfly --install`, après la vignette.
