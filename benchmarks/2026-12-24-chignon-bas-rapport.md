# Chignon bas (24 décembre 2026)

Demande : « dessine le chignon bas ». Coupe n° 8 du catalogue : chignon serré sur la nuque, tempes tirées. Elle s'appelle
« Chignon bas » dans la galerie, groupe Attachés (`atelier-low-bun`, modèle `atelier-low-bun-v1`).

## Ce qui est dessiné

- 18 490 mèches. Les cheveux partent de toute la lisière, passent au-dessus de l'oreille et se rejoignent sur la nuque.
- 62 % des grandes longueurs forment une torsade de 13 mèches, enroulée 1,7 fois autour de son centre ; le bout est rentré
  dessous. Le chignon mesure environ 7,5 cm de large et dépasse de 4 cm.
- Duvet de lisière, quelques cheveux libres sur le chignon et six petites mèches de nuque. Aucune mèche de tempe.
- `scripts/hair-groom/tied.mjs` porte ce qui est commun aux cheveux attachés (attache, racines, longueurs tirées, duvet).
  La queue de cheval l'utilise ; son fichier reste identique à l'octet (`7ef85c39…`).

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Racines, peau, yeux, centrage, bout rentré, oreilles dégagées (`tests/hair-groom.test.ts`) | validé |
| Tête qui tourne de 25° | le chignon suit d'un bloc : 0,1 mm d'écart au plus, repos exact |
| Neuf visages, avec et sans t-shirt, contrôle du dos et de la nuque | validé : aucun point sous la peau |
| Grandes créoles et chaîne à perle | validé : aucun cheveu dans le métal, 0 pixel changé |
| Pinceau arrêté par la coupe, galerie, rechargement, retour au carré court | validé |
| Application réelle sur Vivian, Asha et Tuya | validé : aucune erreur, 60 images par seconde |
| Suite rapide (1 895 tests) | un échec, voir ci-dessous, puis validé |
| Coupes dessinées, mouvement, salon ; `tsc`, `oxlint` | validé |
| Budget | JS initial 799 201 / 800 000 o, total 1 755 323 / 1 940 000 o, 42 pipelines sur 42 |

Trois critères visaient des cheveux libres. Les seuils des autres coupes n'ont pas changé.

- `hair-motion.test.ts` exigeait une pointe mobile de 0,4 mm, sauf pour les tresses plaquées. Le chignon, déclaré masse
  ferme comme elles, rejoint cette exception.
- Le pilote du studio exigeait que la coupe plie et que les boucles l'écartent. Une coupe « tout attachée » (`TIED`) doit
  au contraire bouger de moins de 1 mm et ne rien toucher.
- `PART=round` compare les cartes aux mèches. Une coupe dessinée est toujours en mèches : ce contrôle ne s'y applique pas.

## Limites

- Sur Vivian, Zuri, Ada et Tuya, au cou plus fin, les petites mèches de nuque restent à 8 à 11 mm de la peau.
- Sous une lumière de face, vue de trois quarts arrière, une dizaine de pixels clairs apparaît au-dessus du chignon. La queue
  de cheval les montre au même endroit de l'image : le défaut vient du rendu des mèches, pas de la coupe. Corrigé ensuite, voir
  `benchmarks/2026-12-24-lob-pixels-clairs-rapport.md`.
- Les images n'ont été regardées que sur la tête grise. Aucun essai sur téléphone.

## Retour arrière

Retirer `atelier-low-bun` de `HAIR_STYLES`, `CLOSE_NAPES`, `STYLE_MOTION` et `STYLE_TO_GROUP`. Les fichiers de la coupe sont
locaux et se régénèrent par `node scripts/prepare-atelier-hair.mjs low-bun --install`, après la vignette.
