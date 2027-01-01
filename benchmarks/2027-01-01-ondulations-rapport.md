# Grandes ondulations arrondies (`strand-curve-v1`, 1er janvier 2027)

Demande : « arrondis les grandes ondulations ».

## Cause

Les fichiers de mèches ne gardent que les points utiles de chaque courbe, reliés par des segments droits. Sur un grand cran, ces segments se voient : `atelier-hollywood` a 17 angles de plus de 15° par mèche, `atelier-ponytail` 12, la plupart des autres coupes 1 ou 2.

## Ce qui est livré

- `hair-strand-curve.ts` : au chargement, une courbe passe par les mêmes points. **Aucun point d'origine ne bouge** ; d'autres s'ajoutent là où la mèche tourne de plus de 12°, et seulement si elle se voit de l'extérieur.
- Deux coupes : `atelier-hollywood` et `atelier-ponytail`. Les autres gardent exactement leurs points.
- Fichiers inchangés, aucun réglage, aucun shader, aucune texture.
- Une coiffure du salon déjà enregistrée garde ses propres points : elle ne change pas.

## Mesures

| | `atelier-hollywood` | `atelier-ponytail` |
|---|---|---|
| Écart médian au dessin d'origine, toutes mèches arrondies | 0,27 → 0,07 mm | 0,26 → 0,09 mm |
| Points | 620 653 → 689 128 (+11 %) | 345 884 → 395 761 (+14 %) |
| Mémoire | 84 → 93 Mo | 47 → 53 Mo |
| Chargement | +0,1 s | +0,1 s |
| Coût par image, gros plan | +1,0 ms (quartiles 0,6 à 1,4) | +0,5 ms (0,2 à 0,5) |
| Coût par image, trois quarts | +2,6 ms, **peu fiable** (−1,0 à 6,5) | +0,5 ms (0,1 à 0,8) |

1080p, par paires, charge du Mac entre 1,6 et 2,0. L'arrondi a donc un coût réel, d'environ 1 ms sur la coupe Hollywood.

Image avant/après sur tête grise : `output/hair-groom/ondulations-avant-apres.png` (locale, hors git).

## Essais écartés

- Arrondir toutes les mèches, même cachées : +4 ms par image et +70 Mo, sans différence visible.
- `atelier-low-bun` : 12 angles par mèche aussi, mais aucune différence visible.

## Contrôles

- **Validé** : six tests (`tests/hair-strand-curve.test.ts`) : points d'origine gardés au bit près et dans l'ordre, angles réduits, mèches droites et cachées intactes, même résultat à chaque calcul. 505 tests cheveux verts.
- **Validé** : recette rapide 11/11 ; budget, courant d'air, creux, guide du creux et salon 11/11 ; traits au démarrage et pinceau avant la coiffure (bureau, mobile à froid) 3/3.
- **Validé** sur les deux coupes : mouvement et repos exact, bijoux, galerie, rechargement ; arrière et nuque mesurés sur les neuf visages.
- **Non exécuté** : le reste de la recette complète, téléphone physique.

## Défaut trouvé, non causé par ce lot

À la nuque d'Aoi, quelques mèches de `atelier-hollywood` passent sous la peau, jusqu'à 8 mm : 3,6 % des points contrôlés sans l'arrondi, 3,9 % avec. Lani en a un peu aussi (1,7 %, 2,5 mm), mesurée avec l'arrondi seulement. Non corrigé ici.

## Retour arrière

Vider `ROUNDED` dans `hair-strand-curve.ts` : les points d'origine reviennent au bit près.
