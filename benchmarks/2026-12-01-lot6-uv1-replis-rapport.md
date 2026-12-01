# Lot 6 — Peau repliée : correctif local de l'UV de peinture (`skin-uv1-repair-v1`, MakeupLook v0.24) — 1er décembre 2026

Demande : activer la correction de la peau repliée préparée au lot 5 (`2026-11-28-lot5-uv1-local-rapport.md`), réservée aux nouvelles études. **Activé.** Les études et looks existants gardent leur mapping et leurs pixels au bit près.

## 1. Ce qui était réellement replié

Le lot 5 mesurait l'UV1 seul (182 triangles fautifs). Le studio peint pourtant sur `lidUV` : UV1, plus le prolongement des plis de paupière de `face-motion-v1` (1 253 sommets), plus les poches alaires d'`alar-mapping-v1` dès qu'une étude porte la finition de bord. Mesuré sur cet UV réel :

| MakeupNeutral | Triangles peignables | Retournés | Recouvrants | Fautifs | Aire 3D fautive |
| --- | ---: | ---: | ---: | ---: | ---: |
| UV1 seul (référence du lot 5) | 21 737 | 38 | 157 | 182 | 0,24 % |
| UV1 + paupière | 22 866 | 166 | 594 | 627 | 0,74 % |
| UV1 + paupière + raccord alaire (nouvelle étude) | 23 012 | 207 | 778 | **801** | 1,15 % |

Le prolongement de paupière et le raccord alaire ajoutent l'essentiel des replis (584 des 627 fautifs touchent un sommet prolongé). Les neuf visages ont les mêmes replis à ±3 triangles.

## 2. Correctif (`scripts/prepare-paint-uv-repair.mjs`, `scripts/paint-uv-repair/`)

- Hors ligne, par visage, sur l'UV de peinture d'une nouvelle étude reconstruit à l'identique du studio (`paint-mesh.mjs` : lidUV de `bindLidUV`, portage exact de `prepareAlarMapping`).
- Paquets = triangles fautifs agrandis d'un anneau. Bord du paquet, bord extérieur et coutures figés au bit près. Les trous sont bouchés pour qu'un bord ne puisse pas passer sur l'autre rive : yeux et narines par découpage en oreilles dans l'UV d'origine, bouche (bord non étoilé, non simple en 3D) par un éventail depuis un sommet virtuel libre à barrière adoucie (ε ≥ 0,1).
- Énergie sans retournement de Garanzha et al. (2021), ε décroissant, L-BFGS. Référence : le triangle d'origine s'il est sain, sinon sa forme 3D à l'échelle locale de l'atlas. Les sommets déplacés de moins de 0,25 texel reviennent ensuite à leur valeur d'origine exacte si leurs triangles restent directs.
- Contrôle final sur les valeurs Float32 stockées, avec et sans raccord alaire. Le script refuse d'écrire un visage qui garde un triangle fautif.
- Sortie additive à côté des assets (ignorés par git) : `paint-uv-repair.json` (modèle, empreintes du GLB et du bake face-motion, nombre de sommets, taille, SHA-256, statistiques) et `paint-uv-repair.<sha12>.bin` (indices Uint32, u, v Float32 en convention glTF, drapeau poche alaire). 12 à 12,5 Ko par visage.

| Visage | Fautifs avant → après | Nœuds déplacés | Instances écrites (dont poches) | Décalage médian / p95 / max (texels 1024²) | Distance min. au bord extérieur |
| --- | --- | ---: | ---: | --- | ---: |
| MakeupNeutral | 801 → 0 | 557 (4,75 %) | 772 (53) | 1,11 / 6,40 / 14,86 | 18 anneaux |
| Vivian | 802 → 0 | 560 (4,78 %) | 773 (53) | 1,21 / 6,31 / 14,59 | 18 |
| Aoi | 801 → 0 | 561 (4,79 %) | 773 (53) | 1,25 / 6,17 / 14,61 | 18 |
| Lani | 804 → 0 | 563 (4,80 %) | 773 (53) | 1,26 / 6,11 / 14,45 | 18 |
| Zuri | 799 → 0 | 558 (4,76 %) | 769 (53) | 1,25 / 6,43 / 14,81 | 18 |
| Aera | 802 → 0 | 553 (4,72 %) | 761 (53) | 1,29 / 6,61 / 14,40 | 18 |
| Asha | 802 → 0 | 557 (4,75 %) | 767 (53) | 1,25 / 6,50 / 15,08 | 18 |
| Ada | 799 → 0 | 554 (4,73 %) | 763 (53) | 1,13 / 6,38 / 14,76 | 18 |
| Tuya | 799 → 0 | 566 (4,83 %) | 780 (53) | 1,19 / 6,10 / 14,22 | 18 |

Comparé au prototype « trous bouchés » du lot 5 (2 805 sommets, 25 %, médiane 10,3 texels, 4 fautifs restants sur l'UV1 seul), le correctif déplace cinq fois moins de sommets, neuf fois moins loin, et ne laisse aucun triangle fautif sur l'UV réel. Variantes écartées : bords de trous figés (échec), bouche laissée ouverte (50 recouvrements de lèvres restants), éventail figé limité aux triangles directs (97 restants), barrière virtuelle ε = 1 (passe à 6 anneaux, 682 nœuds). Calcul : 17 à 90 s par visage sous une charge de 400 à 490.

Le collier du front (`skin-boundary-v1`) n'est pas touché : aucun sommet déplacé à moins de 18 anneaux du bord extérieur.

## 3. Format et activation

- **MakeupLook v0.24** = v0.22 (profil mascara inclus) + `paintMapping: { model: 'skin-uv1-repair-v1' }` exigé (`packages/domain/src/paint-mapping.ts`, schéma `makeup-look.v0.24.schema.json`). **Un autre agent prend v0.23 en parallèle : renuméroter à la fusion si nécessaire** ; le marqueur `paintMapping` porte le sens, pas le numéro.
- `paintMappingLook()` ne promeut qu'une étude v0.21 sans geste ni nettoyage. Le studio ne l'appelle que dans `emptyStudy()` et seulement avec l'option `paintMapping: 'skin-uv1-repair-v1'`, passée par App. Option absente : aucun changement, donc les anciens bancs créent toujours des v0.21. Aucune conversion d'une étude peinte.
- Les listes de versions (parseurs, promoteurs, capacité, îlot périphérique, surface continue, coiffage, archive 96 Mio, profil mascara) incluent v0.24. `boundaryKeys()` ajoute le marqueur à la clé seulement s'il est présent : les clés des anciennes études ne changent pas. Le mapping n'est pas une entrée du solveur ; le test d'archive vérifie que le même journal donne les mêmes champs au bit près avec ou sans marqueur.
- Studio : `loadPaintUVRepair()` (`apps/web-studio/src/paint-uv-repair.ts`) charge le fichier après `bindLidUV`, contrôle modèle, empreintes, taille, SHA-256 et domaine. S'il manque ou ne correspond pas (par exemple sans bake face-motion), `paintUVRepairError` le dit et la peau garde son mapping. `syncSkinBoundary()` applique `setPaintUVRepair(hasPaintMapping(look))` à chaque changement d'étude ; `snapshot.paintMapping` vaut `applied`, `fallback` ou `off`.
- `setPaintUVRepair()` réécrit seulement u, v de `lidUV` pour les sommets déplacés, et `alarUV` pour les poches (recopié dans `lidUV` par `setAlarMapping`, qui mémorise maintenant son état). Le retrait restaure les valeurs relevées à la première activation. `uv1`, UV0, géométrie, indices, morphs, masques et grilles ne changent pas. Aucun tampon de sommet ni texture supplémentaire : le shader lit déjà `lidUV`. Le picking, `paintWorldPoint` et `screenPoint` lisent les attributs vivants et suivent sans autre changement.

## 4. Revue des régions

Le masque et les grilles restent en espace atlas. Un sommet déplacé peut changer de cellule, donc parfois de région (`regionAt`, masque v8) : 14 à 29 instances sur 761 à 780 selon le visage (1,8 à 3,8 %), le long des frontières. Le cas le plus fréquent est teint → ouverture (5 à 20 instances), aux coins des yeux : ces quelques points d'un pli caché œil ouvert ne reçoivent plus le maquillage de la cellule du teint qu'ils partageaient avec une autre peau. Viennent ensuite quelques échanges lèvre supérieure / inférieure / ouverture aux commissures (2 à 5). Détail : `output/lot6-uv1/regions.json`.

## 5. Qualification

- **UV de peinture réel dans le studio** (bundle figé, Chrome for Testing sans écran, profil jetable, MakeupNeutral) : nouvelle étude en v0.24, `paintMapping: applied`, 0 triangle fautif sans et avec raccord alaire. Smoky (v0.21) chargé tel quel : 801 fautifs (207 retournés, 778 recouvrants), `paintMapping: off`. Même journal marqué v0.24 : 0. Rouvrir le smoky v0.21 rend un `lidUV` identique au bit près (empreinte SHA-256).
- **Historique** : six annulations puis trois rétablissements sur l'étude v0.24, empreintes des champs identiques avec et sans cache de rejeu ; retour à l'état final identique. **Projet** : `captureProject` puis `loadProject` gardent v0.24, le marqueur appliqué et les champs au bit près. **Archive `.makeup`** : `encodeProject` / `openProject` (Vitest) gardent le look et les champs au bit près.
- **Trois moteurs** : WebGPU compute, CPU sur WebGPU (`?paint=cpu`) et WebGL2 (`?backend=webgl`) passent tous les contrôles ci-dessus avec les mêmes chiffres (801 → 0, retour au bit près, historique et projet exacts, aucune erreur de page). Gros plans : vue yeux 2 651 à 2 653 pixels changés en CPU et WebGL2 (au plus 23/255), vue bouche au plus 4/255.
- **CPU = GPU** : `density-qualification` réussi (composition alpha et Kubelka-Munk 0/255, peau 0, paillettes 0, champs 1,2e-6) ; `pigment-qualification` réussi (0/255 sur alpha, pigments et peau). Ces bancs travaillent en espace atlas : ils confirment que rien n'a bougé côté champs et composition.
- **Looks existants au pixel près** : bundle de `main` (b7b3c4e) contre celui de la branche, `perf-made-up-pixels.mjs`, vues face et yeux, pose figée. Les six exemples (clean girl, douyin, latte, old hollywood, smoky, soft glam ; v0.18 et v0.21) sur WebGPU, plus soft glam et smoky en CPU et en WebGL2 : **0/255 sur toutes les vues** (écart maximal 0, plancher de la référence rendue deux fois : 0).
- **Gros plans avant/après** sur le même journal (smoky v0.21 puis marqué v0.24) : `output/lot6-uv1/drive/*-avant-apres-*.png` (avant, après, écart ×8). Vue yeux WebGPU : 2 315 pixels changent, dont 570 d'au moins 8/255, tous sur le pli de la paupière supérieure et les coins des yeux ; vue bouche : 267 pixels, au plus 2/255 ; vue de face : 413 pixels autour des yeux.
- Tests : `tests/paint-uv-repair.test.ts` (format, promotion, clé de cache, retrait au bit près, poches alaires, neuf visages à 0 fautif sur les valeurs stockées, revue des régions, archive) : 8/8. `npx tsc --noEmit` et `npm run build` réussis. **Suite complète : 1 939 tests réussis, 1 ignoré (153 fichiers)**, avec `--maxWorkers=1 --testTimeout 600000` sous une charge de 480 à 516. Un premier passage avait 18 échecs dus au seul worktree (sources `assets-source/` et fixture `output/playwright/avatar-painted.look.json` absentes, un test de sourcils au-delà de 180 s) ; ils passent une fois ces fichiers locaux présents.

## Reproduire

```
node scripts/prepare-paint-uv-repair.mjs [visage,…] [--check]
npx vitest run tests/paint-uv-repair.test.ts
node scripts/perf-static-serve.mjs <port> <bundle> apps/web-studio/public   # via Portly
OUT=output/lot6-uv1/drive node scripts/paint-uv-repair-drive.mjs http://127.0.0.1:<port>/ webgpu cpu webgl
node scripts/paint-uv-repair/compare-shots.mjs output/lot6-uv1/drive
node scripts/paint-uv-repair/qualify-pages.mjs http://127.0.0.1:<port Vite>
```

## Limites

- Le correctif est calculé par visage : le prolongement de paupière vient du bake de chaque visage, et la forme de référence dépend du relief 3D. Mesuré contre MakeupNeutral par appariement UV0 : sur les 11 202 points UV1, 362 à 372 diffèrent selon le visage, de 0,1 à 0,2 texel en médiane, 0,4 à 1,8 au 95e centile et 7,5 texels au plus (Lani). Un même look v0.24 se pose donc très légèrement autrement dans ces zones selon le visage. Ailleurs, la portabilité entre visages reste exacte. Les plis de paupière prolongés différaient déjà d'un visage à l'autre avant le lot 6 (bake propre à chaque visage).
- Après un nouvel export de visage ou un nouveau bake face-motion, relancer `node scripts/prepare-paint-uv-repair.mjs` : l'empreinte du bake est vérifiée et un écart désactive le correctif (repli sur le mapping historique, `paintMapping: fallback`).
- Le Site publié n'a pas ces fichiers : une étude v0.24 y serait rendue avec le mapping historique.
- Les captures avant/après couvrent MakeupNeutral ; les neuf visages sont qualifiés hors ligne et par test unitaire, pas par capture.
- Le correctif supprime les recouvrements, pas la distorsion du transfert frontal ; une poignée de points au bord des ouvertures change de région.
