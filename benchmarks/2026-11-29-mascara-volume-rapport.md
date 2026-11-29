# Mascara — volume du film sur les brins

Le modèle de rendu `mascara-film-volume-v1` élargit la section du cil en fonction du pigment du calque. Il s’applique aux calques de cils visibles portant au moins un dépôt profilé de MakeupLook v0.22. Si plusieurs gestes alimentent ce calque, leur pigment s’additionne dans le champ du calque. Une étude plus ancienne conserve le rayon historique. Aucune extension de fichier ni texture supplémentaire.

Le gain de rayon vaut 1,2 fois la couverture du film, calculée à partir du pigment (extinction 32) et de l’opacité du calque. Il s’annule sur les deux premières sections ancrées à la paupière. Le solveur de contacts reçoit les rayons enrobés. La reconstruction redimensionne chaque section autour de son axe résolu et repart de la géométrie de base à chaque lecture. Ces coefficients expriment un choix de rendu, sans étalonnage physique.

## Comparaison sur un geste enregistré

Le banc accepte `LOOK_FILE`. Il charge exactement le même journal dans chaque variante, attend le calcul de la matière et des contacts, puis fige la pose. Le journal de référence est le look Clean girl v0.22 produit par la campagne du 28 novembre.

Dans le gros plan Yeux sur WebGPU, la double capture de référence est identique sur 495 444 pixels. Avec le volume, 2 985 pixels changent d’au moins 8 niveaux sur un canal. En luminance, 2 885 pixels s’assombrissent de plus de 5 niveaux et 129 s’éclaircissent d’autant. Le recadrage du même œil montre l’épaississement du trait supérieur et des brins. En vue de face, 418 pixels changent d’au moins 8 niveaux. Les champs de maquillage, la teinte du produit et l’éclairage sont communs aux deux rendus.

Les PNG, le recadrage et le décompte par vue se trouvent dans `output/2026-11-29-mascara/pixels/`.

En gros plan, le même seuil de 8 niveaux donne 2 986 pixels modifiés sur CPU avec WebGPU et 2 978 sur WebGL2. La double lecture de la référence de chaque moteur donne zéro. Le journal historique v0.21 conserve un écart maximal de 1/255 dans les deux vues, du même ordre que sa double capture de référence.

La version publique 32 réunit ce rendu et la migration des préférences (source Sites `30d8df5ec7c98c121d021005c208f102360be325`, déploiement `appgdep_6b0c2147d3bc81918194762f73fa9c11`). Les 651 routes antérieures répondent, dont 202 ressources embarquées identiques par SHA-256 et 449 routes R2. Le tutoriel, la galerie, les trois options de rendu et le recalcul réversible de l’essayage photo passent sur le Site public.

La revue indépendante d’Astra a relevé que les bornes de sélection des brins étaient calculées avant leur épaississement. Le correctif inclut désormais les sommets épaissis, à leur précision Float32 de rendu, dans la boîte et la sphère du maillage. Un test construit un cil à quatre sections et vérifie que les bornes contiennent chaque sommet après application et après rejeu. Les cinq tests du profil et le contrôle TypeScript passent.
