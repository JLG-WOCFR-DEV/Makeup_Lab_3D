# OP-32 · Paillettes dans l'ombre (30 décembre 2026)

À l'ombre du nez ou d'une mèche, une paillette ne renvoie plus la lampe principale. Elle garde le reflet du décor. Modèle `glint-shadow-v1`, qui **suit le bouton « Ombres du visage »** (étape Éclairage), éteint par défaut. Aucune image n'a été regardée.

## Ce qui change

| Matière | Lampe principale | Le reste |
|---|---|---|
| Paillettes et leur halo | suit l'ombre | reflet du décor gardé |
| Duochrome | suit l'ombre | lumière de la salle et reflet mouillé gardés |
| Fards nacrés (« Paillettes et nacres ») | suit l'ombre | rien d'autre dans ce reflet |
| Fluorescence (Club UV), strass | inchangés | inchangés |

L'ombre lue est celle de la peau : même carte, même pénombre, cheveux et bijoux compris. Aucune texture, aucun attribut, aucune seconde carte d'ombre. Look et projet inchangés.

Pas de réglage de plus dans l'interface. `glintShadow: 'off'` ne sert qu'à comparer (banc et revue à l'aveugle).

## Contrôles

`node scripts/glint-shadow-drive.mjs`, ajouté à la recette complète. La lumière des paillettes est lue seule, en valeurs linéaires, puis comparée pixel par pixel à la part de lampe reçue par la peau.

| Contrôle | État |
|---|---|
| Pleine ombre : la lampe s'éteint | validé, moins de 0,01 % de fuite (Neutre, soleil : 93,09 → 0,008) |
| Halo de la lampe en pleine ombre | validé, 4,68 → 0 (Zuri : 9,53 → 0) |
| Pénombre : même part de lampe que la peau | validé, écart moyen de 0,2 à 0,5 % |
| Décor gardé | validé, écart d'arrondi sous un millième |
| Coiffure au carré : son ombre compte aussi | validé |
| Éteint, comparé à **l'ancien code** : 3 matières, ombres du visage éteintes ou allumées | validé, 6 images identiques |
| Carte d'ombre refaite pendant l'image, avec le halo | validé, écart 0 |
| Visages et peinture : Neutre et Zuri en GPU, Neutre en CPU | validé |
| Ouverture avec les options gardées, aller et retour sur l'autre personnage | validé |
| Les sept autres visages, plein soleil | validé ([neuf visages](2026-12-30-neuf-visages-rapport.md)) |
| Ombres du visage (`face-shadow-drive`) | validé ; un écart d'un niveau au retour, sur la première image d'un passage sous forte charge, non reproduit au passage suivant |
| Recette rapide | validé, 11 contrôles sur 11 |
| Budget | validé : JS initial 691 456 o, total 1 832 222 o, 29 pipelines au chargement |
| Recette complète | non exécuté |
| Coût (`PART=cost`) | **non exécuté** : charge du Mac entre 48 et 128 (autres projets), il faut moins de 4 |
| Avis sur l'image | non exécuté : essai 10 de la [revue à l'aveugle](2026-12-30-revue-aveugle-rapport.md) |

## Trouvé par le banc

- **Le halo restait allumé dans l'ombre** avec la première version. Sa passe ne voit aucune lampe de la scène. Le nœud d'ombre est donc demandé à la lampe elle-même.
- **Une protection de la carte d'ombre contre la passe du halo** a été écrite puis retirée : la carte est toujours refaite par l'image principale, avant le halo.
- Critère ajusté pendant l'écriture du banc : il jugeait le pire pixel isolé. En limite d'ombre, deux shaders arrondissent un peu autrement. Il juge maintenant la fuite totale, avec un pixel sur mille au plus au-dessus de 1 % (relevé : 1 sur 2 781).

## Retour arrière

Éteindre « Ombres du visage » rend l'image d'origine au bit près. Pour retirer l'effet seul : `glints` (`face-shadow.ts`), `shadow` de `SparkleLight` (`makeup-sparkle.ts`), `lampOn` (`makeup-fx-overlay.ts`), `syncGlintShadow` (`studio.ts`).
