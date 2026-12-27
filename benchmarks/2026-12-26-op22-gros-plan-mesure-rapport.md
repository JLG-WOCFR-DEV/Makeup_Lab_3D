# OP-22 · Peau en gros plan, mesure et poudre (26 décembre 2026)

Trois réglages existent depuis le lot 33, éteints par défaut : **plis des lèvres**, **brillance de la zone T**, **ombre des cils**. Je mesure leur coût et leur effet avant de proposer d'en activer un. Un défaut trouvé en route est corrigé (`skin-sebum-v2`). Les trois restent éteints. Aucune image n'a été regardée.

Contrôle : `scripts/skin-closeup-drive.mjs` (`PART=effect`, `looks`, `cost`).

## Effet : neuf visages, trois lumières

Écart moyen des pixels changés, en niveaux sur 255, puis le plus haut (95e centile).

| Réglage | Écart moyen | Écart haut | Lecture |
|---|---|---|---|
| Plis des lèvres | 3,3 à 6,0 | 10 à 22 | Relief fin, sans éclaircir ni assombrir la bouche |
| Zone T | 1,7 à 9,8 | 4 à 51 | Reflets plus vifs. Presque rien en lumière rasante, fort au flash |
| Ombre des cils | 2,9 à 10,0 | 5 à 17 | Assombrit la paupière. Deux fois plus marqué sur les peaux claires |

| Contrôle | État |
|---|---|
| Réglage éteint : image d'origine au bit près, 27 cas par réglage | validé, écart 0 |
| Aucun shader créé en allumant ou en éteignant | validé |
| Coût en gros plan 1080p (au plus 0,8 ms) | **validé** le 27 décembre : écart de −0,11 à −0,01 ms, deux séries, charge de 2,0 à 3,2 |
| Avis sur l'image | non exécuté : le tien |

**Coût** : la mesure alterne maintenant éteint, allumé, éteint ; le second « éteint » sert de témoin et donne le bruit.

| Série, les trois réglages ensemble | Lèvres | Face | Yeux | Bruit du témoin |
|---|---|---|---|---|
| **Charge 2,0 → 2,3 (qualifiée)** | −0,01 ms | −0,02 ms | −0,01 ms | 0,02 à 0,15 ms |
| **Charge 2,2 → 3,2 (qualifiée)** | −0,03 ms | −0,11 ms | −0,09 ms | 0,13 à 0,15 ms |
| Charge 6,6 → 5,6 | −0,01 ms | −0,07 ms | −0,01 ms | 0,02 à 0,07 ms |
| Charge 7,6 → 5,5 | −0,51 ms | +0,03 ms | −0,43 ms | 0,66 à 5,18 ms |
| Charge 18 → 20 | +0,01 ms | −0,19 ms | +0,89 ms | 0,14 à 1,66 ms |

Avant ce témoin, la seule série commencée sous 4 (charge 2,4) donnait 0, **+1,1** et −0,1 ms : la vue de face y dépassait la limite, sans moyen de savoir si c'était du bruit. Aucune série suivante ne le retrouve, dont les deux qualifiées. Un coût nul est attendu, car le même shader tourne, réglage allumé ou non. Pour refaire la mesure : `PART=cost node scripts/skin-closeup-drive.mjs`, charge sous 4.

## Une matière à la fois (Neutre, lumière douce)

| Matière | Effet total du réglage | Attendu |
|---|---|---|
| Plis, lèvres nues → rouge | +14 % | oui : le mat marque les plis |
| Plis, lèvres nues → gloss | −76 % | oui : le gloss les lisse |
| Zone T, peau nue → une couche de poudre libre | **−4 %** | **non : la poudre devrait éteindre la brillance** |
| Zone T, peau nue → six couches | −27 % | non |

**Défaut trouvé** : le rapport du lot 33 annonçait une peau qui se matifie sous la poudre. La v1 jugeait la poudre à sa couleur ; une poudre transparente n'en a presque pas.

## Correction : `skin-sebum-v2`

Même brillance, mais éteinte par la présence de poudre. La v1 reste dans le code, inchangée ; une préférence déjà enregistrée la garde. Allumer le réglage choisit la v2.

| Brillance restante | v1 | v2 |
|---|---|---|
| Une couche de poudre libre, Neutre | 96 % | **20 %** |
| Une couche, Zuri | 96 % | **22 %** |
| Six couches, Neutre | 73 % | 1 % |

| Contrôle | État |
|---|---|
| Sans poudre, v2 identique à v1 | validé |
| Même résultat sur le repli processeur (`?paint=cpu`) | validé |
| Tests, budget, démarrage, réglages, paupières, regard (16 contrôles de la recette) | validé |
| Recette complète | non exécuté |

**Limite** : toute poudre compte, même colorée. Un voile de blush sur le nez l'éteint aussi.

## À décider

Lesquels des trois allumer par défaut, après les avoir regardés : étape Rendu, mode Avancé, groupes « Peau » et « Yeux ».

## Retour arrière

Dans `RenderDials.tsx`, remettre `SKIN_SEBUM.model` à la place de `SKIN_SEBUM_V2.model` : le réglage revient à la v1.
