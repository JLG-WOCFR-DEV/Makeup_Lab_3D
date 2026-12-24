# Afro ronde (24 décembre 2026)

Demande : « dessine l'afro ronde ». Coupe n° 13 du catalogue, mixte, dernière de la série sans longueurs lâchées. Elle
s'appelle « Afro ronde » dans la galerie, groupe Mi-longs (`atelier-afro`, modèle `atelier-afro-v1`). L'ancienne « Afro » en
cartes reste dans le groupe Longs.

## Ce qui est dessiné

- 18 930 mèches : 1 750 touffes de surface en ressort serré (rayon 3 mm), 380 touffes plus courtes dessous, 900 bouclettes de
  lisière.
- Une boule de 14,8 cm de rayon, un peu en arrière du visage. Front, tempes et lobes dégagés.
- Générateur à part, `scripts/hair-groom/afro.mjs`. Aucun autre générateur n'est modifié : les coupes existantes ne changent pas.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Tirage identique deux fois, racines, peau, yeux (`tests/hair-groom.test.ts`) | validé |
| Boule régulière : bord extérieur à moins de 12 mm d'écart entre 24 secteurs, chacun avec plus de 150 cheveux | validé ; seuils proposés |
| Neuf visages : points sous la peau du crâne (`PART=faces`, mesure au-dessus de l'oreille et de la nuque) | validé : 0 |
| Bas de la nuque sous la peau | validé sur Neutre seulement (test du générateur) |
| Dos et t-shirt (`PART=back`) | sans objet : aucune longueur n'y descend, 0 point mesuré |
| Mouvement en mèches et en cartes, repos exact | validé : 5 mm au plus |
| Pinceau arrêté, galerie, rechargement, carré court identique après la coupe | validé |
| Boucles d'oreilles : aucun cheveu dedans, rien ne bouge autour | validé, règle du lobe dégagé |
| Application réelle sur Neutre, Aoi et Asha | validé : aucune erreur, 60 images par seconde |
| Suite rapide, puis les 36 tests de coupes | validé : 1 921 tests passés, 1 ignoré ; 36 sur 36 |
| `tsc`, `oxlint`, format | validé, aucune erreur |
| Budget | JS initial 799 428 / 800 000 o, total 1 756 129 / 1 940 000 o, 42 pipelines sur 42 |

## Pilote ajusté

- **Bijoux** : le contrôle ordinaire exige que des mèches s'écartent des boucles, donc que la coupe couvre le lobe. Il a échoué
  ici parce qu'aucun cheveu n'y touche. L'afro suit la règle du chignon bas et du mulet (`CLEAR_LOBE`).
- **Cadre d'ombre** : le pilote attendait un cadre agrandi pour la seule queue de cheval. La boule en dépasse aussi, le studio
  l'agrandit correctement, et le pilote l'attend désormais pour l'afro.

Aucun seuil n'a changé.

## Limites

- C'est la coupe la plus lourde : 2,84 Mo, 897 490 triangles, 59 Mo de tampons. Rien n'a été essayé sur téléphone.
- Vue de côté ou de derrière, la teinte brune tire vers l'auburn sous une lumière de face, comme les autres coupes.
- Dans certaines vues de contrôle, le haut de la boule sort du cadre ; les cadrages du studio n'ont pas été changés.
- Les images n'ont été regardées que sur des têtes grises (Neutre et Aoi).
- JS initial à 572 o du plafond : alléger avant toute autre coupe.

## Retour arrière

Retirer `atelier-afro` de `HAIR_STYLES`, `STYLE_MOTION` et `STYLE_TO_GROUP`. Les fichiers de la coupe sont locaux et se
régénèrent par `node scripts/prepare-atelier-hair.mjs afro --install`, après la vignette.
