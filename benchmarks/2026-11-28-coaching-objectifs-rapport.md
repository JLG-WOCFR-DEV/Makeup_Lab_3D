# Coaching à plusieurs objectifs — 28 novembre 2026

Demande : reste ouvert de L5.1 (`benchmarks/2026-11-28-lot5-pedagogie-rapport.md`) : plusieurs objectifs par étape (contour puis estompe, par exemple) et contrôle de la direction du geste. Guide d'interface : ni look, ni projet, ni préférence ne changent.

## `coach-goals-v2` (`coach-goals.ts`)

- `COACH_PLANS` : un plan par étape de maquillage, avec un titre, une vue, un conseil et une liste **ordonnée** d'objectifs.

  | Étape | Objectifs |
  | --- | --- |
  | Teint | du centre vers l'extérieur (dépôt, sens `outward`), puis fondre les bords (estompe) |
  | Sculpter | remonter sur la pommette (dépôt, `upward`), puis estomper le bord (estompe) |
  | Crayon & gel | traits vers la queue (`outward`), puis les deux sourcils (`everyRegion`) |
  | Yeux | au ras des cils (dépôt), puis estomper vers le creux (estompe, `upward`) |
  | Mascara | zigzag à la racine (`zigzag`), puis les deux yeux (`everyRegion`) |
  | Lèvres | les deux lèvres (`everyRegion`) |

- `objectiveMet(look, from, to, objectif, étape)` juge les gestes `[from, to[`. Un geste compte s'il n'efface pas, s'il a le bon mode quand l'objectif l'impose, s'il est fait avec un produit de l'étape (`makeupStepOf`), dans une région de l'objectif, et avec la bonne manière.
- `everyRegion` additionne les gestes jusqu'à ce que chaque région en ait reçu un. Un objectif ne réutilise jamais les gestes de l'objectif précédent : la carte avance son point de départ à chaque objectif atteint.
- `strokeMotion()` lit les échantillons du geste :
  - `outward` : |u − 0,5| augmente de plus de 0,004 ;
  - `upward` : v augmente de plus de 0,004 (en UV canoniques, v monte) ;
  - `zigzag` : au moins trois changements de sens latéral, mesurés perpendiculairement à l'axe du geste. C'est la même mesure que la règle de recette `yeux.mascara-zigzag`.
- `COACH_GOALS` et `strokeMeetsGoal()` (v1) restent exportés tels quels.

## Carte (`CoachCard.tsx`)

- La liste des objectifs est numérotée. Les objectifs atteints sont cochés, l'objectif en cours est marqué (`aria-current="step"`). La carte affiche l'instruction de l'objectif en cours et « Objectif n sur N ». Le statut est annoncé (`role="status"`).
- Une fois le dernier objectif atteint, la carte affiche « Étape réussie ». « Recommencer l'exercice » repart du premier objectif, à partir du geste suivant.
- Le reste ne change pas : ouverture non modale, cadrage, pointillés temporaires sans réécrire la préférence, fermeture sans effet sur l'étude, aucun dépôt automatique.

## Vérifications

- `tests/coach-goals.test.ts` (3 tests) :
  - les plans couvrent des étapes du parcours, avec des objectifs distincts ;
  - blush : un geste qui descend ne valide pas la pose, un geste qui remonte la valide ; l'estompe exige l'estompeur ;
  - mascara : un tracé droit ne fait pas de zigzag, un aller-retour en fait un ; les deux yeux exigent deux gestes, un par œil ; un autre produit ou un effacement ne comptent pas.

- `scripts/lot5-guidance-drive.mjs`, étendu : bundle figé, Chrome for Testing sans écran, profil jetable, Asha, étape Teint, charge 46 à 65.
  - L'ouverture fait passer les pointillés de `off` à `product`.
  - Un vrai glisser vers l'extérieur de la joue donne 2 gestes et « Objectif 2 sur 2 ».
  - Touche `S` (Estomper), puis un glisser : 4 gestes. Les deux objectifs sont cochés et la carte affiche « Étape réussie ».
  - À la fermeture, les pointillés reviennent à `off`.
  - Le rejeu pas à pas, les badges et le bilan du lot 5.1 donnent les mêmes résultats qu'avant. Aucune erreur de console.

Ce sujet a été traité avant les paillettes et la suite du découpage de `studio.ts`, contrairement à l'ordre demandé. Il a été fait pendant les longues mesures du démarrage, parce qu'il ne touche ni le rendu ni le moteur.

## Laissé ouvert

- Les seuils de sens (0,004 UV) sont des repères d'interface, non calibrés.
- L'objectif « estomper le bord » ne vérifie pas que l'estompe reste sur le bord plutôt que sur le cœur.
