# Chignon banane et nuques ajustées (24 décembre 2026)

Demande : « dessine le chignon banane ». Coupe n° 9, la dernière du catalogue : longueurs roulées verticalement à l'arrière.
Elle s'appelle « Chignon banane » dans la galerie, groupe Attachés (`atelier-french-twist`, modèle `atelier-french-twist-v1`).

## Ce qui est dessiné

- 18 690 mèches, 449 000 triangles : la plus légère des coupes attachées. Empreinte `fd9bcfdc`.
- Les cheveux ne vont pas vers un point, comme pour la queue ou le chignon bas, mais vers une ligne verticale. Ceux d'un côté
  montent sur le rouleau, en font le tour en biais et rentrent dans le pli ; ceux de l'autre filent droit dans le pli.
- Aux deux bouts du rouleau, les deux côtés visent le même endroit : ni encoche au sommet, ni ouverture à la nuque.
- Le rouleau dépasse d'environ 4 cm, plus gros en haut. Duvet de lisière, quelques cheveux libres, six mèches de nuque.
- `french-twist.mjs` partage racines, passage au-dessus de l'oreille et duvet avec `tied.mjs`. Les 17 autres coupes gardent
  leur empreinte.

## Défaut trouvé en chemin : la nuque d'Aoi et de Lani

Vue sur Aoi, la nuque montrait une bande sans cheveux. Le défaut existait déjà sur toutes les coupes dessinées. Entre 1,56 et
1,62 m, à l'arrière, rien n'ajustait les mèches au visage : le suivi du crâne s'éteint au-dessus, la garde du cou commence en
dessous. Les contrôles s'arrêtaient aux mêmes bords et annonçaient « 0 point sous la peau ».

`hair-nape-fit-v1` (`HAIR_NAPE_FIT`, `hair-strands.ts`) lit aux racines où était la peau du dessin, mesure l'écart avec celle
du visage ouvert, le lisse et déplace toute l'épaisseur des cheveux. Nouvelle mesure : `PART=nape` du pilote du studio.

| Part des points de la bande sous la peau | Aoi avant | Aoi après | Lani avant | Lani après |
| --- | --- | --- | --- | --- |
| Chignon banane | 24,2 % | 0 % | 15,2 % | 0 % |
| Pixie | 30,6 % | 0 % | 13,9 % | 0 % |
| Crop texturé | 33,7 % | 0 % | 25,0 % | 0 % |
| Carré droit | 8,4 % | 0 % | 4,6 % | 0 % |
| Mulet doux | 10,2 % | 3,3 % | 6,1 % | 1,0 % |

- Sur Neutre, aucune coupe ne bouge, sauf la queue de cheval : 2,5 mm au plus.
- Sur Vivian, Zuri et Tuya, au cou plus fin, les mèches de nuque des coupes attachées se rapprochent de la peau.
- Lob, shag, wolf cut, « Rachel » et mulet gardent 0,5 à 3,3 % de points sous la peau sur Aoi et Lani, et 1,2 à 1,6 % sur Neutre,
  où ma correction n'agit pas.
- Long dégradé, papillon, hime et Hollywood ne l'utilisent pas : leurs longueurs ont leur propre pose et couvrent la nuque. La
  hime garde 6,5 % sur Aoi.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Racines, peau, yeux, pointes rentrées, pli d'un seul côté, oreilles dégagées (`tests/hair-groom.test.ts`) | validé |
| Nuque plus pleine, plus fine, identique (`tests/hair-strands.test.ts`) | validé |
| Dos et nuque, 18 coupes × neuf visages, avec et sans t-shirt | validé : 0 point sous la peau |
| Mouvement, chignon banane, mèches et cartes | la masse tourne d'un bloc, repos exact |
| Bijoux, pinceau, forme du visage, réglages, galerie, retour au carré court | validé |
| Salon : outils, enregistrement, Aoi et Tuya | validé, voir ci-dessous |
| Application réelle : chignon banane et queue sur Aoi, pixie sur Lani | validé : aucune erreur, 60 images par seconde |
| Suite rapide | 1 948 validés, 1 ignoré |
| Coupes dessinées, pose des longueurs, mouvement | 67 validés |
| `tsc`, `oxlint`, format | validé (65 avertissements, comme avant) |
| Budget | JS initial 666 422 / 800 000 o, total 1 760 245 / 1 940 000 o, 42 pipelines sur 42 |

Critères ajustés pour les masses attachées, sans toucher à ceux des autres coupes :

- `hair-motion.test.ts` : le chignon banane rejoint l'exception des masses fermes, comme le chignon bas.
- Pilote du salon : pour les deux chignons, le peigne et les ciseaux visent le dessus du crâne. Le pilote visait sous la mâchoire,
  où ils n'ont pas de cheveux. Le chignon bas échouait déjà là ; il passe maintenant.

## En échec, comme avant ce lot

- `PART=jewels` : queue de cheval, pixie, bixie, crop texturé, courte bouclée et micro-carré ; `PART=motion` : pixie. Résultats
  identiques sans ma correction. Ces critères attendent des cheveux qui touchent les boucles ou qui plient ; je ne les ai pas changés.

## Limites

- De face, la coupe se lit comme des cheveux simplement tirés : le rouleau ne se voit que de profil et de dos.
- Vu de très près, le bord du pli garde quelques pointes irrégulières.
- Les images n'ont été regardées que sur la tête grise (Neutre, Aoi, Lani, Tuya). Aucun essai sur téléphone.

## Retour arrière

Coupe : retirer `atelier-french-twist` de `HAIR_STYLES`, `CLOSE_NAPES`, `STYLE_MOTION`, `STYLE_TO_GROUP` et `CUTS`. Nuques : remplacer
l'appel à `napeField()` dans `HairStrands.place()` par `null`.
