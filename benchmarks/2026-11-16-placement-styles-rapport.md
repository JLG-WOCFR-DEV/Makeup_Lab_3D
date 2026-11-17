# Placement des six styles, 16 novembre 2026

Les essais utilisent le vrai Studio figé, MakeupNeutral, WebGPU compute et un profil Chrome neuf par style. Ils enregistrent des gestes de souris et exportent chaque look en JSON sans action Enregistrer. Le pilote immobilise le visage dans la pose prévue pour chaque zone, suspend les mouvements des cheveux et des bijoux et met le film en pause. Il capture l'état initial, chaque étape dans sa pose de travail, puis le visage de face, yeux ouverts. Les captures permettent d'inspecter le placement. La cadence de la souris et les temps de dépôt dépendent encore de l'ordonnancement du navigateur.

Le journal donne les UV demandés, la projection écran, la surface et la région au premier rayon, ainsi que les régions réellement enregistrées dans les gestes. Il identifie séparément un UV sans projection, un rayon qui touche une autre surface et une région incompatible. Lorsqu'un point est inutilisable, le pilote sépare le tracé à cet endroit pour observer les portions utilisables. Un dépôt partiel peut donc faire passer le compteur d'étapes tout en laissant des ancres inutilisables.

## Témoins et corrections

- L'ancien pilote retrouve **9 étapes sur 11** sur le smoky. Le fard chocolat et le khôl échouent au ras inférieur. Le mascara enregistre deux gestes sur les paupières. Le témoin est dans `output/look-templates-placement-2026-11-16/baseline/`.
- Avec la recette inchangée et les poses figées, le pilote instrumenté retrouve deux ancres valides sur trois de chaque côté au ras inférieur. Le pilote historique abandonnait tout le chemin dès le premier point manquant. La projection corrigée retrouve les trois ancres par œil à chaque étape et les gestes touchent `faceSkin`. Près du pli inférieur, la première intersection peut différer légèrement de l'UV demandé. Voir `mesure-initiale/`, `projection-seule/` et `scan-projection.json`.
- Les nouveaux tracés suivent la ligne des cils supérieurs et la paupière mobile fermée. Le fard et le khôl inférieurs se posent sur la peau sous les cils, regard levé. Le contour des lèvres suit les deux arcs jusque près des commissures, avec des chemins distincts pour le remplissage. La base transparente remplace le beige trop clair du smoky, et l'anticernes moyen est posé avec moins de charge et de pression sur le visage Neutre.
- Les tracés de mascara visent les îlots UV de chaque œil. Chaque geste utilise la restriction existante du Studio pour les cils de ce côté. Dans le témoin au mascara brun, 28 gestes sont enregistrés exclusivement sur `rightEyelashes` ou `leftEyelashes`, avec coiffage. Trois ancres sont devenues inutilisables après les premiers passages. Les fibres bougent au cours de l'essai et certains chemins restent discontinus. Voir `cils-temoin/`.
- La première passe de teint visait deux UV sans projection près des tempes. Les nouvelles coordonnées `(.29, .84)` et `(.71, .84)` se projettent et le rayon retrouve `faceSkin` des deux côtés. La passe témoin dépose cinq gestes sur le front. Voir `draft-3-temoins/`.
- Le rayon général de .07 utilisé jusque sur la ligne haute du front faisait ressortir la limite polygonale près de la lisière dans Old Hollywood, dès le fond de teint. Le témoin `front-contours-temoin/` reprend la passe complète avec un rayon de .035 sur cette seule ligne. La démarcation franche est remplacée par une transition plus douce. La recette draft-4 conserve ce rayon local. Le bord de l'atlas du Studio reste inchangé et peut encore apparaître sur des gestes larges près de la lisière.

La lecture des champs GPU en mémoire confirme aussi la présence de pigment sur les deux calques pour chaque mascara, sans modifier le look ni enregistrer de projet. Les témoins ne contiennent qu'une étape de mascara. Voir `cils-pigment/report.json`.

| Mascara | Cellules pigmentées, cils droits | Cellules pigmentées, cils gauches |
|---|---:|---:|
| Brun | 3 857 | 3 816 |
| Noir | 3 851 | 3 816 |

## Résultats des six recettes

La série consolidée en draft-3 enregistre **55 étapes sur 55** et **505 gestes**, avec six looks v0.16.0 et aucune erreur JavaScript. Une étape est comptée dès qu'elle produit au moins un geste. Les captures finales, les étapes, les looks et les trajets mesurés sont dans `output/look-templates-placement-2026-11-16/final/`. Le rapport y identifie le lot d'origine de chaque capture. Clean girl et Latte ont gardé les mêmes gestes et réglages entre les deux versions de recette. La retouche du rayon au front en draft-4 a son propre témoin.

| Style | Étapes | Gestes | Calques | Cellules |
|---|---:|---:|---:|---:|
| Clean girl | 8/8 | 60 | 20 | 1 770 912 |
| Smoky classique | 11/11 | 67 | 20 | 2 021 913 |
| Old Hollywood | 8/8 | 129 | 27 | 2 167 512 |
| Latte | 8/8 | 59 | 20 | 1 847 639 |
| Soft glam | 12/12 | 114 | 30 | 2 741 265 |
| Douyin | 8/8 | 76 | 21 | 2 153 138 |

- **Clean girl**. Le blush présente une transition plus douce avec le dépôt continu, et le grain de peau reste visible. L'anticernes et le rose des joues sont discrets.
- **Smoky**. Les deux étapes inférieures touchent la peau. La base transparente retire les arcs clairs, et le fard chocolat renforcé assombrit légèrement le coin externe. Le dégradé reste discret de face.
- **Old Hollywood**. Les deux produits des lèvres couvrent les deux régions jusqu'à proximité des commissures. Le trait et la virgule atteignent les paupières et la peau de la tempe. La démarcation de la ligne haute du teint apparaît dans la série draft-3.
- **Latte**. Les lèvres brun chaud se distinguent, et les nuances du bronzer et des fards restent légères.
- **Soft glam**. Les douze produits se posent, dont les trois produits de lèvres. Le blush traverse le bord joue/peau. Le contraste des fards reste faible.
- **Douyin**. Le crayon sous l'œil touche la peau, le baume puis l'encre touchent les deux lèvres. Le dégradé au centre reste discret, sans les paillettes et faux cils par touffes du style de référence.

Sur chacun des cinq styles avec mascara, trois ancres deviennent inutilisables pendant le coiffage. Chaque étape enregistre 29 gestes uniquement sur les cils des deux yeux. Les autres étapes de ce lot ont toutes leurs ancres de placement utilisables. Les essais sur d'autres visages, le rendu des styles sous les replis CPU et le retour depuis une étude enregistrée relèvent d'autres preuves.

## Reproduction

Construire sous Portly avec `PROOF_BUILD_OUT=output/styles-preuve node scripts/build-look-templates-proof.mjs`. Servir le dossier figé avec `node scripts/perf-static-serve.mjs 5359 output/styles-preuve apps/web-studio/public`. Lancer ensuite, toujours sous Portly, `PROOF_URL=http://127.0.0.1:5359/?step=makeup PROOF_OUT=output/styles-verification node scripts/look-templates-drive.mjs`. `TEMPLATES=smoky,old-hollywood` cible quelques styles. `PROOF_RECIPES` permet de reprendre la même recette lors d'une comparaison entre deux builds. Chaque recette produit ses propres captures, son look et ses entrées dans `report.json`.

Les 14 tests de capacité passent, et le contrôle TypeScript réussit. La preuve visuelle couvre MakeupNeutral sur WebGPU compute.
