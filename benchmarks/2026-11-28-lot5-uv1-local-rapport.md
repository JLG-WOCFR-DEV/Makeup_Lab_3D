# Lot 5 — Correctif UV1 local de la peau MetaHuman : prototype hors ligne et plan — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 5. Il s'agit d'un correctif local et versionné des zones repliées de l'UV1 de la peau, réservé aux nouvelles études, sans toucher aux looks enregistrés, à UV0, à la géométrie ni aux indices. Consigne : si le correctif exige un format trop invasif, livrer seulement un prototype mesuré et un plan. **C'est le cas : rien n'est activé.** Aucun asset, look, mapping ni code du studio ne change.

## 1. Correction de l'étude précédente

`scripts/uv1-bijective-metahuman.mjs` soude les sommets par position et prenait comme représentant UV la **première** instance de chaque sommet soudé. Cette instance est parfois non projetée (UV1 = −1, soit (−1 ; 2) une fois V inversé). Quelques sommets étaient donc placés hors de l'atlas, et leurs triangles géants « recouvraient » des centaines d'autres. C'était aussi le « sommet aberrant » à 3 813 texels du plongement de Tutte global. Le représentant est maintenant pris sur une instance projetée. Le même correctif est appliqué au nouveau script.

| UV1 actuel de MakeupNeutral | Étude du 28 novembre (`2026-11-28-lot5-uv1-bijectif-rapport.md`) | Corrigé |
| --- | ---: | ---: |
| Triangles retournés | 47 | **38** |
| Triangles qui se recouvrent (paires) | 893 (1 623) | **157 (154)** |
| Triangles écrasés sous 5 % de leur aire | 86 | 79 |
| Distorsion d'aire | 0,256 | 0,249 |
| Tutte global : distorsion d'aire / décalage médian / max | 0,505 / 32 / 3 813 texels | 0,505 / 32 / **85** texels |

Les replis réels se trouvent aux coins des yeux (paquets UV 0,60/0,60, 0,40/0,60, 0,65–0,70/0,65, 0,30/0,65), aux commissures (0,40–0,60/0,30) et aux ailes du nez (0,40/0,45, 0,60/0,45–0,50). Ils sont beaucoup plus rares qu'annoncé : environ 0,8 % des triangles maquillables (182 sur 21 737), et non 4 %. Les conclusions de l'étude précédente sur le Tutte global restent valables.

## 2. Prototype local (`scripts/uv1-local-repair.mjs`)

- Triangles fautifs : retournés (orientation opposée à la majorité pondérée par l'aire 3D) ou recouvrant un triangle non voisin.
- Paquet : sommets des triangles fautifs agrandis de R anneaux (R = 1, 2, 3, 4, 6, 8, 12, en recommençant sur ce qui reste). Le bord du paquet est figé à l'UV1 actuel. L'intérieur est replacé par Tutte : poids de valeur moyenne symétrisés, gradient conjugué préconditionné, départ à l'UV actuel. Tous les sommets hors paquet gardent leur UV1 au bit près.
- **Bords des trous figés (variante par défaut) : échec.** Le nombre de triangles fautifs passe de 182 à 1 326 sur MakeupNeutral. Les replis touchent les bords des yeux, des narines et de la bouche : figer ces bords fige le repli lui-même, et Tutte ne garantit rien sur un bord non convexe.
- **Trous bouchés (`HOLES=fill`) : convergence.** Chaque trou reçoit un sommet virtuel au barycentre de son bord, comme dans l'étude globale. Seul le bord extérieur reste figé, les bords des trous peuvent bouger.

| Visage (`HOLES=fill`) | Fautifs avant → après | Retournés / recouvrements après | Sommets déplacés | Décalage médian / p95 / max (texels) | Distorsion d'aire |
| --- | --- | --- | ---: | --- | --- |
| MakeupNeutral | 182 → 4 | 1 / 3 | 2 805 (25 %) | 10,3 / 25,4 / 32,2 | 0,249 → 0,266 |
| Aoi | 182 → 4 | 1 / 3 | 2 523 (23 %) | 9,9 / 24,6 / 29,1 | 0,238 → 0,242 |
| Lani | 182 → 7 | 1 / 6 | 2 810 (25 %) | 11,2 / 32,6 / 40,9 | 0,268 → 0,276 |
| Zuri | 182 → 4 | 1 / 3 | 2 832 (25 %) | 10,5 / 26,4 / 35,5 | 0,269 → 0,291 |

- Les quatre visages ont exactement les mêmes replis : le transfert `transfer-canonical-mapping.py` apparie par UV0, donc les défauts de l'UV1 de MakeupNeutral se recopient tels quels.
- La convergence n'est pas monotone : le nombre de fautifs remonte aux paquets de 1 à 3 anneaux avant de chuter. Il reste un triangle retourné et 3 à 6 recouvrements. Le correctif n'est donc pas encore bijectif.
- **Il n'est pas local au sens demandé** : un quart des sommets de la peau bouge, de 10 texels en médiane, autour des yeux et de la bouche. Les trois quarts restants sont intacts au bit près, dont les joues, le front, le menton et le cou.

## 3. Pourquoi ce n'est pas activé

Le passer en production demanderait :

1. **Un nouveau contrat de look** (v0.23 ou au-delà) qui porte la version de mapping, par exemple `skin-uv1-repair-v1`. Les études existantes gardent l'UV1 actuel : chaque geste enregistré porte des UV de l'atlas canonique, qui pointeraient ailleurs sur la peau si le mapping changeait.
2. **Aucune réécriture de l'attribut `uv1`** : anneaux, bijoux et `worldPoint` en dépendent (AGENTS, « Visage vivant »). La peau est déjà à 8 tampons de sommets : pas d'attribut supplémentaire. La seule voie est l'attribut `lidUV` (vec4), qui porte déjà « l'UV prolongé » lu par `paintCoordinates` / `surfacePaintUV`. Il est calculé sur CPU au chargement (`face-motion-rig.ts`, `alar-mapping.ts`). Le correctif y entrerait comme un fichier latéral creux (indices et UV des 2 800 sommets déplacés, contrôlé par hash), appliqué seulement quand l'étude ouverte porte la nouvelle version, puis retiré au retour sur une étude ancienne.
3. **Une revue des régions** : le masque et les grilles restent en espace atlas et ne changent pas, mais la peau des coins des yeux et des commissures changerait de cellule, donc parfois de région (paupière, lèvres, teint). Il faut vérifier `regionAt` sur les nouveaux emplacements.
4. **La requalification** de tout ce qui lit les coordonnées de peinture : picking et `paintWorldPoint`, alar (`alar-mapping-v1`), bord du front (`skin-boundary-v1`), contours pointillés, lecture CPU = GPU (`density-qualification`, `pigment-qualification`), historique et archives. L'essayage photo n'est pas concerné : il lit l'UV canonique de MediaPipe.
5. **Un correctif réellement bijectif** : il reste 4 à 7 triangles fautifs. Il faut une optimisation sans retournement (barrière d'injectivité de type SLIM ou échafaudage) partant de ce résultat, avec un paquet plus serré.

Ce coût dépasse un point de lot. Le gain visible se limite à des dépôts qui « sautent » sur 0,8 % des triangles de la peau, aux coins des yeux, aux commissures et aux ailes du nez.

## Vérifié

- Scripts en lecture seule ; `git status` ne montre aucun asset ni mapping modifié.
- Résultats bruts : `output/lot5-uv1/local-{neutral,neutral-fill,aoi-fill,lani-fill,zuri-fill}.json`, `output/lot5-uv1/metahuman-corrige.json`.
- Durée : environ 2 minutes par visage (Node, un cœur). Charge du Mac : 6 à 17.

## Laissé ouvert

- Optimisation sans retournement après le Tutte local, pour atteindre 0 fautif avec moins de sommets déplacés.
- Ada, Aera, Asha, Tuya et Vivian ne sont pas mesurés ; on attend les mêmes 182 triangles fautifs, puisque leur UV1 vient du même transfert.
- Correction à la source : refaire le transfert frontal (`transfer-canonical-mapping.py`) avec une projection locale aux coins des yeux. Ce serait aussi un nouveau mapping versionné.
