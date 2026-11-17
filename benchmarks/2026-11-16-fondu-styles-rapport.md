# Fondu et identité des six styles, 16 novembre 2026

Les captures du Site v7 ont été examinées une par une face aux descriptions et aux six illustrations du guide. Les illustrations donnent la direction du maquillage. Leur éclairage, leur visage et leur cadrage diffèrent du personnage de preuve MakeupNeutral.

| Style | Écart visible dans le rendu v7 | Changement mis à l'essai |
|---|---|---|
| Clean girl | Rose en plages près des yeux et sourcils très assombris après le gel. La peau et le brillant rose sont perceptibles. | Blush travaillé au pinceau rond et estompé vers les côtés. Deux tractions courtes à faible charge par sourcil. |
| Smoky | Le regard s'assombrit au ras, mais la paupière mobile conserve un fort reflet blanc et la fumée est timide. | Voile taupe couvrant au pinceau rond, brun profond autour du ras, khôl au tiers externe et estompe vers le creux. |
| Old Hollywood | Lèvres rouges très laquées, teint lumineux par endroits et virgule peu lisible. | Teint doré plus proche de MakeupNeutral, estompe avant poudre, rouge carmin et virgule ancrée sur la ligne réellement touchée. |
| Latte | La touche cacao aux lèvres domine. Les joues et les paupières se distinguent peu du visage nu. | Palette chaude répartie sur les paupières au pinceau rond, touche bronze centrale et gloss transparent local sur le rouge cacao. |
| Soft glam | Reflet blanc sur la paupière, rose discret et liner visible sans fondu. | Voile taupe, voile de poudre rose et prune en coin externe. Estompe du rose puis du liner. |
| Douyin | Centre baie lisible, rose des joues discret et ombre posée sur le même tracé que la lumière sous l'œil. | Blush diffus sur les joues, touche plus courte sur le bout du nez, ombre séparée de la lumière, éclat bouche au centre et rendu Faux cils · Légers. |

Les gestes utilisent la vraie souris du navigateur dans des profils Chrome neufs. Le pilote fige MakeupNeutral et le film, garde le cadrage et l'éclairage pendant les mesures, et exporte le look de chaque essai. Les tractions d'estompe enregistrent le modèle de prélèvement et une réserve positive. Les mesures lisent de petites plages sRGB aux mêmes coordonnées UV. Les captures de détail montrent aussi les défauts visibles hors de ces plages.

## Témoins v0.17

Les dossiers bruts se trouvent dans `output/look-templates-fondu-2026-11-16/`. Ils ont servi à choisir les tracés avant la vérification v0.18.

- Le fond de teint doré donne une transition plus discrète au front que le fond clair v7. L'estompe enregistrée est réelle, et sa différence sur la photo reste légère.
- Le premier voile beige rosé de Soft glam couvre mieux mais apparaît encore pâle dans le reflet. Le témoin `temoin-soft-rose/` obtient un rose visible sur base taupe. Les ombres restent douces sous la lumière.
- Le Latte gagne de la chaleur sur la paupière fermée. La touche bronze se distingue surtout au centre. Le Douyin montre du rose haut sur les joues et le bout du nez, avec un trait de lumière initial trop continu sous l'œil. Les nouvelles touches raccourcissent ce trajet.
- Le premier eyeliner Old Hollywood atteint enfin le ras et la tempe. Deux contours fins restent visibles, d'où un trajet de remplissage avec des largeurs décroissantes. Le rouge carmin fournit un rouge franc et réduit l'effet laqué.
- Les quatre premières tractions de gel par sourcil assombrissent encore fortement les fibres. La recette suivante en conserve deux par côté, avec une pression et une charge réduites.

Le catalogue fournit des fards irisés et le rendu Faux cils · Légers. Le Douyin utilise ces possibilités pour évoquer les éclats et l'allongement des cils de l'illustration. Les paillettes ponctuelles et les touffes espacées façon manga restent à reproduire.

## Témoins v0.18

Le premier Smoky v18 supprime le grand reflet blanc et couvre la paupière d'un ton taupe continu. Le rejeu CPU des gestes du témoin montre 61,2 % et 61,6 % de couverture poudre aux points `(.35, .645)` et `(.35, .655)`, qui restaient sans poudre dans le look v7. Le nouvel essai `charbon-v18/` rapproche encore le contraste de la racine et l'étend vers le milieu de la paupière. La luma moyenne du ras externe, yeux fermés, passe de 58,7 dans le premier témoin v18 à 49,1. La recette v7 mesurait 67,1.

Le Soft glam v18 garde un voile rose avec un coin externe plus neutre. La virgule Old Hollywood v18 est plus lisible, surtout sur la vue trois-quarts. Le premier remplissage dessinait deux contours. Le témoin `virgule-v18/` les remplace par un trajet et un prolongement étroit qui suivent les mêmes points de raccord.

Le témoin `temoin-fondu-externe/` ajoute quatre tractions légères du khôl depuis les coins vers la peau voisine, avant le liner et le mascara. Les gestes touchent les deux paupières et `faceSkin`. Sur deux rectangles autour des angles fermés, le centile 90 de la différence horizontale de luma à huit pixels passe de 21,1 à 14,6 sur les deux captures. Le ras fermé reste sombre à 53,7 et les deux pointes visibles après le dépôt sont moins marquées. Ce trajet appartient à la recette finale.

## Derniers réglages de la recette

Le premier parcours complet Smoky montrait la réapparition d'un reflet brillant et de deux traits durs à l'étape du liner crème noir. Les captures `smoky-avant-liner.png` et `smoky-apres-liner.png` isolent cette différence. La recette finale conserve le khôl fondu, le ras inférieur et le mascara.

Le témoin `gel-vide/` enregistre quatre gestes de coiffage à réserve nulle sur les deux sourcils. Les deux champs de matière du gel restent à zéro. Les fibres s'assombrissent tout de même au passage au rendu des brins coiffés, et restent visuellement plus denses. Clean girl conserve donc les sourcils natifs dans la recette de démonstration. Le modèle de sourcils et le texte du guide restent ceux du Studio.

## Constitution de la série finale

Clean girl et Smoky ont été rejoués intégralement après le retrait du gel et du liner, sur le même bundle v0.18 figé. La consolidation compare la définition complète de chaque recette et de tous ses trajets. Old Hollywood, Latte, Soft glam et Douyin sont strictement identiques entre les drafts 6 et 7.

La première tentative d'Old Hollywood s'est interrompue à l'attente d'un calque pendant la poudre, avec trois navigateurs de preuve actifs. La reprise dans un nouveau navigateur a passé cette étape et le parcours entier. Le délai de 60 secondes n'a pas été relevé. Le pilote relève désormais l'état du calque, des shaders et de l'inspection au moment où une attente échoue.

## Lecture des captures finales

- **Clean girl.** La peau et ses détails restent visibles. Le rose s'étend davantage sur les pommettes et les lèvres gardent un brillant léger. Les sourcils sont ceux du visage nu.
- **Smoky.** Le charbon descend au ras des cils et se diffuse vers la paupière mobile. Les angles externes sont plus doux, avec encore une petite différence de densité entre les deux yeux.
- **Old Hollywood.** De face et de trois-quarts, la virgule et le carmin sont lisibles, sur un teint plus proche du visage. Yeux fermés, le liner forme encore une bande large avec des reflets et un raccord externe anguleux. Le rouge a un reflet satiné sur la lèvre du bas.
- **Latte.** Les paupières gagnent un ton caramel et un accent bronze. Le rouge cacao est satiné et le brillant transparent reste discret au centre.
- **Soft glam.** Le rose est perceptible jusque dans la vue yeux ouverts, et les coins externes restent plus neutres. Les contours du teint sont discrets. Un reflet de peau reste présent au milieu des paupières.
- **Douyin.** Le rose est mieux réparti sur les joues et le bout du nez, avec un centre baie lisible sur les lèvres. Le rendu des cils légers et les fards irisés évoquent la référence. Les touffes espacées et les paillettes distinctes restent des limites.

## Résultats vérifiés

Les six recettes draft-7 enregistrent **67 étapes sur 67 et 481 gestes**. Les 1 256 points de placement sont utilisables. Le lot retenu ne rapporte aucun refus de produit, aucun refus d'allocation et aucune erreur JavaScript. Les six looks sont en v0.18.0 sur WebGPU compute. La réponse matière `cosmetic-surface-v1` figure sur 415 gestes.

| Style | Étapes | Gestes | Points indisponibles / contrôlés |
|---|---:|---:|---:|
| Clean girl | 8/8 | 48 | 0/136 |
| Smoky classique | 11/11 | 68 | 0/282 |
| Old Hollywood | 9/9 | 108 | 0/214 |
| Latte | 11/11 | 56 | 0/175 |
| Soft glam | 17/17 | 127 | 0/276 |
| Douyin | 11/11 | 74 | 0/173 |

Les douze étapes d'estompe se décomposent en 62 gestes, tous avec `brush-pickup-v2`. La réserve lue après chaque étape est positive, de 0,00142 à 0,04094 dans le diagnostic du Studio. Le pigment des cinq mascaras couvre effectivement les calques de cils des deux yeux.

Dans le Smoky final, la luma moyenne du ras externe fermé est de 56,3 contre 67,1 en v7. Le comparatif montre une plage plus large et plus mate sur la paupière. Pour le Douyin, l'écart du canal rouge moins vert entre le centre et le bord des lèvres passe de 32,2 à 42,6. Les photos du teint doré avant et après estompe montrent surtout une transition plus discrète sur les côtés du front et autour des joues.

Les six captures finales, 136 captures de progression et de cadrage, tableaux et looks se trouvent dans `output/look-templates-fondu-2026-11-16/consolide/`. Le dossier `comparatifs/` juxtapose le résultat v7 à gauche et le résultat v0.18 à droite pour chaque style. Il contient aussi les gros plans du Smoky et des lèvres du Douyin. La série visuelle porte sur MakeupNeutral sous l'éclairage du banc.

Les 14 tests de capacité passent avec les recettes draft-7.
