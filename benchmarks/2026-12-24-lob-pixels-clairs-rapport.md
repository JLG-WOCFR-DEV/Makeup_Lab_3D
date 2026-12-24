# Pixels clairs et lob (24 décembre 2026)

Demande : « corrige les pixels clairs, puis dessine le lob ».

## Pixels clairs

**Cause.** L'ombre que la chevelure se fait est calculée aux sommets de chaque ruban, puis interpolée. Un ruban plus fin
qu'un pixel n'en contient pas le centre : la valeur y était extrapolée, parfois négative, et l'exponentielle de l'ombre
donnait un point blanc (luminance 231 au milieu de 5). Lumière clé éteinte, les points disparaissaient.

**Correction.** Une ligne dans `hair-shading.ts` : la valeur est lue dans la partie couverte du pixel (`CENTROID`). Aucune
constante de `strand-shadow-v1` ne change ; aucune passe, texture ni pipeline ajoutés. Un test garde ce réglage.

| Pixels isolés trop clairs, avant → après | Trois quarts arrière | De dos | De profil |
| --- | --- | --- | --- |
| Chignon bas | 15 → 7 | 42 → 17 | non relevé |
| Carré droit | 40 → 39 | 58 → 46 | 282 → 275 |
| Queue de cheval | 490 → 470 | 544 → 501 | 949 → 911 |

Les points blancs isolés ont disparu. Le reste est le fond clair vu entre les mèches : ce compteur ne l'en distingue pas.

## Lob

« Lob, carré long » dans la galerie, groupe Mi-longs (`atelier-lob`, modèle `atelier-lob-v1`), coupe n° 4 du catalogue.
19 489 mèches. Raie décalée, ondulations souples en nappes, longueur aux épaules, un peu plus long devant.

- C'est le sixième réglage du générateur de carrés. Deux options lui sont propres : `wave.sheet` accorde les ondulations
  des mèches voisines, `steady` évite qu'une mèche change de côté quand le cou la repousse. 96 cheveux se pliaient en
  arrière et deux traversaient la tête : il n'en reste aucun, et un test le contrôle. Les cinq carrés restent identiques
  à l'octet.
- `hair-shoulder-fit-v1` pose les pointes sur l'épaule. Sans lui, l'ajustement au dos prenait l'épaule pour le dos et
  reculait toute la chevelure de 60 mm sur Neutre et sur Aoi. Le relèvement compte l'épaisseur du t-shirt et se fond sur
  10 cm ; il va de 0 (Vivian, Ada) à 41 mm (Aoi). Seul le lob l'utilise.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Coupes dessinées, racines, peau, yeux, hauteur de coupe, coudes (`tests/hair-groom.test.ts`) | validé |
| Neuf visages, avec et sans t-shirt | validé : aucun point sous la peau, aucun recul |
| Mouvement, boucles d'oreilles, pinceau, galerie, rechargement, retour au carré court | validé |
| Queue de cheval, chignon et carré droit sur Neutre et Aoi | validé : aucun relèvement, aucun point sous la peau |
| Application réelle sur Neutre, Aoi, Lani, Zuri, Vivian, Asha et Tuya | validé : aucune erreur, 60 images par seconde |
| Suite rapide, `tsc`, `oxlint` | validé : 1 901 tests passés, 1 ignoré |
| Budget | JS initial 799 286 / 800 000 o, total 1 755 953 / 1 940 000 o, 42 pipelines sur 42 |

Le contrôle du dos regarde depuis l'arrière : une pointe posée devant le trapèze y passait pour enfouie. Il considère
désormais comme dehors un point sous lequel la même surface présente encore sa face. Ses autres critères sont inchangés.

## Limites

- Sur un buste haut (Aoi), le lob est jusqu'à 4 cm plus court près du cou.
- Les images n'ont été regardées que sur des têtes grises (Neutre et Aoi). Aucun essai sur téléphone.

## Retour arrière

Pixels clairs : retirer `setInterpolation(…)` dans `hair-shading.ts`. Lob : retirer `atelier-lob` de `HAIR_STYLES`,
`STYLE_MOTION`, `STYLE_TO_GROUP` et l'option `onShoulders` d'`avatar-hair.ts`. Ses fichiers sont locaux et se régénèrent par
`node scripts/prepare-atelier-hair.mjs lob --install`, après la vignette.
