# OP-35 · Oreilles à contre-jour (30 décembre 2026)

Éclairée par derrière, l'oreille laisse passer la lumière selon son épaisseur réelle. Modèle `ear-light-v1`, éteint par défaut. Aucune image n'a été regardée.

**Où** : réglages de rendu, mode Avancé, « Peau · Oreilles à contre-jour ». L'effet n'existe que si la lampe est derrière la tête : ambiance « Contre-jour, cheveux », ou lampe déplacée vers l'arrière.

## Le défaut d'origine

Le studio devinait la finesse par la courbure. Mesuré sur les neuf maillages, ce masque n'a presque aucun lien avec l'épaisseur (corrélation de −0,1 à −0,2) : les arêtes s'allumaient, la partie fine mais plate restait éteinte. L'oreille s'éclairait aussi **à travers la tête**.

## Ce qui change

- **Épaisseur mesurée** une fois par visage : la plus grande boule qui tient dans l'oreille en chaque point (Hildebrand et Rüegsegger 1997). 2 à 4 mm en haut, 5 à 7 mm au lobe.
- **Couleur** : le rouge traverse mieux que le vert et le bleu. Longueurs choisies pour le rendu (2,6 / 0,9 / 0,6 mm), dans l'ordre des profondeurs publiées : [rouge 1 à 3 mm, vert quelques dixièmes](https://pmc.ncbi.nlm.nih.gov/articles/PMC5476943/). Ce n'est pas une mesure de peau.
- **Tête** : un ellipsoïde arrête la lampe. Bonne réponse à 5 % près en moyenne, sur 4 050 rayons.
- **Cheveux et bijoux** : leur ombre compte.
- **Attache de l'oreille et reste du visage** : calcul d'origine.

Aucune texture, aucun attribut, aucune valeur interpolée en plus.

## Contrôles

`node scripts/ear-light-drive.mjs`, ajouté à la recette complète, et `tests/ear-light.test.ts`. La lumière qui traverse est lue seule.

| Contrôle | État |
|---|---|
| À angle égal, fin (moins de 3,6 mm) contre épais (plus de 5 mm) | validé sur neuf visages : 2,5 à 3,3 fois plus de lumière |
| L'épais est plus rouge | validé, neuf visages |
| Oreille derrière la tête, de profil | validé, neuf visages : 0 (avant : 311 sur Neutre, 116 sur Zuri) |
| Lampe qui frôle l'arrière du crâne (135°) | validé, au plus 3 % de la pleine lampe sur les cinq visages relevés |
| Cheveux entre l'oreille et la lampe | validé, Neutre : mulet 0,2 sur 11,7, afro 6,5 sur 59,1 ; queue de cheval, lumière gardée |
| Ombres du visage allumées | validé, même lumière à 1 % près |
| Hors des oreilles, en portrait | validé, 0 valeur changée, neuf visages |
| Éteint, comparé à **l'ancien code** : deux visages, deux lumières, deux distances, deux diffusions | validé, 16 images identiques |
| Coutures | validé : les sommets doublés partagent leur mesure |
| Morphologie, 26 réglages poussés à fond | validé, 95 % des points sous 0,7 mm d'écart (Neutre) |
| Peinture sur processeur | validé, Neutre |
| Option gardée à l'ouverture, changement de visage, autres réglages de peau | validé |
| Essai 12 de la [revue à l'aveugle](2026-12-30-revue-aveugle-rapport.md) | validé |
| Budget (`npm run check:performance`) | validé : 693 174 o au démarrage, 1 840 026 o au total, 29 pipelines |
| Recette rapide | validé, 11 sur 11, avant la dernière retouche du banc (seul le script de contrôle a changé ensuite) |
| Recette complète | non exécuté |
| Coût (`PART=cost`) | **non concluant** : charge sous 4, mais carte graphique prise à 94 % par un autre projet. 78 à 94 ms éteint, 88 à 113 ms allumé ; le banc de la poudre passe lui-même de 13 à 89 ms. À refaire carte libre. |
| Avis sur l'image | non exécuté |

## Trouvé en route

- **Limite de la carte graphique** : la peau utilisait déjà 15 des 16 valeurs permises entre sommets et pixels. La première version la dépassait et la peau disparaissait.
- **Défaut existant, corrigé depuis** : « Plis et rougeurs » figeait l'image du studio à l'activation ([rapport](2026-12-27-op22-plis-rougeurs-rapport.md)).

## Critères ajustés pendant l'écriture du banc

- L'oreille cachée se juge de profil : de face à 135°, la lampe frôle le crâne.
- Le rayon témoin part de la lampe : lancé de l'oreille, il ignorait la sortie du crâne.
- Exposition baissée pour la lecture : la peau la plus claire approchait la saturation.
- Coupe longue remplacée par le mulet et l'afro : elle cachait l'oreille à l'œil et ne prouvait rien.
- Égalité au bit près jugée sur une image vue deux fois. Sur un Mac chargé, une image isolée diffère parfois de quelques valeurs, **effet éteint compris** (Aoi : un échec, 27 valeurs hors des oreilles, de 2/255 au plus). Sur 112 prises, toutes sauf une dizaine donnent les deux mêmes empreintes, éteint et allumé. Aucune tolérance ajoutée.

Aucun seuil de contrôle n'a été relevé pour passer.

## Retour arrière

Éteindre le réglage rend l'image d'origine au bit près. Pour retirer le code : `ear-light.ts`, `skinThrough` (`skin-shading.ts`), `extend` (`skin-translucency.ts`), `prepareEarLight` (`avatar-surface.ts`), `syncEarLight` (`studio.ts`).
