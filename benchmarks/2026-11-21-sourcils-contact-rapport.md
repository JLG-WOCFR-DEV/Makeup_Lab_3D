# Poils de sourcils posés sur la peau et allongés — 21 novembre 2026

Remarque de l’utilisateur : les poils de sourcils sont trop courts et ne touchent pas la peau.

## Cause (mesurée sur MakeupNeutral)

`epic-brow-cards-v1` (`scripts/prepare-brow-fit.mjs`) recentre les gabarits Epic sur les repères du sourcil, puis garde la hauteur de chaque sommet au-dessus de la peau, bornée entre 0,25 et 2,5 mm. Une fois translatées, les cartes flottent loin de la peau.

| Style | Hauteur médiane de la racine de chaque carte avant borne | Longueur médiane d’une carte |
| --- | ---: | ---: |
| Naturels | env. 3 mm | 9,2 mm |
| Fins | 3,5 mm | 8,4 mm |
| Très fins | 3,2 mm | 6,1 mm |
| Arqués | 3,3 mm | 6,5 mm |
| Fournis | 6,2 mm | 8,3 mm |
| Épais | 6,3 mm | 5,3 mm |

La borne supérieure s’appliquait donc à presque tous les sommets. La nappe était aplatie à 2,5 mm de la peau, racines comprises : aucun poil ne sortait de la peau. Aplatis, les poils paraissaient aussi plus courts. L’échelle latérale, comprise entre 0,94 et 1,06, ne raccourcit pas les cartes.

## Correction : `brow-fit-v2`

`node scripts/prepare-brow-fit.mjs --fit v2 <visages>` traite chaque carte, c’est-à-dire chaque composante connexe de triangles :

1. La racine de la carte est son sommet le plus bas. La carte est allongée de 25 % depuis cette racine (`lengthScale` 1,25).
2. La hauteur repart de la peau : 0,05 mm à la racine, plus la moitié du relief propre de la carte (`rise` 0,5), dans la limite de 1,2 mm (`maxMm`).
3. La liaison UV0 et la normale de chaque visage sont inchangées.

Le script écrit `brows/brows.v2.json` et de nouveaux binaires nommés par leur empreinte, pour les neuf visages. `brows.json` et les binaires v1 restent intacts, pour comparaison et pour les bancs qui les lisent. `loadBrows()` prend la v2 et retombe sur la v1 si le fichier est absent (404). `parseBrowFit()` refuse un ajustement aux paramètres inconnus. Les cartes, les textures, le shader, le gel, le crayon et le look ne changent pas.

## Preuves

- `tests/brow-fit-v2.test.ts`, deux contrôles :
  - Fichiers : neuf visages × six styles, avec intégrité des binaires, même nombre de sommets que la v1 et fichiers distincts. Un paramètre altéré est refusé.
  - Hauteurs sur MakeupNeutral (Naturels et Fournis) : racine médiane des cartes à moins de 0,15 mm de la peau en v2, contre plus de 1,5 mm en v1. Aucune pointe au-delà de 1,2 mm.
- Captures de profil dans le vrai studio (`scripts/brow-profile-capture.mjs`, `output/brow-fit-v2-2026-11-21/profil/`).
  - En v1, la nappe décolle de l’arcade et sa silhouette dépasse le contour du front.
  - En v2, les poils sont couchés sur la peau. De face, ils sont plus longs et le corps du sourcil plus fourni.
- La suite complète passe (1 797 tests).

## Limites

- **Racine** : la racine est déduite du sommet le plus bas de chaque carte, et non du canal racine-pointe de l’atlas. Une carte dont la pointe serait plus basse que la racine serait ancrée par sa pointe.
- **Allongement** : il est uniforme. Il ne suit pas une longueur anatomique par zone (tête, corps, queue).
- **Bancs non relancés en v2** : la couverture de la bande du gel (`BrowMapping`) et le coiffage au goupillon sont qualifiés sur la v1 par leurs tests. Leur calcul au chargement suit la géométrie v2, mais les pourcentages de couverture n’ont pas été remesurés.
- **Morphologie et visages** : les autres visages reçoivent la même liaison. Seul MakeupNeutral a été inspecté visuellement.
