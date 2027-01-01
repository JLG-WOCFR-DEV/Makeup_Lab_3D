# Nuque d'Aoi et de Lani (1er janvier 2027)

Demande : « corrige la nuque d'Aoi et Lani ». Des mèches passaient sous la peau.

## Causes

1. **Quatre coupes longues** (`atelier-hollywood`, `atelier-long-layers`, `atelier-butterfly`, `atelier-hime`) : la pose sur la nuque (`hair-nape-fit-v1`) ne s'appliquait pas aux coupes couchées sur le buste. Elles gardaient la nuque de MakeupNeutral.
2. **Cinq coupes aux épaules** (`atelier-lob`, `atelier-shag`, `atelier-wolf-cut`, `atelier-rachel`, `atelier-mullet`) : sur une épaule plus haute, les pointes se relèvent à la verticale et entraient dans la base du cou.
3. Le contrôle `PART=nape` affichait ses nombres **sans jamais échouer** : le défaut est passé inaperçu.

## Ce qui change (`hair-strands.ts`)

- Toute coupe dessinée suit la nuque du visage ouvert, puis se pose sur les épaules ou le buste. Constantes de `hair-nape-fit-v1` inchangées.
- `hair-nape-clear-v1` : après les épaules, un point encore sous la peau ressort juste au-dessus. Un point libre ne bouge pas.
- `PART=nape` échoue dès qu'un point d'une coupe dessinée passe plus de 0,3 mm sous la peau. Ajouté à la recette complète (« nuque, rien sous la peau »).

## Mesures

Points contrôlés sous la peau, et le plus profond :

| | Aoi avant | Lani avant | Après |
|---|---|---|---|
| Quatre coupes longues | 3,9 à 6,5 %, 8,6 mm | 1,7 à 2,4 %, 3,1 mm | 0 |
| Cinq coupes aux épaules | 2,1 à 3,4 %, 6,0 mm | 0,5 à 1,3 %, 9,6 mm | 0 |

- Gain lié : sur Zuri, Vivian, Ada et Tuya, des racines des quatre coupes longues flottaient à 3 à 7 mm de la peau ; il reste 0,3 mm au plus (95 % des racines).
- MakeupNeutral : la pose sur la nuque ne déplace rien (0 mm).
- Aucun coût par image : tout se fait à la pose de la coupe.
- Sur tête grise (Aoi, Lani, Zuri), silhouettes sans pli. La différence se voit peu : les cheveux du dessus couvrent la nuque.

## Contrôles

- **Validé** : nuque sur les 22 coupes dessinées et les neuf visages, 198 sur 198 ; le dos reste libre sur les neuf visages (quatre coupes longues).
- **Validé** : mouvement et repos exact (quatre coupes longues) ; bijoux (neuf coupes) ; ces deux contrôles sur MakeupNeutral seulement.
- **Validé** : recette rapide 11/11 ; budget, salon, pinceau avant la coiffure, creux 12/12.
- **Validé** : tests cheveux ; le nouveau test échoue sans la correction des coupes longues. `hair-nape-clear-v1` n'a pas de test isolé : il est couvert par `PART=nape`.
- **Non exécuté** : bijoux sur Aoi et Lani, le reste de la recette complète, téléphone physique.

## Retour arrière

Dans `hair-strands.ts` : ne calculer `this.nape` que sans `drape`, et retirer l'appel à `clearNape()`.
