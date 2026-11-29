# Calcul des contours à 1024²

Le champ de distance conserve la distance carrée signée dans un seul tableau. Le calcul de la racine carrée visite seulement les texels effectivement atteints par une frontière. La première vague de dilatation est repérée lors de la recherche des frontières et chaque vague conserve uniquement ses propres valeurs temporaires. L’ordre de départage gauche, droite, haut, bas reste celui des études historiques.

Les tests de comparaison des champs de limite et d’usage couvrent désormais les quatre générations de masques. Le contrôle de types et les 11 tests de contours passent. Le banc à 1024² compare aussi les 1 048 576 texels du champ « Toutes les zones » à chaque passage, bit pour bit.

## Temps de calcul

Médianes en millisecondes sur le même Mac, dans le même processus Node. Pour chaque masque, les trois versions alternent de position pendant trente tours, dont six d’échauffement. Les masques sont préparés avant le chronométrage. La référence historique précède le commit du lot 1 et la colonne v34 mesure le code publié avant ce changement.

| Masque | Historique | v34 | v35 | Gain sur l’historique |
| --- | ---: | ---: | ---: | ---: |
| p0 | 96,67 | 7,88 | 4,78 | ×20,2 |
| v2 | 38,44 | 11,25 | 7,42 | ×5,18 |
| v4 | 44,42 | 13,52 | 9,71 | ×4,57 |
| v8 | 40,86 | 15,12 | 10,80 | ×3,78 |
| v8, répétition | 34,52 | 13,02 | 9,09 | ×3,80 |

Le premier calcul v8 prend environ 29 à 30 % de temps en moins qu’en v34. Le seuil demandé de ×4 sur ce masque reste ouvert. Les chiffres concernent le champ simple avant la conversion RG16F. Ce banc ne mesure ni le cache de produits ni la latence d’un changement de produit dans le navigateur.

## Publication

La version 35 est en ligne sur le [studio public](https://makeup-lab-3d.jewoc.chatgpt.site). Les 709 routes antérieures répondent. Les 260 fichiers embarqués ont été comparés par empreinte, les 449 objets R2 par leurs en-têtes, et deux objets R2 ont aussi été téléchargés et comparés par empreinte. Le tutoriel, le chargement d’un look de 156 gestes, les trois options de rendu et l’essayage photo avec correction de lumière réversible passent dans Chromium WebGPU. Aucune erreur applicative relevée.
