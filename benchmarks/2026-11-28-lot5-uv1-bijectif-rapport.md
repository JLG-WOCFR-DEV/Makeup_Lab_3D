# Lot 5.2 — Étude d'un mapping UV1 bijectif (hors ligne) — 28 novembre 2026

Demande : terminer le lot 5, sujet 6. Prototype hors ligne seulement : **ni le look courant, ni le mapping utilisé, ni aucun asset ne changent.** Deux scripts en lecture seule, sans dépendance :
- `scripts/uv1-bijective-study.mjs` : maillage canonique MediaPipe (468 sommets, 898 triangles) ;
- `scripts/uv1-bijective-metahuman.mjs` : UV1 réellement peint de la peau MetaHuman (`makeup-neutral.eeb593114cfd.glb`, primitive de peau, V inversé comme dans le studio, sommets soudés par position pour retrouver la connectivité malgré les coutures d'UV0).

Mesures : triangles retournés (signe opposé à l'orientation majoritaire pondérée par l'aire 3D), paires de triangles non voisins qui se recouvrent (grille + axes séparateurs), distorsion d'aire (moyenne pondérée de |log(rapport d'aire normalisé)|), quantiles du rapport d'aire, déplacement des sommets dans l'atlas 1024².

## 1. Maillage canonique : l'UV1 est déjà injectif

| | Actuel | Tutte, cercle | Tutte, bord actuel | Tutte cercle + ARAP sans retournement |
|---|---|---|---|---|
| Retournés / recouvrements | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Distorsion conforme moyenne (max) | 1,24 (35,2) | 1,28 (4,4) | 1,12 (5,0) | 1,11 (31,5) |
| Distorsion d'aire | 0,098 | 0,142 | 0,135 | 0,071 |
| Étirement p99 | 1,78 | 1,39 | 1,43 | 1,20 |
| Déplacement médian / p95 (texels) | — | 24 / 41 | 12 / 38 | 12 / 32 |

Le canonique n'a qu'un bord (36 sommets) : yeux et bouche sont triangulés. Son UV1 n'a aucun repli. Une relaxation ARAP (30 itérations, pas refusé s'il retourne un triangle) réduit la distorsion d'aire de 28 % et l'étirement p99 de 1,78 à 1,20, en déplaçant les sommets de 12 texels en médiane. Le gain est réel mais ne corrige aucun défaut de bijectivité.

## 2. Peau MetaHuman : les replis viennent du transfert frontal

- Partie maquillable (trois sommets projetés) : 21 737 triangles, une seule composante (11 202 sommets soudés), aucune arête non manifold ni sommet « papillon », un bord extérieur et 9 trous (yeux, narines, bouche, etc. : 129, 74, 74, 38, 37, 36, 36, 22, 22 sommets).
- **UV1 actuel : 47 triangles retournés (0,06 % de l'aire) et 893 triangles qui se recouvrent (1 623 paires).** 86 triangles sont écrasés sous 5 % de leur aire moyenne. Les recouvrements se groupent autour de (0,60 ; 0,60), (0,45 ; 0,45), (0,50 ; 0,50), (0,40 ; 0,60), (0,55 ; 0,55) : coins des yeux, ailes du nez, sillons. Une même cellule de l'atlas y peint deux endroits de la peau. 6 sommets soudés portent deux UV1 différents (coutures).
- **Plongement de Tutte** (bord extérieur sur un cercle par longueur d'arc 3D, trous bouchés par un sommet virtuel, poids de valeur moyenne symétrisés, gradient conjugué en 584 itérations) : **0 retourné, 0 recouvrement**. En contrepartie : distorsion d'aire 0,505 (contre 0,256), 299 triangles écrasés sous 5 %, déplacement médian 32 texels, p95 69. Le maximum (3 813 texels) signale au moins un sommet aberrant, non analysé.
- Premier essai avec les poids bruts : le gradient conjugué n'a pas convergé (matrice non symétrique) et le résultat était faux (10 389 retournés). Les poids symétrisés restent positifs : la garantie de Tutte-Floater tient.

## Conclusion

- Un UV1 bijectif est **possible** pour la peau MetaHuman avec un plongement de Tutte, mais au prix d'une distorsion doublée et d'un déplacement qui invaliderait tous les looks enregistrés : chaque geste porte des coordonnées UV1.
- La voie raisonnable serait un **nouveau mapping versionné** pour les nouvelles études seulement, avec un dépliage qui part de l'UV1 actuel et ne corrige que les zones repliées (Tutte local sur les paquets de recouvrement, bord figé, puis ARAP sans retournement), afin de garder le reste au texel près. Les 893 triangles concernés font environ 4 % de la partie maquillable.
- Ce mapping exigerait : un nouveau contrat de look, un transfert pour les neuf visages, la reconstruction des masques et des grilles de régions sur cet atlas, et la requalification CPU/GPU. Rien de cela n'est engagé.

## Laissé ouvert

- Tutte local sur les seuls paquets repliés, puis ARAP : non implémenté.
- Les huit autres visages ne sont pas mesurés (même transfert, probablement les mêmes zones).
- Le sommet aberrant du plongement global n'est pas analysé.
- Résultats bruts : `output/lot5-uv1/etude.json` et `output/lot5-uv1/metahuman.json`.
