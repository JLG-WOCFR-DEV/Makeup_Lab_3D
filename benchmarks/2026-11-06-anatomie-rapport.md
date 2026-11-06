# Recette anatomique et remise au vert des tests — 6 novembre 2026

La recette `tests/anatomy.test.ts` date du 28 octobre. Sa session s'est arrêtée avant d'écrire son rapport : le fichier `2026-10-28-anatomie-rapport.md` cité par le test n'a jamais existé, et cinq cas échouaient depuis. Ce rapport le remplace. Aucun seuil n'a été relâché, et aucun coefficient de forme, aucun masque ni aucun asset n'a changé.

## Paupières dans le globe : défaut de mesure

Trois cas signalaient une paupière enfoncée de plus de 0,5 mm aux formes extrêmes (Aoi −0,99 mm, Lani −0,585 mm). La peau et les yeux reçoivent pourtant le même champ de déformation, ce qui interdit tout croisement.

Un tir de rayons exact vers les triangles de l'œil, sur le neutre et sur `faceLength` +1, le confirme : tous les sommets échantillonnés restent à l'extérieur, et la marge ne bouge pas (Aoi P05 droite 1,257 → 1,257 mm, gauche 1,983 → 1,986 mm). La mesure approchée donnait −0,102 → −0,755 mm sur la même paupière droite.

Cause : la surface de l'œil était lue sur ses seuls sommets, dans des cases de 1,5°. Hors de la cornée, dense, la plupart des cases restaient vides et retombaient sur le rayon médian, lui-même tiré vers le haut par la cornée. La mesure échantillonne maintenant les triangles, avec un pas de 0,15 mm.

| Visage | P05 droite (mm) | P05 gauche (mm) | Pire extrême (mm) |
| --- | ---: | ---: | ---: |
| MakeupNeutral | 1,963 | 2,450 | 1,629 |
| Vivian | 1,975 | 2,431 | 1,686 |
| Aoi | 1,475 | 1,956 | 1,254 |
| Lani | 1,697 | 2,380 | 1,428 |
| Zuri | 2,312 | 2,826 | 1,896 |

Le seuil de −0,5 mm est inchangé. Contrôle de sensibilité : sur Aoi, des globes agrandis de 25 % font tomber les P05 à −1,527 et −0,927 mm, donc le test passerait au rouge.

Le minimum absolu reste légèrement négatif sur trois visages (jusqu'à −0,267 mm sur Lani). Le test ne le borne pas ; il porte sur quelques sommets isolés, à la lisière de la région.

## Lèvres de Zuri : mauvaise référence

Le centroïde des lèvres était comparé au milieu des yeux. Les préréglages MetaHuman ne sont pas symétriques : sur Zuri, à 67 mm d'écart pupillaire, la lèvre supérieure ressort à 2,4 mm de ce milieu, alors que le nez et le philtrum sont eux aussi décalés. Le test compare maintenant les lèvres à la pointe du nez, lue sur la géométrie seule. Une référence lue par `worldPoint` aurait suivi l'UV1 et n'aurait pas pu détecter un décalage de ce mapping. Le seuil de 0,03 écart pupillaire est inchangé.

## Plis de paupière de Lani : surface cachée comptée

La règle visait les plis visibles de la projection frontale, mais comptait aussi leur partie masquée. Sur Lani, 7,67 mm² de plis dont 2,26 mm² visibles. Le test lit maintenant `visibleMm2` : 0,33 % sur la paupière gauche, sous le seuil inchangé de 1 %.

## Autres tests corrigés

- `portrait-appearance` attendait v11 ; le défaut est `hair-shading-v12`.
- `brows` attendait cinq teintes de cheveux ; le blond beige de Sydney fait la sixième.
- `avatar-surface` cherchait un masque `long-side-waves-coverage.r8`. Cette coupe partage l'atlas de `long-straight` : le test dérive maintenant le masque de l'atlas du manifeste.
- `hair-library` utilise une fausse peau, que `hair-skull-fit-v1` ne peut pas lier. Le test neutralise cette seule adaptation, couverte par `avatar-surface`, et vérifie désormais `hairError`, qui absorbait l'erreur sur le chemin de chargement.

## Limites

- La recette couvre cinq des neuf visages : Aera, Asha, Ada et Tuya n'y sont pas.
- `tests/zz-probe-lips.test.ts` reste une sonde locale non versionnée de cette recette. Elle exige `PROBE_OUT`.
- Suite complète après correction, sérialisée (`--maxWorkers=1`), Mac chargé par d'autres sessions (charge moyenne 10 à 15) : 1 623 réussis sur 1 632, sans échec d'assertion. Les 9 échecs sont des délais de 5 s dépassés, et leur liste change d'un passage à l'autre. Sept portent sur `jewelry`, `jewelry-root-contact`, `jewelry-visible-contact` et `jewelry-hair-response`, deux sur l'étude locale `output/kit-study/kit-study.test.ts`, non versionnée, ramassée par Vitest. Relancés seuls avec `--testTimeout=60000` en diagnostic, ces cinq fichiers réussissent (308 tests). Hors charge, les plus longs tests de bijoux prennent 3,4 s, soit peu de marge. Le délai de la configuration n'a pas été augmenté.
- Ces mesures sont géométriques : elles ne qualifient ni le rendu ni la peinture réelle sur chaque visage, restés hors de cette recette.
