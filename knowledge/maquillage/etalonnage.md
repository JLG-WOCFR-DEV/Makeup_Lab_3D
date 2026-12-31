# Étalonnage des teintes par carnation

Chaque teinte du catalogue a été posée seule dans le studio, sur sa zone de recette, avec les réglages des recettes (`calibration-recettes.json`). L'effet est mesuré au rendu (capture WebGPU, ambiance par défaut) par rapport à la peau nue, aux mêmes sites :
- ΔL\* : écart de clarté CIELAB ; positif veut dire plus clair que la peau.
- C\* : saturation après pose, avec entre parenthèses celle de la peau nue.

Commande : `node scripts/makeup-color-rules.mjs --calibration <report…>`. Date : 23 novembre 2026, recettes draft10.

## Carnations des neuf visages

Clarté L\* de la pommette nue au rendu :

| Carnation | Visages (L\*) |
| --- | --- |
| claire (≥ 50) | Aera 66, Vivian 61, Aoi 57 |
| moyenne (38–50) | Tuya 47, Neutre 45, Lani 42 |
| foncée (28–38) | Ada 34, Asha 31 |
| très foncée (< 28) | Zuri 23 |

## Effet de chaque teinte (ΔL\* / C\*)

Fonds de teint (mesurés sur la pommette et le creux de la joue), fards (paupière fermée, au tiers externe du pli et au-dessus), contour et bronzer (creux de la joue) :

| Produit | Vivian | Neutre | Asha | Zuri |
| --- | --- | --- | --- | --- |
| fond-teint-clair | +0,8 / 31,6 (32) | +2,7 / 31,4 (32,6) | +4,8 / 29,6 (31) | +6,5 / 22,9 (21,9) |
| fond-teint-dore | +0,2 / 32,1 | +1,5 / 32,6 | +3,0 / 31,3 | +4,4 / 23,8 |
| fond-teint-olive | 0 / 31,8 | +1,1 / 31,9 | +2,1 / 30,3 | +3,9 / 22,3 |
| fond-teint-caramel | −0,2 / 32,2 | +0,4 / 33,1 | +1,6 / 31,9 | +2,7 / 24,2 |
| fond-teint-cacao | −0,7 / 32 | −0,6 / 32,8 | +0,1 / 31,4 | +0,7 / 22,9 |
| fond-teint-espresso | −0,9 / 31,9 | −1,1 / 32,5 | −0,6 / 31 | −0,4 / 22,2 |
| fard-ivoire | – | +13,3 / 23,2 (30,2) | +17,6 / 20,7 (27,1) | +17,8 / 18 (20,7) |
| fard-beige-rose | +1,1 / 29,3 (30) | +5,5 / 27,7 | +7,6 / 25,1 | +9,0 / 21,0 |
| fard-or-rose | +0,5 / 30,5 | +5,3 / 30,6 | +7,3 / 28,8 | +8,7 / 25,3 |
| fard-caramel | −0,1 / 30,8 | +3,3 / 31,8 | +4,8 / 30 | +6,5 / 25,5 |
| fard-taupe | −1,3 / 28,9 | +0,9 / 27,5 | +2,4 / 24,7 | +3,4 / 19,7 |
| fard-bronze | −1,3 / 31 | +0,5 / 32,4 | +2,5 / 31,2 | +4,0 / 26,3 |
| fard-cuivre | – | +1,4 / 34,9 | +3,9 / 34,3 | +6,0 / 30,5 |
| fard-chocolat | – | −2,0 / 30,4 | −0,8 / 27,9 | +0,4 / 22,3 |
| fard-prune | – | −2,0 / 28,8 | −1,2 / 25,8 | −0,3 / 20,7 |
| contour-creme-froid | −0,7 / 32,3 (32,5) | −0,3 / 32,1 (32,3) | +0,2 / 31,3 (31,7) | +0,7 / 20,6 (20,3) |
| contour-poudre-froid | −0,5 / 32,3 | −0,2 / 32 | +0,3 / 31,3 | +0,6 / 20,4 |
| bronzer-creme-chaud | −0,9 / 33,2 | −0,2 / 33,6 | +1,7 / 34,2 | +2,9 / 24,9 |
| bronzer-poudre-terre | −0,2 / 32,7 | 0 / 32,5 | +0,7 / 32,2 | +1,2 / 21,6 |

## Ce qu'on en tire

- **Le même produit éclaircit d'autant plus que la peau est foncée.** Un fard est assombrissant sur Vivian, neutre sur Neutre et éclaircissant sur Zuri. Il faut donc choisir les teintes par carnation, pas une fois pour toutes. C'est la table `carnations` de `look-templates.json`.
- **Une poudre claire et peu saturée grisaille.** C'est le cas du beige rosé, de l'ivoire et du taupe sur Asha et Zuri. Le cuivre éclaircit aussi, mais reste saturé : il fait un éclat chaud, pas un voile cendré.
- **Seuls le chocolat et la prune restent au moins aussi foncés que la peau sur les trois carnations mesurées.** Ce sont les seules transitions sûres sur peau foncée.
- **Sur une peau très foncée, seul l'espresso ombre encore le creux** (31 décembre). Mesuré œil ouvert sur le fondu du guide : Zuri chocolat +1,0, prune +0,1, `fard-espresso` −4,8 L\*. Chocolat ailleurs : Ada −2,5, Asha −4,1, Neutre −5,6, Tuya −6,1, Vivian −11,8. Contrôle : `scripts/crease-shade-drive.mjs`.
- **Fond de teint :** dore ou caramel pour une peau moyenne ; cacao pour une peau foncée (Asha +0,1) ; espresso pour une peau très foncée (Zuri −0,4). Sur une peau claire, l'écart reste sous 1 L\* quelle que soit la teinte.
- **Contour :** les contours froids du catalogue n'assombrissent presque rien, et éclaircissent même Zuri. `contour-creme-espresso` a été ajouté au catalogue pour les peaux foncées. Le contour reste discret, même sur peau claire.
