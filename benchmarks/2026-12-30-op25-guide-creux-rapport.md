# OP-25 · guide du creux de paupière (`crease-guide-v1`)

30 décembre 2026. Le fondu du creux, sur le même principe que les guides de liner et des lèvres. En ligne (`1798630968-4ee1`).

## Ce qui est livré

- Étape Yeux, bouton « Guide du creux » (aussi dans ⌘K). Quatre points par œil : début, hauteur, largeur, étirement. Les deux yeux suivent le même réglage. Aperçu en pointillés ; rien n'est posé avant « Tracer ».
- Quatre formes : Classique, Pli couvert (plus haut, proposé d'office aux visages à pli couvert), Étiré (vers la tempe), Voile (large et léger). Cinq curseurs, dont l'intensité. Trois fards mats ; le taupe n'est pas proposé aux peaux foncées, qu'il grise.
- Un bouton ferme et rouvre les yeux pour juger le fondu.
- Huit passes fines, en va-et-vient. Le coin externe en reçoit plus que le coin interne. « Retracer » remplace le fondu précédent ; un tracé = un seul Annuler.
- Gestes ordinaires : ni format, ni solveur, ni shader changés. Préférence `makeup-lab.crease-guide.v1`, hors look et hors projet.

## Le fondu part du vrai repli

Sur les neuf visages, la peau sort du repli **7 à 10 mm plus bas** que la ligne « creux » du visage canonique. Le guide mesure donc le repli de chaque œil, ouvert : c'est le point où la peau cesse de pendre. Au-dessus, tout reste visible œil ouvert.

Les bandes « creux » de « Mon profil beauté » suivaient encore la ligne canonique. Elles ont été replacées sur le vrai repli dans le lot suivant ([rapport](2026-12-26-op31-profil-beaute-rapport.md)).

## Ce que les mesures ont fait corriger

| Défaut | Cause | Correction |
|---|---|---|
| Fond du pli taché sur 5 à 7 mm, bord du haut pas atteint | Autour du repli, le dépliage de la peau s'étire jusqu'à dix fois en 3 mm | Largeur tenue en mm sur la peau (option `onSkin` de `traceGuide()`), puis chaque passe est centrée et dimensionnée entre les deux bords annoncés |
| Un œil plus chargé que l'autre (0,78 à 1,18) | Une passe pose toujours la même épaisseur : seule sa taille change la quantité de matière, et chaque œil recevait la sienne | Une taille commune, corrigée par œil selon la matière prévue en travers du fondu |
| Coin interne trop pâle avec « Étiré » (0,31 du milieu) | Trois passes en dedans contre six au dehors | Cinq contre huit |
| Curseur « Début » sans effet entre 0 et 10 % | Le coin interne n'a pas de repli | Il commence à 10 % |

La correction par œil n'applique que la moitié de l'écart calculé (racine carrée) : le calcul simplifie l'empreinte, et l'appliquer en entier inversait l'écart sur Aera et Lani. C'est un réglage trouvé par la mesure, pas une loi.

## Ralentissement trouvé au passage

Chaque début de geste, à la main comme guidé, refaisait la table de largeur de peau d'OP-26 : 18 ms environ. `setAlarMapping()` annonçait un changement même quand rien ne changeait. Il ne l'annonce plus que pour une vraie différence (`tests/alar-mapping.test.ts`). Le tracé du creux est passé de 540 à 160 ms environ.

## Contrôles

Moteur : `scripts/crease-guide-drive.mjs`. Interface : `scripts/crease-guide-ui-drive.mjs` (`PROFILE=mobile`). Forme : `tests/crease-guide.test.ts`.

| Contrôle, neuf visages et quatre formes | Résultat |
|---|---|
| Dépôt hors des paupières et de la tempe | validé : 0 cellule |
| Peau nue sous le sourcil | validé : 1,7 mm au moins (1 exigé) |
| Matière hors des pointillés | validé : 0 % (3 % permis) |
| Visible yeux ouverts | validé : 100 % (90 % exigé) |
| Bord du haut contre celui d'une seule passe | validé : 1,14 à 1,55 fois plus doux |
| Continuité, le plus pâle rapporté au milieu | validé : 0,65 au moins (0,4 exigé) |
| Œil droit contre œil gauche, matière | validé : 0,91 à 1,09 (0,88 à 1,12 permis) |
| Aperçu, yeux ouverts puis fermés | validé : aucun point perdu |
| Un appui, une annulation, un retour exact | validé, 36 fois sur 36 |
| Durée du tracé | validé : 0,10 à 0,24 s (0,5 exigé) |
| Repli CPU, Neutre et Zuri | validé pour le dépôt ; durée non exigée |
| Interface au bureau et sur mobile simulé | validé : 26 et 21 contrôles |
| Mesure de durée à charge normale (moins de 4) | **non exécuté** |
| Téléphone réel, lecteur d'écran réel | **non exécuté** |
| Avis d'une personne | **non exécuté** |

La mesure elle-même a changé en cours de route, sans toucher aux seuils : elle lisait la seule ligne du milieu, avec une moyenne de cinq cellules en travers du fondu. Au bord du repli, deux cellules font déjà 2 mm. Elle lit maintenant toute la largeur, moyennée le long du fondu.

## Limites

- Les deux yeux se règlent ensemble.
- Écart de couleur encore mesurable entre les deux yeux à intensité 0,6 : 0,6 à 1,8 ΔE selon le visage.
- Sur Zuri, le chocolat éclaircit un peu l'orbite au lieu de la foncer. Corrigé le 31 décembre par un fard espresso ([rapport](2026-12-31-op25-points-teinte-rapport.md)).
- Le blush a suivi : [rapport](2026-12-30-op25-guide-blush-rapport.md).

## Contrôles généraux

- Le lot a été reposé sur `main` (`9385ea6`), puis les contrôles marqués ◆ refaits.
- Types, lint, format ◆ : validés. Budget ◆ : 693 694 o au démarrage et 1 851 435 o au total, 29 pipelines au chargement, dans les limites.
- Guides de liner et des lèvres, interface au bureau ◆ : validés, 19 et 21 contrôles. Lèvres sur mobile simulé et dépôts des deux guides : validés.
- Largeur de trait, symétrie et zones, reprendre en un geste : validés (largeur de trait ◆, sauf les visages).
- Tests unitaires, rapides et lents ◆ : validés ; quatre fichiers, trop lents sur un Mac chargé, ont été repris avec des délais longs.
- Recette complète du studio : **non exécutée** sur ce lot. Trois entrées y sont ajoutées pour le guide du creux.

## Retour arrière

Retirer l'entrée `crease` de `GUIDES` et `CreaseGuide` de `App.tsx`. Les fondus déjà posés restent des gestes ordinaires. La correction de `setAlarMapping()` est indépendante et peut rester.
