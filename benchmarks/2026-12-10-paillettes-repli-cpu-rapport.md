# Paillettes du repli CPU — 10 décembre 2026

Demande de l'utilisateur : « comprends l'écart des paillettes de paupière en CPU et WebGL2 ».

## Constat

Sur les paupières, le repli CPU (`?paint=cpu`) et WebGL2 donnaient environ 7 fois moins d'éclats que WebGPU compute :
« Éclats de verre » 35 et 33 contre 237, « Euphoria · Larmes pailletées » 9 contre 132. WebGL2 n'y est pour rien :
il utilise toujours le repli CPU de la peinture, et l'écart était le même avec WebGPU en `?paint=cpu`.

## Cause

Les deux chemins lisent les mêmes coordonnées de peinture et la même règle de calques. La différence venait de
l'encodage RGBA8 de `PaintAtlas.compose().fx` :

- `params.g` portait la taille × la densité, et le fragment la divisait par `glow.a` (densité), deux octets arrondis
  indépendamment ;
- sur une paupière, la couverture des paillettes varie d'un texel à l'autre, donc l'arrondi du rapport aussi
  (environ 1 % pour une densité de 0,6) ;
- or la grille des paillettes vaut `coordonnées × 210 / taille` : 1 % de taille déplace la grille d'environ deux
  cellules par texel, contre 0,6 cellule par texel naturellement ;
- ce gradient parasite gonfle `fwidth`, donc l'empreinte du pixel : le disque de la paillette perd son énergie
  (∝ 1 / empreinte²) et les éclats disparaissent.

Sur le GPU, la taille vient directement de la table des calques : elle est constante dans la zone d'un produit.

## Correction

Rendu seulement, sans changement de modèle de paillettes, de format ni de constante d'éclairage :

- `params.g` porte la taille elle-même et `params.b` la présence de paillettes (255 dès qu'un produit pailleté
  couvre le texel) ; au fragment, `G / B` reste la taille exacte, y compris entre un texel pailleté et un texel nu ;
- `MAKEUP_FX_RENDER.sizeScale` passe de 1,2 à 2,55 : la taille est codée au centième de millimètre, exacte pour les
  tailles du catalogue (0,35 et 0,6 mm). Avec 1,2, 0,6 mm devenait 0,602 mm : la grille différait de celle du GPU et,
  à faible densité, le tirage de paillettes n'était plus le même (sous l'œil d'Euphoria, 15 éclats contre 111).

## Mesures

`scripts/lot30-fx-drive.mjs` avec `EXAMPLE=<look>`, gros plans, [éclats, luminance ajoutée moyenne], ambiance neutre.
Le chemin WebGPU compute n'est pas modifié.

| Look · zone | WebGPU compute | CPU avant | CPU après | WebGL2 après |
|---|---|---|---|---|
| Éclats de verre · paupière | 237 · 0,61 | 35 · 0,20 | 305 · 0,71 | 307 · 0,71 |
| Éclats de verre · sous l'œil | 1 139 · 3,70 | 1 130 · 3,68 | 1 130 · 3,68 | 1 119 · 3,66 |
| Éclats de verre · pochoir | 29 · 0,04 | 27 · 0,11 | 28 · 0,04 | 28 · 0,04 |
| Euphoria larmes · paupière | 132 · 0,27 | 9 · 0,08 | 130 · 0,26 | 134 · 0,26 |
| Euphoria larmes · sous l'œil | 111 · 0,25 | 65 · 0,39 | 137 · 0,34 | 128 · 0,33 |
| Euphoria larmes · pommette +30° | 40 · 0,06 | 4 · 0,02 | 44 · 0,07 | 44 · 0,07 |

Écart restant : la paupière d'« Éclats de verre » donne environ 30 % d'éclats de plus en CPU. La paupière est à 2048
sur le GPU, composée à 1024 puis filtrée sur le CPU : le champ de densité n'a pas le même grain fin.

Contrôles : pilote complet `PROOF_PROFILE=cpu` réussi (`passed: true`, critères historiques compris), 105 tests
(`lot30-atelier-fx`, `eclats-de-verre-style`, `lot41b-euphoria-styles`, pigments), `tsc` sans erreur, `oxlint` propre.
