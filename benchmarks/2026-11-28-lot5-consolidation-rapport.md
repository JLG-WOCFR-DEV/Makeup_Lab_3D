# Lot 5.4 — Consolidation architecturale et dette — 28 novembre 2026

Demande : `ROADMAP_2026-11-28.md`, L5.4. Ce lot traite la dette en premier palier. Le découpage de `studio.ts` ne fait que commencer.

## Fait

### Découpage de `studio.ts` (début)

- `camera-views.ts` : `cameraPlacement(angle, surface)` reprend les cadrages de `Studio.view()` sans changer une valeur : mêmes points de peinture, mêmes distances, même ordre de repli (oreille sans attache, menton sans point → portrait). `view()` se limite désormais à masquer les curseurs, clore le geste et appliquer le cadrage.
- `studio.ts` passe de 2 036 à 1 999 lignes. Les réexportations sont inchangées : `./studio` reste importable comme avant.
- Vérifié : `perf-made-up-pixels.mjs`, référence `7b56093` contre ce lot, vues Face et Yeux (qui passent par `view()`), **0/255** sur 1 265 936 pixels. Plancher référence/référence : 0.

### Registre des clés de stockage local

- `storage-keys.ts` inscrit les 49 clés du studio, avec leur module et leur nature : `preference`, `legacy` (ancienne clé conservée pour la lecture et les migrations) ou `database` (IndexedDB). Aucune valeur de clé n'a changé : un renommage ferait perdre la préférence de l'utilisateur.
- `tests/storage-keys.test.ts` compare le registre aux littéraux `makeup-lab…` des sources, dans les deux sens, en vérifiant aussi le module propriétaire. Une nouvelle clé non inscrite, ou une clé inscrite qui n'est plus lue, fait échouer le test.
- Deux clés antérieures à la convention `makeup-lab.<nom>.v<n>` restent telles quelles : `makeup-lab-hair-v1` et `makeup-lab-hair-motion-v1`.

### Bancs historiques

- `layer-allocation-proof` échouait depuis le passage des nouvelles études en 0.18, puis en 0.21. Il avait deux défauts :
  1. il exigeait le format `0.15.0`. Il contrôle maintenant la capacité promue (`studyCapacity(look) === STUDY_CAPACITY_V2`), qui est le vrai sujet du banc ;
  2. sa référence CPU utilisait les grilles du masque `p1-regions-v5` alors que les nouvelles études sont sur `p1-regions-v8`, d'où un écart de champ de 0,056. Elle prend maintenant `regions.gridsFor(look)`, comme le studio.
- Résultat sur les trois moteurs : WebGPU compute réussi (écart de champ 3,3e-7, 38 calques, 3 428 792 cellules, archive exacte), CPU sur WebGPU réussi (0) et WebGL2 réussi (0).

### `tests/zz-probe-lips.test.ts`

Ce fichier n'est pas suivi par git et n'appartient pas à ce lot. Il n'a été ni modifié ni supprimé. Il échoue dans la suite complète parce qu'il lit un chemin absent (`TypeError: The "path" argument must be of type string … Received undefined`, ligne 44). Son propriétaire doit décider s'il le garde.

## Laissé ouvert

- **Suite du découpage de `studio.ts`** : la classe garde l'essentiel. Prochains candidats, du plus autonome au plus couplé :
  1. `captureLightingPreviews` (87 lignes) ;
  2. `renderLookImages` et les captures (44 lignes) ;
  3. le pilotage du visage vivant (`stepFace`, 55 lignes) ;
  4. le pointeur (`paintPointer`, `hover`, `prewarmZones`, `applyMirrorStroke`, environ 190 lignes, qui demandent une interface explicite vers l'état du geste).
- **Isolement des anciens modèles de comparaison** : non fait. Les modèles de cheveux v1 à v14, `EYE_COLOR_V1`/`V2`, `FACE_PRESETS_V1`, `EYELASH_FIBRES_V2`/`V3`, `PendantSway` v1 et `jewelry-pendulum-v1` restent dans leurs modules. Les déplacer touche des chemins qualifiés au pixel près. Il faut une passe dédiée, avec les bancs `hair-realism-proof`, `iris-color-proof` et `jewelry-motion-proof`.
- **Lecture et écriture partagées des préférences** : le registre recense les clés, mais chaque module garde sa propre fonction tolérante. Une fonction commune serait l'étape suivante.
- `scripts/shelf-ui-proof.mjs` vise encore l'ancien rail de l'étagère : non adapté.
- Le rail d'étapes s'affiche sans mise en page dans le bundle figé de `perf-qualification.vite.config.mjs` (constaté au lot 5.1, déjà présent sur la référence).
