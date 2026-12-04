# Dynamique fluide des mèches (`hair-physics-v1`) — 4 décembre 2026

## Résumé

- **`hair-physics-v1`** (`apps/web-studio/src/hair-physics.ts`) enrichit l’animation périodique historique par un solveur ressort-amortisseur **Velocity Verlet semi-implicite à pas borné** (`step = 1/120 s`, `maxDt = 0,05 s`, ≤ 6 sous-pas) simulant **4 mèches guides anatomiques** (gauche, droite, front/frange, arrière/queue) à **0 allocation par image**.
- **Couplage réel** (`HairMotionTracker`, `studio.ts`, `avatar-hair.ts`, `avatar-surface.ts`) : réagit à la vitesse et à l’accélération angulaires/linéaires réelles de la tête (`HeadPoise`), à la gravité locale (tangage/roulis), aux micro-impulsions expressives (`FaceMotionDirector`), à l’impulsion douce d’orbite caméra (avec filtrage des sauts de vue prédéfinis) et à une **brise organique multi-harmonique** très subtile.
- **Collisions anatomiques** : 4 capsules (`head`, `neck`, `shoulderLeft`, `shoulderRight`) dans le repère natif de `MakeupNeutral` empêchent toute pénétration des longueurs libres dans les joues, le cou ou les épaules (glissement tangentiel amorti, sans rebond artificiel).
- **Invariants & budgets stricts** :
  - **Pause / `prefers-reduced-motion` / `reset()`** : retour immédiat à `0` exact (positions, vitesses, poids `[0, 0, 0, 0]`, `animationTime = 0`), aucune écriture dans `MakeupLook` / `.makeup`, horloge suspendue en arrière-plan.
  - **Racines et couronne ancrées (0 mm)** ; saturation douce `tanh` maintenant `‖(w0, w1)‖ ≤ 1` et `‖(w2, w3)‖ ≤ 1` dans l’enveloppe des 4 morph targets existants (`< 3 mm`, boîtes englobantes, raycasts natifs, picking, `hair-skull-fit-v2`, `hair-shading-v16` et `hair-jewelry-contact.ts` préservés).
  - **Chargement à la demande** dans `loadAvatarHair()` (en parallèle de `GLTFLoader`) : **0 octet** de `hair-physics.ts` dans le bundle initial, **+0 pipeline WebGPU**, **0 texture** ni attribut de peau ajouté, GLB Epic intacts sur disque.

## Mesures par famille de coupes

Impulsion de rotation horizontale de tête (`ω_y = +2,5 rad/s`, `α_y = +22 rad/s²` sur 10 images à 60 Hz, brise coupée `breeze = 0`), suivie d’un retour libre à l’arrêt :

| Famille (`HairGroupId`) | Coupe testée | Fréquence `ω` | Amortissement `ζ` | Pic guide (mm) | Pic `‖(w0, w1)‖` | Rapport queue/côtés | Amortissement complet |
|---|---|---:|---:|---:|---:|---:|---:|
| Courts (`short`) | `pixie` | 10,2 rad/s | 0,46 | 14,98 mm | 0,222 | 1,04× | **1 900 ms** (114 im.) |
| Mi-longs (`medium`) | `waves` | 6,8 rad/s | 0,33 | 38,00 mm | 0,671 | 1,09× | **4 183 ms** (251 im.) |
| Longs (`long`) | `long-straight` | 4,5 rad/s | 0,24 | 58,00 mm | 0,963 | 1,15× | **9 283 ms** (557 im.) |
| Attachés (`tied`) | `ponytail` | 7,4 rad/s | 0,29 | 46,00 mm | 0,739 | **3,90×** | **4 667 ms** (280 im.) |

## Collisions, stabilité et coût CPU

| Mesure | Résultat |
|---|---|
| Coût CPU moyen (`10 000` pas à 60 Hz, brise + tête + caméra + 4 capsules) | **0,0015 ms / pas** (`1,5 µs`, budget `< 0,1 ms`) |
| Allocations par image (`step` / `reset` / `sample`) | **0** |
| Collisions tête / cou / épaules sous rafales extrêmes (`long-straight`) | **411 contacts résolus**, distance signée min **`0,000000 mm`** (0 pénétration) |
| Stabilité sur grands `dt` (`0,5`, `10`, `Infinity`, `NaN`) et impulsions `±10⁸` | **0 `NaN`**, poids strictement dans `[-1, 1]` |
| Ancrage des racines & boîtes englobantes sur vrai GLB (`long-straight`) | **0 sommet ancré déplacé** (`0 mm`), **0 sommet hors boîte**, déplacement max `< 3 mm` |
| Pause / `reset()` (`AvatarHair` cartes + fibres) | Tous les `morphTargetInfluences` exactement à `[0, 0, 0, 0]`, `physicsActive = false` |

## Qualification, tests et budgets (`check:performance`)

| Vérification | Résultat |
|---|---|
| `oxfmt --check` (fichiers modifiés) | Réussi |
| `oxlint` (fichiers modifiés) | **0 erreur, 0 avertissement** |
| `npm run typecheck` | Réussi |
| `npm run build` | Réussi |
| Suite Vitest cheveux complète (`27` fichiers dont `tests/hair-physics-v1.test.ts`) | **212 / 212 tests réussis** (dont 7/7 sur `hair-physics-v1.test.ts`) |
| `check:performance` — JS initial gzip | **796 746 / 800 000 o** (marge **+3 254 o** ; `main` : 796 069 o) |
| `check:performance` — JS total gzip | **1 934 807 / 1 940 000 o** (marge **+5 193 o** ; `main` : 1 930 201 o) |
| Chunk à la demande `hair-physics.js` | **9,98 Ko** minifié / **3,98 Ko** gzip (hors bundle initial) |
| `check:performance` — Pipelines WebGPU au chargement | **39 / 42** (+0 pipeline, 3 inutilisés / 4 max, 0 doublon, 0 erreur WebGPU) |

## Corrections suite à la revue indépendante (Gemini 4 Neon)

- **Sauts de vue prédéfinis (`Studio.view()`)** : appel à `this.surface?.visibleHair?.tracker?.suspend()` dans `studio.ts` pour éviter toute impulsion caméra parasite sur les transitions `< 0,6 rad` (`front → under-chin`, `front → mouth-front`).
- **Endormissement à l’équilibre gravitationnel statique (`breeze = 0`)** : `HairPhysics.step()` distingue l’excitation dynamique de l’inclinaison statique (`lastPitch`/`lastRoll`), s’endort (`_settled = true`) dès que vitesse et déplacement entre pas sont sous seuil tout en conservant l’équilibre statique ; `HairMotionTracker.sample()` filtre `NaN`/`Infinity`, borne `invDt` à `240 Hz` et ne réveille plus la boucle sur un roulis/tangage constant ; `AvatarHair.stepPhysics()` n’incrémente `shadowRevision` que lorsque `moved` est vrai.
- **Changement de coupe depuis le cache LRU** : `AvatarSurface.showHair()` appelle `resetMotion()` sur la coupe quittée et la coupe restaurée afin de réinitialiser les poids et suspendre le tracker.
