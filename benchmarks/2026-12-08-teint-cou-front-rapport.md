# Teint sur le cou et en haut du front — 8 décembre 2026

## Constat

Retour de l’utilisateur, captures à l’appui : le fond de teint dessinait des plaques à bords en escalier sous la mâchoire et ne couvrait pas le cou ; une bande nue restait sous la racine des cheveux.

Mesures dans Chrome headless sur le serveur Portly 5194, sans capture du visage : pour chaque point d’une grille, région sous le pinceau, branche de coordonnées du triangle, film composé à ses coordonnées (`composeOverlay`), puis écart RVB du rendu avec et sans maquillage à pose figée (option `before`).

1. **Couture menton/cou** : une rangée de triangles mixtes (sommets visage, cou et hors domaine) passait par la peau périphérique. Cet îlot est une copie de tout l’UV0 réduite au 1/8 : cellules de plusieurs millimètres, d’où les marches d’escalier, et film faible. Écart rendu sur la ligne de couture : 0 à 3 (÷ 6) contre 9 sur le cou.
2. **Haut du front** : sur Ada, le domaine peignable s’arrête à y = 167,4 cm, l’atténuation v1 démarrait 1,3 cm plus bas, et la peau visible au-dessus, jusqu’aux cheveux, n’avait aucune coordonnée (5 lignes de grille en vue Yeux).

Le film était présent dans l’atlas sur le cou : le défaut venait du rendu et du routage des triangles, pas du dépôt.

## Correction

Voir la section du 8 décembre de `SKIN_BOUNDARY_MODEL.md` : `neck-seam-v2` et `skin-boundary-fade-v2`.

## Résultats

- Couture : sur les neuf visages, plus aucun triangle mixte visage/cou dans la bande frontale du menton ; il en reste 6 aux coins de la mâchoire vers l’oreille, rendus comme avant par la peau périphérique. Dans le navigateur, la ligne de couture est rendue par l’îlot du cou.
- Front : collier de 692 sommets sur Ada, pleine couvrance jusqu’à y = 168,7 cm, atténuation jusqu’à 170 cm. En vue Yeux après des gestes, l’écart rendu atteint le maximum jusqu’aux cheveux.
- Tests : `skin-boundary` (invariant v1 conservé hors collier, contrôles du collier ajoutés), `lot41a-full-face-neck-paint`, `outer-skin*`, `neck-mapping-buffer`, `continuous-skin`, `boundary-pickup` verts. Suite complète : seuls `avatar-surface` (22) et `face-motion-pointer` (3) échouent, à l’identique avec le fichier d’origine (travaux non commités d’une autre session).

## Limites

- Le collier du front affiche la matière du bord étirée vers le haut : un dégradé ou un motif au bord y devient des stries verticales. Le dépôt reste borné au masque du visage.
- Le collier ne s’active qu’avec la finition de bord, donc après le premier geste de peau d’une étude v0.17 ou plus récente.
- Les lignes basses du cou sont couvertes par le t-shirt `avatar-tshirt-v1`, non commité, d’une autre session.
- Rendu nouveau pour les études déjà peintes : des gestes anciens apparaissent désormais dans le collier du front, et la couture lit l’îlot du cou au lieu de la peau périphérique.
