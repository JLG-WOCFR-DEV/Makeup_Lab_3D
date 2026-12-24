# Mulet doux (24 décembre 2026)

Demande : « dessine le mulet ». Coupe n° 22 du catalogue, mixte. Elle s'appelle « Mulet doux » dans la galerie, groupe
Mi-longs (`atelier-mullet`, modèle `atelier-mullet-v1`).

## Ce qui est dessiné

- 19 399 mèches. Frange courte et effilée au-dessus des sourcils, côtés arrêtés à mi-oreille, lobe dégagé.
- Dessus texturé en étages ; nuque longue et effilée jusqu'à la base du cou, au moins 10 cm plus bas que les côtés.
- Même générateur que le shag (`falls.mjs`), avec deux options nouvelles et facultatives : cheveux en plus au-dessus de
  l'oreille (`P.ears`), frange d'un seul tenant (`P.fringe.whole`). Les cinq carrés, le lob, le shag, le wolf cut et le
  « Rachel » restent identiques à l'octet.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Racines, peau, yeux, côtés courts, nuque longue, tour d'oreille plein, coudes (`tests/hair-groom.test.ts`) | validé |
| Neuf visages, avec et sans t-shirt | validé : aucun point sous la peau, aucun recul de la chevelure |
| Même mesure plus fine sur Neutre, Aoi et Lani (plus de 11 000 points) | validé : aucun point sous la peau |
| Mouvement, pinceau, galerie, rechargement, carré court identique après la coupe | validé |
| Boucles d'oreilles : aucun cheveu dedans, rien ne bouge autour | validé, avec la règle du chignon bas (voir plus bas) |
| Application réelle sur Neutre, Aoi et Asha | validé : aucune erreur, 60 images par seconde |
| Suite rapide | validé : 1 917 tests passés, 1 ignoré |
| `tsc`, `oxlint` | validé, aucune erreur |
| Budget | JS initial 799 423 / 800 000 o, total 1 756 210 / 1 940 000 o, 42 pipelines sur 42 |

## Règle des bijoux

Le contrôle ordinaire a d'abord échoué : il exige que des mèches s'écartent autour des boucles, donc que la coupe couvre
le lobe. Ici, le lobe est dégagé et tous les contacts relevés valent zéro. Le mulet suit donc la règle déjà écrite pour le
chignon bas : aucun cheveu dans les boucles, rien ne bouge autour d'elles (`CLEAR_LOBE` du pilote). Aucun seuil n'a changé,
et le « Rachel » passe toujours la règle ordinaire. « Le bijou suit la coupe refaite » n'est pas exécuté pour le mulet.

## Défauts trouvés en route, corrigés dans la coupe

- Un trou au-dessus de l'oreille montrait le crâne : des cheveux en plus à cet endroit, contrôlés par un test.
- Une encoche au milieu de la frange : la frange reste d'un seul tenant.
- Un creux entre la frange et la tempe : frange élargie.
- Des boucles isolées au sommet : hauteur limitée.

## Limites

- Les pointes de la nuque sont relevées pour ne pas entrer dans les épaules : 50 mm sur Aoi, 47 sur Lani, 38 sur Neutre,
  4 à 19 sur les autres. La nuque y paraît moins longue.
- Une mince fente sombre reste visible derrière l'oreille gauche, vue de profil, et quelques petits cheveux au sommet.
- Les images n'ont été regardées que sur des têtes grises (Neutre et Aoi). Aucun essai sur téléphone.
- JS initial à 577 o du plafond.

## Retour arrière

Retirer `atelier-mullet` de `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et de l'option `onShoulders` d'`avatar-hair.ts`.
Les fichiers de la coupe sont locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs mullet --install`, après la
vignette.
