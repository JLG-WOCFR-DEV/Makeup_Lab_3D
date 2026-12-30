# OP-36 · Émail des dents : constat avant de continuer

**État : commencé, non terminé.** Le shader existe (`tooth-enamel-v1`, éteint par défaut), mais les dents ne se voient presque jamais dans le studio. Rien n'est en ligne.

## Dents visibles aujourd'hui

Pixels d'émail visibles en gros plan de la bouche (environ 2 millions de pixels à l'image).

| Pose | Pixels d'émail |
|---|---|
| Repos, neuf visages | 0 |
| « Sourire franc » du studio | 0 sur huit visages, 424 sur Zuri |
| Parole, bouche la plus ouverte | 47 à 1 984 |
| Parole et sourire | 220 à 2 268 |
| Mâchoire ouverte à fond (jamais jouée) | 3 200 à 6 900 |

## Effet mesuré, mâchoire ouverte

| Critère | Résultat |
|---|---|
| Dents pas plus claires | validé |
| Gencives et peau inchangées | validé |
| Bord des incisives plus sombre et moins rouge que bleu | validé (×0,72 à 0,83) |
| Reflet qui suit la lampe | validé |
| Bouche fermée : aucun effet | validé |
| Éteint : image identique au bit près | validé |
| Reflet plus net (détail > ×1,05) | **en échec** : ×1,10 sur Neutre mâchoire ouverte, mais ×0,94 à 1,04 dans les autres cas |

Mesuré sur Neutre et Zuri. **Non exécuté** : les sept autres visages, repli CPU, rouge mat et gloss, coût par image, lint, budget, tests du projet.

## Un sourire à dents visibles est-il possible ?

Oui, avec le rig d'Epic déjà sur le Mac. Écart entre les lèvres, au milieu de la bouche, calculé hors navigateur sur les neuf visages :

| Pose | Écart |
|---|---|
| Sourire actuel | −0,3 à 1,8 mm |
| Sourire plein (coins 0,9, lèvre haute 0,35, mâchoire 0,06) | 3,5 à 5,3 mm |
| Sourire large (coins 1, lèvre haute 0,6, lèvre basse 0,35, mâchoire 0,12) | 10,6 à 13,2 mm |

Ce calcul donne l'ouverture des lèvres, pas les dents réellement vues ni les contacts entre lèvres et dents : à vérifier dans le studio.

## Suite proposée

1. Un sourire à dents visibles : nouveau modèle versionné, données pour les neuf visages, contacts lèvres et dents contrôlés. Le sourire actuel ne change pas.
2. Puis finir l'émail sur ce sourire, sans baisser le seuil de netteté.

Retour arrière : le code n'est pas commité ; retirer `tooth-enamel.ts`, `scripts/tooth-enamel-drive.mjs` et leurs branchements (`toothEnamel`).
