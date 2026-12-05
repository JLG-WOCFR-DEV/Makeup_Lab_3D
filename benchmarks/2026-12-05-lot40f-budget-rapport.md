# Lot 40f — retour sous le budget du bundle (5 décembre 2026)

## Contexte

L'intégration des lots 40e (menu Plus mobile) et 40c (verre liquide web) sur `main` (`b587f27`) dépassait les deux plafonds de `npm run check:performance` :

| Mesure | Plafond | `main` b587f27 | Écart |
| --- | ---: | ---: | ---: |
| JS initial gzip | 800 000 o | 800 233 o | +233 |
| JS total gzip | 1 940 000 o | 1 942 382 o | +2 382 |

Objectif : repasser dessous avec au moins 3 Ko de marge sur chacun, **sans modifier les plafonds ni `scripts/check-studio-performance.mjs`**, sans changement de pixels, de format, de shader, de solveur ni de pipeline.

## Méthode

Build de qualification (`scripts/perf-qualification.vite.config.mjs`, `PERF_MINIFY=1`, via Portly) avec `--sourcemap`, puis attribution des octets minifiés de chaque chunk à ses modules sources (`source-map-js`, ordre généré) et recherche des modules présents dans plusieurs chunks. Mesure gzip identique au script de budget (somme des gzip par fichier `.js`, chunks initiaux = graphe statique de `index.html`).

Principaux constats :

- le chunk initial portait les **deux noyaux WebAssembly en base64** : `fiber-contact-kernel.generated.ts` (≈ 26 Ko gzip, déjà présent dans `fiber-contact-worker`) et `fiber-reconstruction-kernel.generated.ts` (≈ 12 Ko gzip). Ils n'accélèrent que des calculs hors démarrage (contacts entre cils, reconstruction des fibres coiffées), avec un repli JS identique au bit près ;
- `hair-scalp-radii.ts` (rayons du crâne, ≈ 13,5 Ko gzip de doubles peu compressibles) était embarqué **deux fois** : dans l'entrée et dans `hair-fibres-worker`, via `hair-fibres.ts → hair-motion.ts` ;
- autres doublons inévitables sans changer de fil d'exécution : `three.core` dans le worker des fibres, MediaPipe (worker caméra + photo), validateurs de look (`parse-look` + worker d'encodage).

## Modifications

1. **Noyau de contacts à la demande** (`fiber-contact-kernel.ts`). Les octets ne sont plus importés statiquement : `provideContactKernel()` les reçoit, `loadContactKernel()` les charge par `import()`. Le worker (`fiber-contact-worker.ts`) importe le module généré et le fournit à son chargement : **toute réponse du worker reste en WebAssembly** (le banc `fiber-interactions-proof` qui exige `backend === 'wasm'` n'est pas affecté). Sur le fil principal (repli sans worker, ou worker en erreur), le premier appel lance le chargement et utilise le solveur JS, identique au bit près (`tests/fiber-contact-kernel.test.ts`), puis WebAssembly dès l'arrivée du chunk.
2. **Noyau de reconstruction à la demande** (`fiber-reconstruction.ts`). Même principe : `loadFiberReconstructionKernel()` est lancé dès la construction d'un `FiberReconstruction` (création des maillages de fibres, bien avant le premier coiffage). Avant son arrivée, `apply()` prend le repli Three.js, dont les attributs et les bornes sont identiques au bit près (`tests/fiber-reconstruction.test.ts`) ; seul le diagnostic renvoyé (`'js'` / `'wasm'`) peut différer pendant ce court intervalle.
3. **Rayons du crâne transmis au worker des fibres** (`hair-scalp-geometry.ts`, nouveau). `HEAD_CENTRE`, `headRadius`, `headPolar`, `SCALP_POLAR`, `profileSample`, `scalpGap` et `HAIR_PROFILE_GRID` y sont déplacés sans modification ; `hair-motion.ts` et `hair-scalp-radii.ts` les réexportent (aucun import existant ne change). `hair-scalp-radii.ts` fournit `SCALP_RADII` à `scalpGap()` sur le fil principal ; `hair-fibres-build.ts` les envoie au worker avec les cartes (`{ sources, scalpRadii }`), clonage structuré des mêmes doubles. `scalpGap()` lève une erreur explicite si les rayons manquent, au lieu d'un résultat faux.
4. Tests : `tests/fiber-contact-kernel.test.ts` et `tests/fiber-reconstruction.test.ts` attendent le chargement du noyau (`beforeAll`) avant de comparer les backends ; les tests de repli sans WebAssembly sont inchangés.

Aucune fonctionnalité, réglage, modèle versionné ni banc retiré ; aucun format (`MakeupLook`, `.makeup`), shader, constante ou solveur modifié.

## Résultats

### Budget (`npm run check:performance`, via Portly)

| Mesure | Plafond | Avant (b587f27) | Après (Lot 40f) | Marge |
| --- | ---: | ---: | ---: | ---: |
| JS initial minifié | 2 700 000 o | 2 647 196 o | 2 555 900 o | 144 100 o |
| JS initial gzip | 800 000 o | 800 233 o | **760 533 o** | **39 467 o** |
| JS total gzip | 1 940 000 o | 1 942 382 o | **1 926 091 o** | **13 909 o** |
| Pipelines au chargement | 42 | 39 | 39 (3 jamais utilisés) | — |
| Code au démarrage (`réseauKo.code`) | 3 300 Kio | — | 3 078 Kio | — |

### Chunks modifiés (gzip)

| Chunk | Avant | Après | Écart |
| --- | ---: | ---: | ---: |
| `index` (initial) | 800 233 | 760 533 | −39 700 |
| `hair-fibres-worker` | 56 377 | 41 323 | −15 054 |
| `fiber-contact-worker` | 30 548 | 30 984 | +436 |
| `fiber-contact-kernel.generated` (paresseux) | — | 26 048 | +26 048 |
| `fiber-reconstruction-kernel.generated` (paresseux) | — | 11 944 | +11 944 |
| autres chunks (hachages et noms raccourcis) | | | ±6 o chacun |

Le noyau de contacts reste présent deux fois dans le total (worker + chunk paresseux du repli principal), comme avant. Sortir les deux noyaux de l'entrée ne gagne qu'environ 1,7 Ko net sur le total (ils deviennent des chunks paresseux) ; le gain total vient surtout du worker des fibres (−15 Ko).

### Sans effet visible

- `scripts/perf-made-up-pixels.mjs` (Soft Glam, mascara et gel : contacts de cils et fibres coiffées, coiffure par défaut), bundle `b587f27` contre bundle Lot 40f servis par `perf-static-serve.mjs` : **0/255** sur les vues face et yeux, avec `HAIR_PHASE=1.25` et sans (plancher base/base-bis à 0 également).
- `npm run typecheck` : vert.
- `npm test -- --maxWorkers=4` : 2 367 réussis, 1 ignoré, **3 échecs préexistants** de `tests/face-motion-pointer.test.ts` (`this.reducedMotion` indéfini dans `Studio.stepFace`), connus et sans lien.
- `scripts/lot40-layout-drive.mjs` : `passed: true`, 208 contrôles.
- `scripts/lot40c-glass-drive.mjs` : 17/17.
- `scripts/lot6-startup-drive.mjs` : « attente du pinceau : OK » (bureau et mobile).
- `scripts/lot6-a11y-drive.mjs` : **échec préexistant** sur `main` comme sur cette branche — contraste 4,04 de « Rotation seule » (`span.capsule-idle` dans `.tool-capsule.lg-surface`, 13 px). Avec `AUDIT_ONLY=1`, les relevés de `main` et du Lot 40f sont identiques ligne à ligne : aucun écart introduit. À corriger dans un lot d'interface (Lot 40c/40e).
- `npm run lint` : la seule erreur (`studio-glass.ts:112`, `prefer-string-starts-ends-with`) est préexistante, dans un fichier non modifié.

## Pistes non retenues

- **CSS DialKit minifié** (`dialkit/styles.css?inline` au lieu de `?raw`) : −2,4 Ko gzip au démarrage, mais lightningcss réécrit les couleurs (`rgba(0, 0, 0, 0.08)` → `#00000014`, alpha 0,0784) : changement de rendu possible de l'interface, constaté par comparaison des styles calculés. Un minifieur limité aux commentaires et espaces gagnerait ≈ 2,6 Ko gzip mais demande un plugin dans `vite.config.ts` et dans la configuration de qualification ; non nécessaire ici.
- **Noyaux WASM en fichiers `.wasm`** : supprimerait le doublon du noyau de contacts et l'inflation base64, mais sortirait ces octets de la catégorie « JS » mesurée et rendrait le chargement du worker asynchrone ; à décider explicitement.
- **Fil principal sans WebAssembly pour les contacts** : retirerait le chunk paresseux de 26 Ko du total, mais ralentirait le repli et les tests Node ; non retenu.
- MediaPipe, validateurs de look et `three.core` restent dupliqués entre worker et fil principal par construction (bundles de workers séparés).

## Limites

- Le premier calcul de contacts du fil principal (repli sans worker) et la première reconstruction avant l'arrivée du chunk passent par le JS : mêmes bits, mais plus lents, et le diagnostic `backend` peut afficher `js`.
- Mesures de charge du Mac : 2,5 à 4,2 pendant les essais ; les temps de démarrage du pilote de budget ne qualifient pas une amélioration de performance, seuls les octets comptent ici.
