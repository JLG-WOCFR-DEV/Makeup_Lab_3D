# Styles de cils — 3 novembre 2026

`eyelash-styles-v1` ajoute six silhouettes au rendu `eyelash-fibres-v3`. Les réglages se trouvent dans **Le rendu → Cils**, sous les yeux, dans DialKit.

| Style | Silhouette supérieure |
| --- | --- |
| Naturels · Classiques | Proportions v3 conservées à 100 % |
| Naturels · Courts | Longueur et densité réduites |
| Naturels · Fournis | Plus de brins, courbure légèrement renforcée |
| Faux cils · Légers | Alternance de longueurs, frange aérée |
| Faux cils · Œil de biche | Allongement progressif et ouverture vers l’extérieur |
| Faux cils · Volume | Frange plus longue, épaisse et dense |

Les trois curseurs sont des multiplicateurs des proportions du style : longueur 60–150 %, épaisseur 60–160 %, densité 50–180 %. Le choix d’un style et « Proportions du style » remettent les trois valeurs à 100 %. Les styles modifient la frange supérieure ; les multiplicateurs s’appliquent aux deux franges. Aucun changement de transparence ne remplace la densité géométrique.

## Géométrie et état

- Les cartes Epic restent des guides immuables. Leurs buffers et matrices d’origine sont retenus en mémoire CPU par une WeakMap, sans nouvel asset ni téléchargement. Les brins sont reconstruits depuis cette source, jamais depuis une géométrie brossée ou déformée.
- Le nombre de fibres est déterministe par carte. Augmenter la densité conserve les premiers guides et ajoute des brins entre eux. La section reste triangulaire avec 18 segments et une pointe effilée. La géométrie précédente est libérée lors du remplacement ; les matériaux et leurs liens au maquillage sont conservés.
- Le profil Œil de biche utilise la position de la racine dans chaque œil. Les courbures et extensions s’annulent à la racine. Les paramètres de longueur et d’épaisseur gardent exactement les mêmes `makeupUV`. Les nouvelles fibres reçoivent une adresse issue de leur guide neutre, à l’intérieur des mêmes îlots historiques.
- `EyelashController` applique le profil facial puis rejoue le goupillon v1/v2, avec la lecture de matière courante. La morphologie des cils est distincte de celle du maillage de peau et partage ses repères neutres et centres oculaires. Avant la première déformation d’un visage déjà brossé, la géométrie est restaurée depuis la source avant de capturer les champs de forme. Cela évite de précalculer ces champs à chaque déplacement d’un curseur sur un visage neutre.
- Le picking reste celui des tubes réellement déformés, activé pour le mascara. Les espaces entre fibres restent traversables.

## Persistance et limites

Préférence validée et bornée sous `makeup-lab.eyelashes.v1`. Le look, ses champs, ses réserves, son historique et le format `.makeup` restent inchangés. Le choix suit l’utilisateur lorsqu’il change d’avatar ; il ne constitue pas une nouvelle étape du solveur de maquillage. L’étude enregistrée n’est pas écrite par les preuves.

Les faux cils sont des silhouettes procédurales, sans bande adhésive ni simulation de pose. Les dimensions sont des choix artistiques relatifs au visage, pas des mesures de produits commerciaux. Les styles prolongent les références photographiques consignées dans `EYELASH_DETAIL_MODEL.md`. Aucun objectif de FPS du studio complet n’est déduit des temps de reconstruction.

Qualification : `tests/eyelash-styles.test.ts`, `scripts/eyelash-styles-proof.tsx` et `benchmarks/2026-11-03-styles-cils-rapport.md`.

## Courbure — version 2, 3 novembre 2026

`eyelash-styles-v2` ajoute un quatrième curseur, **Courbure · %**, de 0 à 200 %. Zéro redresse chaque brin dans sa direction initiale, 100 % conserve la courbure du style et 200 % renforce sa flexion. Le choix d’un style et « Proportions du style » rétablissent les quatre valeurs à 100 %. Les préférences antérieures sans `curl` sont lues à 100 %, sous la même clé locale.

La flexion agit sur les 19 centres de section réellement rendus, après le profil du style et la longueur. Chaque direction est tournée par rapport à la première, puis intégrée avec sa longueur de segment initiale. La racine et les UV de mascara restent fixes ; la courbure n’allonge pas le cil. La géométrie corrigée `eyelash-fibres-v4` rassemble les deux côtés d’une rangée par tolérance sur V, au lieu de les séparer par arrondi. Le même regroupement corrige les guides de `brow-fibres-v2`.

La reconstruction conserve le rejeu du coiffage v3 et ses contacts asynchrones. Les comparaisons exactes attendent la fin de la lecture de matière et des contacts. Qualification : `tests/eyelash-curvature.test.ts`, `scripts/eyelash-curl-proof.tsx` et `benchmarks/2026-11-03-courbure-cils-rapport.md`.

## Haut et bas indépendants — version 3, 4 novembre 2026

`eyelash-styles-v3` sépare les proportions en `upper` et `lower`. Dans **Le rendu → Cils**, le style commun précède deux groupes : **Cils du haut** et **Cils du bas**, chacun avec longueur, épaisseur, densité et courbure. Les plages, pas et valeurs neutres restent identiques. Le choix d’un style et « Proportions du style » rétablissent les deux rangées à 100 %.

`eyelashSettings()` normalise les anciens champs plats en deux copies distinctes, sans réécrire la préférence à la lecture. Les valeurs propres à une rangée ont priorité sur les anciennes valeurs communes ; un champ absent retrouve sa valeur commune ou 100 %. Les valeurs non finies sont neutralisées et les valeurs hors plage sont bornées. Les écritures suivantes ne contiennent que `style`, `upper` et `lower`, sous la clé locale historique. `DEFAULT_EYELASHES` conserve les valeurs communes pour les anciens appelants ; le résultat normalisé est un `ResolvedEyelashSettings`.

Le constructeur choisit les proportions à partir de la rangée du guide source. Chaque rangée possède son chemin numérique : modifier l’autre ne change pas ses positions, normales ni UV, même si une densité différente décale ses indices. `geometry.userData.eyelashRows` conserve un octet par brin pour l’inspection anatomique ; la pointe courbée d’un cil supérieur peut redescendre sous sa racine, elle ne doit pas servir à reclasser la rangée.

Qualification : `tests/eyelash-rows.test.ts`, `scripts/eyelash-curl-proof.tsx?rows` et `benchmarks/2026-11-04-cils-haut-bas-rapport.md`. Look, projet, source Epic et solveurs de coiffage/contact restent inchangés.

## Styles indépendants — version 4, 4 novembre 2026

`eyelash-styles-v4` place également le style dans chaque rangée : `upper.style` et `lower.style`. Les deux groupes proposent les six styles. Changer un style conserve les quatre multiplicateurs de la rangée et tous les choix de l’autre. « Proportions du haut » et « Proportions du bas » remettent seulement la rangée ciblée à 100 %, en conservant son style.

Les coefficients historiques restent identiques. Pour la frange inférieure, longueur, épaisseur, densité, ouverture extérieure et alternance des longueurs s’appliquent à ses propres guides et rayons. Le supplément de courbure propre au style est dirigé vers le bas. La construction conserve les UV de maquillage neutres, les étiquettes anatomiques et les liaisons aux morphs du rig.

Un ancien `style` commun est interprété comme le style du haut ; le bas devient explicitement `natural`, puisque le style commun ne modifiait pas cette frange. Les curseurs communs ou déjà séparés sont conservés. Les 54 géométries v3 de contrôle (neuf visages × six styles avec proportions haut/bas distinctes) sont identiques au bit près après migration. Les nouvelles préférences gardent la même clé et ne contiennent plus de style commun.

La collection de faux cils applique son choix au haut et conserve le bas, avec un libellé explicite. Qualification : `tests/eyelash-row-styles.test.ts`, `scripts/eyelash-curl-proof.tsx?rowstyles` et `benchmarks/2026-11-04-styles-cils-haut-bas-rapport.md`.

## Couleurs indépendantes — 4 novembre 2026

`eyelash-color-v1` ajoute `upper.color` / `lower.color`, sans changer les coefficients de style v4. Les groupes comportent une palette et une nuance libre ; Couleur native retrouve la texture Epic. Changer le style ou rétablir les proportions conserve la couleur. Une couleur seule ne reconstruit pas la géométrie et reste sous la composition du mascara. Lire `EYELASH_COLOR_MODEL.md` et `benchmarks/2026-11-04-couleurs-cils-rapport.md`.

Le 5 novembre, `eyelash-color-v2` ajoute également une intensité 0–100 % propre à chaque rangée. Elle est conservée avec la nuance et reste indépendante des quatre proportions géométriques. Voir `benchmarks/2026-11-05-intensite-cils-rapport.md`.
