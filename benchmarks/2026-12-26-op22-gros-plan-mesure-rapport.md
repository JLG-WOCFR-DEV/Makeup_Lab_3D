# OP-22 · Peau en gros plan, première mesure (26 décembre 2026)

Trois réglages existent depuis le lot 33, éteints par défaut : **plis des lèvres**, **brillance de la zone T**, **ombre des cils**. Je mesure leur coût et leur effet avant de proposer d'en activer un. Rien n'est changé dans l'app. Aucune image n'a été regardée.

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
| Coût en gros plan 1080p (au plus 0,8 ms) | **non qualifié** : charge du Mac jamais sous 3 en 40 minutes d'attente |
| Avis sur l'image | non exécuté : le tien |

**Coût, à titre indicatif** (charge 4,2 à 6,3, trois réglages ensemble) : cinq mesures sur six entre −0,5 et 0 ms ; la sixième, vue des yeux, à +6,4 ms, dans une série où l'image seule avait déjà ralenti de 17,8 à 20,6 ms. Allumer un réglage ne change qu'un nombre lu par le même shader : le même calcul tourne déjà, éteint ou non. Je m'attends donc à un coût nul, mais cela reste à mesurer sur un Mac calme : `PART=cost node scripts/skin-closeup-drive.mjs`.

## Une matière à la fois (Neutre, lumière douce)

| Matière | Effet total du réglage | Attendu |
|---|---|---|
| Plis, lèvres nues → rouge | +14 % | oui : le mat marque les plis |
| Plis, lèvres nues → gloss | −76 % | oui : le gloss les lisse |
| Zone T, peau nue → une couche de poudre libre | **−4 %** | **non : la poudre devrait éteindre la brillance** |
| Zone T, peau nue → six couches | −27 % | non |

**Défaut trouvé** : le rapport du lot 33 annonce une peau qui se matifie sous la poudre. Avec une couche normale, on ne le verra pas. Le corriger demande un nouveau modèle (`skin-sebum-v2`), sans toucher à l'ancien.

## Proposition

1. **Plis des lèvres** et **ombre des cils** : à te montrer en premier. Ils font ce qui est annoncé.
2. **Zone T** : ne pas l'activer telle quelle. Corriger d'abord la réponse à la poudre.

À regarder dans l'app : étape Rendu, réglages avancés, groupes « Peau » et « Yeux ».

## Retour arrière

Retirer `scripts/skin-closeup-drive.mjs`. Aucun fichier de l'app n'a changé.
