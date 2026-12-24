# Shag (24 décembre 2026)

Demande : « dessine le shag ». Coupe n° 10 du catalogue. Elle s'appelle « Shag à frange rideau » dans la galerie, groupe
Mi-longs (`atelier-shag`, modèle `atelier-shag-v1`).

## Ce qui est dessiné

- 19795 mèches. Étages très marqués : environ 15 cm au sommet, 20 cm sur les côtés, puis jusqu'aux épaules.
- Frange ouverte au milieu, qui file vers les tempes et se fond dans les côtés ; elle laisse les yeux dégagés.
- Pointes effilées qui rebiquent un peu, ondulations souples, volume au sommet, oreilles couvertes.
- Même générateur que les carrés (`falls.mjs`), avec quatre options nouvelles et facultatives : étages, frange ouverte,
  jonction de la raie couverte, côtés vers l'avant. Les cinq carrés et le lob restent identiques à l'octet.
- Les pointes se posent sur les épaules avec `hair-shoulder-fit-v1`, sans changement de ce modèle.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Racines, peau, yeux, longueurs, étages, coudes (`tests/hair-groom.test.ts`) | validé |
| Neuf visages, avec et sans t-shirt | validé : aucun point sous la peau, aucun recul de la chevelure |
| Même mesure plus fine sur Aoi et Neutre (plus de 6 000 points), avant l'ajout des cheveux de la jonction | validé : aucun point sous la peau |
| Mouvement, boucles d'oreilles, pinceau, galerie, rechargement | validé |
| Application réelle sur Neutre, Aoi et Asha | validé : aucune erreur |
| Suite rapide | validé : 1 905 tests passés, 1 ignoré |
| `tsc`, `oxlint` | validé |
| Budget | JS initial 799 335 / 800 000 o, total 1 756 083 / 1 940 000 o, 42 pipelines sur 42 |

- Une première version laissait un vide devant l'oreille : deux contrôles de bijoux échouaient. La coupe a été corrigée, les
  critères n'ont pas bougé.
- Le contrôle des boucles exige aussi qu'un pixel change quand les mèches s'écartent. Il ne regardait que de profil, où
  les côtés du shag cachent toute la créole : 0 pixel sur la version finale, alors que les 576 points pris dans le métal en
  sortent tous. Le pilote ajoute la vue de face ; le seuil est inchangé (shag 11, lob 133, carré droit 2 165).
- Relancé au passage sur la queue de cheval, ce contrôle échoue : aucun cheveu n'y passe près des boucles (0 point dans le
  métal), donc rien ne peut s'écarter. Le critère ne convient pas à cette coupe ; il n'a pas été modifié.
- Le contrôle « carré court identique au pixel après la coupe » a échoué une fois (18 valeurs différentes). Les quatre
  répétitions suivantes du shag, puis la version finale, donnent 0. Cause non trouvée ; à surveiller.

## Limites

- Sur Aoi, au buste plus haut, le relèvement atteint son maximum de 5 cm : la coupe y est plus courte près du cou.
- Quelques cheveux dépassent en boucle au sommet, vus de profil.
- Les images n'ont été regardées que sur des têtes grises (Neutre et Aoi). Aucun essai sur téléphone.

## Retour arrière

Retirer `atelier-shag` de `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et de l'option `onShoulders` d'`avatar-hair.ts`. Les
fichiers de la coupe sont locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs shag --install`, après la vignette.
