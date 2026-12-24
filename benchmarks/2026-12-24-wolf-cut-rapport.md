# Wolf cut (24 décembre 2026)

Demande : « dessine le wolf cut ». Coupe n° 20 du catalogue. Elle s'appelle « Wolf cut » dans la galerie, groupe Mi-longs
(`atelier-wolf-cut`, modèle `atelier-wolf-cut-v1`).

## Ce qui est dessiné

- 19 380 mèches. Calotte gonflée d'environ 12 à 14 cm, qui s'arrête net vers l'oreille ; dessous, des longueurs fines,
  plus longues sur la nuque que devant.
- Frange hachée, à peine ouverte, au-dessus des yeux ; pointes effilées et rebiquées ; côtés vers le visage.
- Même générateur que le shag (`falls.mjs`), avec quatre options nouvelles et facultatives : raie en zigzag, sommet plus
  fourni, étage qui décroche, étendue de l'élan vers l'avant. Cinq carrés, lob et shag restent identiques à l'octet.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Racines, peau, yeux, calotte, nuque, coudes (`tests/hair-groom.test.ts`) | validé |
| Neuf visages, avec et sans t-shirt | validé : aucun point sous la peau, aucun recul de la chevelure |
| Même mesure plus fine sur Aoi et Neutre (plus de 10 000 points) | validé : aucun point sous la peau |
| Mouvement, boucles d'oreilles, pinceau, galerie, rechargement, carré court identique après la coupe | validé |
| Application réelle sur Neutre, Aoi et Asha | validé : aucune erreur, 60 images par seconde |
| Suite rapide (avant le dernier réglage des côtés, qu'elle ne lit pas) | validé : 1 909 tests passés, 1 ignoré |
| `tsc`, `oxlint` | validé |
| Budget | JS initial 799 354 / 800 000 o, total 1 756 137 / 1 940 000 o, 42 pipelines sur 42 |

## Défauts trouvés en route, corrigés dans la coupe

- Une raie droite creusait le sommet en forme de cœur : raie en zigzag, comme en salon pour garder du volume.
- Derrière l'oreille, le crâne apparaissait entre les côtés (vers l'avant) et la nuque : la séparation est étalée.
- La nuque, trop basse, était relevée de 50 mm sur Neutre : le trait de coupe remonte, le relèvement passe à 41 mm (35 pour
  le shag).
- « Le bijou suit la coupe refaite » a échoué deux fois (0,445 puis 0,465 pour un seuil de 0,5), côtés trop légers. Avec
  plus de cheveux près du lobe, il donne 0,575. Le critère n'a pas bougé.

## Limites

- Sur Aoi et Lani, au buste plus haut, le relèvement atteint 5 cm : la nuque y paraît moins longue.
- Quelques cheveux dépassent au sommet, vus de près.
- Les images n'ont été regardées que sur des têtes grises (Neutre et Aoi). Aucun essai sur téléphone.
- JS initial à 646 o du plafond : la prochaine coupe tient encore, un nouveau réglage d'interface non.

## Retour arrière

Retirer `atelier-wolf-cut` de `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et de l'option `onShoulders` d'`avatar-hair.ts`.
Les fichiers de la coupe sont locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs wolf-cut --install`, après la
vignette.
