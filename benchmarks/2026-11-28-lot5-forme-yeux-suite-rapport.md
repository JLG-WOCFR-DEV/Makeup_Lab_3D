# Lot 5 — Forme des yeux, suite : Latte, Douyin et un second visage au pli couvert — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 4. Le rapport `2026-11-28-lot5-forme-yeux-rapport.md` n'avait adapté que le creux du soft glam, rendu sur Aoi seul. Avant toute modification, j'ai relu `knowledge/maquillage/lecons.md` (« une adaptation ne s'étend à un style qu'après son rendu sur un pli couvert ») et lancé `tests/makeup-rules.test.ts`.

## Ce que le classement permet

`eyeShapes.faces` ne distingue que « pli couvert » (Aoi, Aera, Tuya, Lani) et « dégagée ». Il n'existe aucune mesure des yeux tombants, ronds, rapprochés ou écartés (R16 à R20 de `yeux.md`) : ces formes ne sont ni classées ni adaptées. Il faudrait d'abord étendre `scripts/eye-shape-drive.mjs` (inclinaison de l'axe des coins, rapport hauteur/largeur de l'ouverture, écart intercanthal), puis valider le seuil sur des visages hors des neuf actuels.

## Essai par rendu

`look-templates-drive.mjs`, harness figé de ce jour (`output/lot5-mascara/harness`, servi par Portly sur 5412), WebGPU. Chaque cas est rendu deux fois : avec `EYE_SHAPE=degagee` (zones d'origine) et avec l'adaptation. Recette candidate : `output/lot5-forme-yeux2/candidat.json`, soit draft16 plus `paupiere_raccord` (Latte) et `dy_pli` (Douyin). `makeup-color-rules.mjs` est lancé sur chaque série.

| Style / visage | Mesure | Sans | Avec |
| --- | --- | --- | --- |
| Douyin / Aoi | assombrissement racine → sourcil | 18,9 / 15,5 / 8,7 / 2,0 / −0,4 / −0,7 | 17,3 / 16,0 / 10,2 / 2,6 / −0,4 / −0,7 |
| Douyin / Aoi | transition L\* (nu 53,0) | 52,3 | 52,0 |
| Douyin / Aoi | ΔE99 œil ouvert, bords durs | 20,9 ; 3,2 % | 21,4 ; 3,2 % |
| Latte / Aoi | transition L\* (nu 53,0) | 53,1 | 53,1 |
| Soft glam / Aera | assombrissement racine → sourcil | 2,5 / 3,1 / 3,8 / 3,0 / 1,4 / 0,4 | 2,9 / 2,9 / 3,2 / 2,8 / 1,9 / 0,7 |
| Soft glam / Aera | bords durs œil ouvert / fermé | 8,1 % / 5,0 % | 27,6 % / 24,0 % |

- **Douyin** : le prune monte un peu plus haut au-dessus du repli (profils 2 et 3), sans perte au ras des cils au-delà du bruit, avec la même netteté. Les images œil ouvert (`output/lot5-forme-yeux2/{sans,avec}/douyin-aoi-yeux-open.png`) diffèrent au plus de 13/255. **Adapté.**
- **Latte** : aucune différence mesurable. Le Latte n'a presque pas de transition au pli (L\* 53,0 → 53,1) : il n'y a rien à remonter. **Non adapté.**
- **Soft glam sur Aera** (adaptation draft16 déjà active) : la transition remonte comme sur Aoi. Le saut des « bords durs » de 8 % à 27 % **ne vient pas du creux**. Les 3 206 pixels qui changent de plus de 8/255 entre les deux captures se trouvent au ras des cils et aux ailes du liner (lignes 2 et 3 sur 8, coins externes), presque rien dans la bande du creux (377). Les deux runs ne sont pas identiques au pixel : les échantillons suivent l'horloge réelle du pilote, et le liner graphique n'est pas exclu du cadrage Yeux du soft glam. Les deux images sont visuellement équivalentes. L'adaptation reste active pour Aera. Le seuil de 8 % est déjà franchi sans adaptation (8,1 %).
- **Old Hollywood** : non rendu. Son creux (`creux_paupiere`) est partagé avec le smoky, dont l'adaptation diluait le brun. L'adapter seul demanderait une zone propre.

## Fait

- Recettes **draft17** : `eyeShapes.adjust["pli-couvert"].lift.zones` = `sg_creux`, `sg_creux_haut`, `sg_creux_bas`, `dy_pli`, avec la note mise à jour. Aucun autre chemin ne change.
- `lecons.md` : leçon « le Douyin suit, le Latte n'a rien à remonter », avec la mise en garde sur le bruit entre deux runs.
- `tests/eye-shape-adapt.test.ts` (aucun point au-dessus du plafond ni dans un sourcil, `dy_pli` compris), `makeup-rules` et `carnation-advice` : 17/17.

## Laissé ouvert

- Tuya et Lani ne sont pas rendus. Le Douyin n'est rendu que sur Aoi.
- Yeux tombants, ronds, rapprochés, écartés : aucun classement (voir plus haut).
- Le pilote n'est pas déterministe au pixel. Une comparaison fine d'adaptation demanderait des échantillons à horloge simulée, ou plusieurs runs par cas pour estimer le bruit.
- Les exemples rejouables (`?example=`) restent enregistrés sur Neutre, sans adaptation.
- Charge du Mac pendant les rendus : 10 à 17.
