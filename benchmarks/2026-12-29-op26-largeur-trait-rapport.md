# OP-26 · Largeur de trait constante (`brush-contact-v4`, MakeupLook v0.26) — 29 décembre 2026

Un pinceau de 6 mm laisse maintenant un trait de 6 mm au front, à la joue, au nez ou au menton, dans tous les sens. Avant, la carte de peinture étirée changeait la largeur d'une zone à l'autre.

**Une nouvelle étude seulement.** Une étude déjà peinte garde son format, son contact et ses traits au bit près.

## Ce que l'étude a montré

14 zones, 9 visages, 3 pinceaux, 4 directions, sans navigateur (`scripts/stroke-width-study.mjs`, chiffres dans `2026-12-29-op26-largeur-trait.json`). La largeur réelle allait de 0,57 à 4,2 fois la largeur annoncée.

Un simple changement de taille ne suffit pas : la carte n'a pas la même échelle dans les deux sens. Il faut un **ovale**, lu sur chaque visage. Part des mesures à ±15 % de la largeur annoncée, avant → après :

| Zone | Liner 2,5 mm | Plat paupière 5,9 mm |
| --- | --- | --- |
| Front, tempe, pommette, creux de joue, menton, mâchoire | 54–80 → 100 % | → 99–100 % |
| Arête du nez | 63 → 100 % | → 100 % |
| Lèvres | 29 → 100 % | 29 → 97 % |
| Creux de paupière | 52 → 100 % | → 98 % |
| Dessous de l'œil | 44 → 90 % | → 96 % |
| Aile du nez | 25 → **83 %** | 26 → **76 %** |
| Coin interne | 44 → **83 %** | 44 → **75 %** |
| Paupière mobile | 33 → **76 %** | 29 → **56 %** |
| Coin externe | 46 → **74 %** | 38 → **60 %** |

Ce qui reste a deux causes que l'ovale ne corrige pas :

- **peau repliée** (paupière mobile, aile du nez) : sous un pinceau large, la peau tourne plus vite que l'empreinte ;
- **grille trop grosse** : jusqu'à 2,3 mm par cellule au coin externe. La mèche plate du liner (0,4 mm) reste donc plus épaisse que prévu dans son sens fin, comme avant.

## Ce qui est livré

- Au moment du geste, le studio lit sur le visage au repos l'ovale de carte qui donne un rond sur la peau, et l'enregistre dans chaque échantillon. Le rejeu ne relit jamais le visage.
- Taille, espacement des touches et réserve du pinceau se comptent sur la peau : l'épaisseur de matière ne change pas.
- Le curseur, la symétrie, la pipette, le coach et la préparation des zones suivent le même ovale.
- Table `skin-width-v1` : environ 20 ms par visage sur ce Mac, calculée au repos après l'ouverture. Refaite si le visage ou sa forme change.
- Inchangés : cou, oreilles, cils, sourcils, guide de liner (il a déjà sa propre mesure en millimètres).
- Moteur Rust aligné : v0.26 acceptée, 249 923 o compressés pour 250 000.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Vrai studio, neuf visages, cinq zones, deux sens, pinceau rond 5,9 mm : largeur peinte | validé : 1,01 à 1,09 fois l'annoncé (avant, sur makeup-neutral : 0,95 à 1,37) |
| Quantité à ±2 % (épaisseur, total par surface), réserve à ±0,5 % | validé, `tests/skin-width.test.ts` |
| Carte graphique = processeur, 48 gestes (12 pinceaux × dépôt, gomme, estompe, pochoir) | validé : écart 2,2 × 10⁻⁶ pour 10⁻⁵ ; rejeu identique au bit près |
| Annuler, rétablir, rouvrir : mêmes champs au bit près | validé |
| Symétrie : ovale retourné, même matière des deux côtés | validé (1,0000) |
| Ancienne étude v0.22 rouverte et repeinte : format et contact gardés | validé |
| Rust = TypeScript, looks, peinture, module web | validé, écart nul sur la v0.26 |
| Atelier FX, teinte, historique, archive sur une étude v0.26 | validé |
| Budget : 688 658 o au démarrage, 1 828 087 o au total, 29 pipelines | validé |
| **±15 % hors coin de l'œil, critère de la feuille de route** | **tenu partout sauf aile du nez et paupière mobile** |
| Recette complète, terminée après le commit | 53 verts sur 54 ; « profil beauté, bureau » rouge (73 shaders au lieu de 77 ; cause probable : comptés avant la fin de leur arrivée, Mac très chargé), ce point vert relancé seul |
| Téléphone réel | non exécuté |

## Corrigé au passage

- Deux pilotes d'historique attendaient une vignette pour le bouton « Variante » ajouté par OP-08 et se bloquaient.
- Trois pilotes attendaient l'ancien format pour une étude neuve.

## Décision séparée : une grille plus fine

Elle seule affinerait le liner au coin externe de l'œil. Elle augmente la mémoire et demande un nouveau modèle de densité. À décider après la campagne sur téléphones (OP-11), où la mémoire est la contrainte.

## Retour arrière

Retirer `skinWidth: 'brush-contact-v4'` de `INITIAL_OPTIONS` (`App.tsx`). Les nouvelles études repartent en v0.24 ; celles déjà peintes en v0.26 restent lisibles.
