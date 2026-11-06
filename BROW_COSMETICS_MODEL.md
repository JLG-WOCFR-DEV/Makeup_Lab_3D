# Crayon et gel pour sourcils

`brow-cosmetics-v1` ajoute deux usages aux nouveaux looks : dessiner entre les poils avec un crayon et déposer un film transparent sur les cartes de sourcils 3D. Les quantités sont normalisées, sans calibration physique. Le gel modifie les reflets, pas la position des poils ni leur tenue mécanique.

## Format et régions

MakeupLook v0.9 conserve `browCosmetic: { model: 'brow-cosmetics-v1', kind: 'pencil' | 'gel' }` dans chaque produit concerné. Le crayon utilise la famille `cream` ; le gel transparent, `gloss`. Les champs, réserves, séchage, prélèvement et nettoyage utilisent leurs modèles existants, sans modification de coefficients.

Le masque `p1-regions-v3` ajoute les codes 8 et 9, `rightEyebrow` et `leftEyebrow`. Les sourcils ont priorité sur le teint dans ce nouveau masque. Les masques v1 et v2 restent inchangés. Le modèle `atlas-density-v2` conserve les résolutions antérieures et ajoute les sourcils à 2048² relatifs à l’atlas 1024².

La trousse contenant un produit pour sourcils crée une étude v0.9. Ce masque ne s’applique pas rétroactivement à une étude peinte. Les anciens looks gardent leurs formats et leurs solveurs. Le conteneur `.makeup` et les checkpoints `paint-f32-v2` gardent leurs dispositions ; le manifeste vérifie le masque et les résolutions du look.

## Application

Les nouveaux contacts `brow-pencil` et `spoolie` complètent `brush-contact-v1` sans modifier les dix empreintes précédentes. Les schémas à partir de v0.9 acceptent ces deux identifiants. La mine produit des traits fins orientables ; le goupillon dépose une empreinte elliptique. Le dessin du contact, son curseur et le dépôt utilisent le même noyau.

Extension du 3 novembre : les nouveaux gestes au goupillon peuvent porter `fiber-groom-v1` dans MakeupLook v0.11. Les mèches suivent alors le glisser, racines fixes, même à réserve vide. Ce coiffage géométrique est décrit dans [FIBER_GROOM_MODEL.md](FIBER_GROOM_MODEL.md) ; le modèle cosmétique v0.9 et les anciens gestes restent inchangés.

L'extension `fiber-groom-v2` / MakeupLook v0.12 ajoute des brins indépendants, une courbure segmentée et une tenue dérivée du liant et du séchage. Voir [STRAND_GROOM_MODEL.md](STRAND_GROOM_MODEL.md). La version courante v0.13 ajoute les contacts entre ces brins : [FIBER_CONTACT_MODEL.md](FIBER_CONTACT_MODEL.md). Les limites optiques du modèle cosmétique v0.9 décrites ici restent celles de sa version historique.

Le crayon se compose sur la peau avec le modèle de pigments choisi. Le gel est exclu de la couleur, de la rugosité et des influences de maquillage de la peau. Sa couverture sur les fibres vaut `1 − exp(−6 × (quantité historique + liant))`, multipliée par l’opacité du calque. Plusieurs gels se combinent par `1 − Π(1 − couverture)`. Le liant reste après séchage ; le véhicule et la matière libérée ne sont jamais utilisés comme couverture.

Sur les cartes de sourcils, la couverture du gel réduit progressivement la largeur optique du lobe à 55 % et augmente l’absorption à 112 %. À couverture nulle, les nœuds gardent les coefficients du rendu sans gel. Ces constantes appartiennent à `brow-cosmetics-v1` ; leur modification exige une nouvelle version.

## Correspondance et historique

Les cartes reçoivent un attribut `browCanonicalUV` calculé depuis les triangles neutres de la peau et leurs UV1. Le V glTF est inversé une seule fois. Les UV0 des atlas Epic sont préservés. Le mapping est calculé au chargement, avant toute morphologie ; il suit ensuite les sommets déformés sans reprojection.

Sur WebGPU, la couverture lit directement les champs autoritaires du moteur. Sur CPU, elle est composée dans une texture séparée. Les sources sont reconnectées après remplacement du moteur, de l’avatar ou du style de sourcils. Avant/après, visibilité et opacité des calques s’appliquent aussi au gel.

La gomme, l’estompe, annuler/rétablir et l’enregistrement utilisent les mêmes gestes et champs que les autres produits. Les clés de checkpoints incluent les produits, le masque, la densité et les contacts. Les styles et la teinte de base des sourcils restent des préférences de rendu ; le crayon et le gel appartiennent au look portable.

## Limites

Le mapping frontal MetaHuman reste expérimental. Le gel requiert des cartes de sourcils visibles pour produire son effet ; le crayon reste visible sur la peau sans cartes. Ce modèle ne simule ni le brossage géométrique, ni une déformation de groom Unreal, ni le dépôt sur les cils. Les assets Epic restent locaux et ne sont pas intégrés aux fichiers `.makeup`.

La bande anatomique couvre environ 96,9 % de l’aire visible pondérée par l’alpha du style Naturels et 70,7–93,8 % des cinq autres styles. Les extrémités de cartes qui dépassent cette bande ne reçoivent pas de gel. Ce choix borne les gestes au sourcil plutôt que d’élargir leur zone sur le front ou la paupière.
