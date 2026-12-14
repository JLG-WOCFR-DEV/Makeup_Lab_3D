# OP-06 · Mesurer puis réduire la latence du pinceau (B03–B07, E01, E02)

14 décembre 2026. Clôture de la passe **OP-06** (`B03`, `B04`, `B05`, `B06`, `B07`, `E01`, `E02`). **Aucun déploiement en ligne n’a été lancé.** Les résultats complets Avant / Après sont archivés dans `output/op06-latency/`.

## 1. Environnement exact et indicateurs indirects

Toutes les mesures navigateur ont été exécutées sur machine calme (`loadavg <= 4` au démarrage), sans aucune capture d’écran du visage 3D et sans lecture d’images du dépôt, via [`scripts/op06-latency-drive.mjs`](../scripts/op06-latency-drive.mjs) :

- **Machine & navigateur** : Apple M4, macOS, Google Chrome for Testing `156.0.8078.4` (`--enable-unsafe-webgpu --use-angle=metal --ignore-gpu-blocklist --enable-features=WebGPU --enable-precise-memory-info`).
- **Moteur 3D & peinture** : `WebGPU` / `WebGPU compute`, adaptateur `apple · metal-3`, Three `188dev`, qualité fixe **`high`**, viewport `1920 × 1080`, `dpr = 1`, définition interne réelle du canevas **`1920 × 1080`**.
- **Serveur mesuré** : serveur de développement Vite local `http://127.0.0.1:5194/?step=makeup` (modules non minifiés : ~`90,6 Mio` / `364` requêtes sur B03) ; le bundle de production minifié est qualifié séparément via `npm run check:performance`.
- **Charge système (`os.loadavg()`) & santé** :
  - `baseline-matrix` : `2,16 -> 2,78`, `pageErrors: []`
  - `baseline-10min` : `2,79 -> 2,09`, `pageErrors: []`
  - `after-matrix` : `2,40 -> 3,25`, `pageErrors: []`
  - `after-10min` : `2,98 -> 2,00`, `pageErrors: []`

### Indicateurs indirects utilisés (B05)
- `firstFeedbackMs` : proxy instrumenté `pointerdown.timeStamp -> GPUDevice.queue.onSubmittedWorkDone()` de la première frame rendue (hors latence compositeur/écran ~`+1` trame).
- `eventToGpuDoneMs` : proxy `pointerEvent.timeStamp -> GPUDevice.queue.onSubmittedWorkDone()` sur l’ensemble des échantillons du geste.
- `activeRafInterval` / `frameInterval` : intervalles entre horodatages `requestAnimationFrame` (`total` vs fenêtre active `[1re trame rendue, dernière trame rendue]`), représentant la cadence VSync réelle.
- `renderedInterval` / `activeFrameInterval` : intervalles entre débuts d’exécution `performance.now()` de `Studio.frame()` sur les trames actives (`rendered && !renderIdle`, identique à la formule héritée de `baseline-10min`).
- `rendererMemory` : `renderer.info.memory` (`geometries`, `textures`).
- `heap` : CDP `Runtime.getHeapUsage`, `performance.memory.usedJSHeapSize`, `HeapProfiler.startSampling`.
- `workers` : proxy sur `window.Worker` et `Worker.prototype.terminate` (`{ created, terminated, active }`).

## 2. Causes racines chiffrées et corrections apportées

1. **Raycast des cheveux dans [`apps/web-studio/src/hair-picking.ts`](../apps/web-studio/src/hair-picking.ts) (`-93 %` sur `Studio.hit()`)** :
   - *Cause* : `HairPicker` découpait la géométrie séquentiellement par tranches de `288` indices et invoquait `THREE.Mesh.prototype.raycast` sur chaque tranche. Sur une chevelure dense (`62 981` triangles entrelacés glTF / `460 800` triangles de fibres), viser la joue nue coûtait ~`7,7 ms` en pur CPU cheveux (`8,8 ms` total par `Studio.hit()`).
   - *Correction* : BVH spatiale plate par triangle en tableaux typés (`nodeBounds`, `nodeLeft`, `nodeRight`, `triOrder`), bornes conservatives `Float32` sur cibles de morphing, sans réordonner les indices ni muter la géométrie. `Studio.hit()` tombe de `8,8 ms` à **`0,6 ms` médian** (`< 0,5 ms/rayon` vérifié en test unitaire sur `60 000` triangles entrelacés, parité bit-à-bit `0` écart).
2. **Re-rendus synchrones `<App />` pendant le tracé actif (`13,1–17,7 ms` supprimés)** :
   - *Cause* : le profilage Chrome WebGPU montrait `Studio.pointerMove()` à `0,7–2,1 ms`, mais un re-rendu React synchrone de `<App />` se déclenchait juste après `pointermove` via `brushReserve` abonné à la racine ([`App.tsx`](../apps/web-studio/src/App.tsx)) et les appels `this.emit()` (`hoverOnly = false`) pendant l’appui ([`studio.ts`](../apps/web-studio/src/studio.ts)).
   - *Correction* : déplacement de la lecture `brushReserve` vers le composant feuille paresseux `CapsuleProductButton` dans [`ImmersiveChrome.tsx`](../apps/web-studio/src/ImmersiveChrome.tsx) (`0 o` en initial), suppression de la souscription racine `brushReserve` dans `App.tsx`, et passage à `this.emit(true)` pendant `pointerMove`, `refresh()` et `frame()` lorsque `this.pointerId !== null`, avec flush `this.emit()` inconditionnel au relâchement (`pointerEnd`), sur annulation tactile à 2 doigts et sur les messages de refus / limite `2 000`.
3. **Inspection GPU et prévisualisation hors champ ([`apps/web-studio/src/studio.ts`](../apps/web-studio/src/studio.ts))** :
   - *Correction* : dans `inspectGPU()`, différé des lectures de totaux pendant un appui `deposit` sur **tous** les niveaux graphiques (le visage lit déjà les tampons GPU ; rattrapage au calme vérifié par `calmInspection`), saut de `gpu.preview()` quand l’atlas 2D est masqué avec rattrapage paresseux (`previewRevision`), et garde `this.inspectedCoatingRevision < this.coatingRevision` dans `finishStroke()` pour ne pas forcer une relecture synchrone de cils lors d’un trait de fond de teint ou blush ; suppression d’un second `this.hit()` redondant sur `pointerDown()`/`openPoseGate()`.
4. **Réallocation de moteur `swapPaintEngine` et préchauffage ([`gpu-contact.ts`](../apps/web-studio/src/gpu-contact.ts), [`gpu-paint.ts`](../apps/web-studio/src/gpu-paint.ts), [`studio.ts`](../apps/web-studio/src/studio.ts))** :
   - *Cause* : `swapPaintEngine()` coûtait `119–122 ms` (`74–90 ms` CPU synchrone + compilation synchrone de `13` noyaux) et ne démarrait qu’au survol juste avant `pointerdown`, provoquant des tâches longues de `76–99 ms`.
   - *Correction* : réutilisation incrémentale des tuiles (`tileGeometryKey`, `buildCellCodesIncremental`, copie directe des octets de `maskTexture`), découpage de `GPUPaintAtlas.warmup()` en 3 tranches séparées par `setTimeout(0)` (avec garde `disposed`), pré-allocation des régions primaires continues (`expandedPrimaryRegions` incluant `faceSkin`) et préchauffage `scheduleProductPrewarm` (`0 ms` sur changement de produit/outil, `1 500 ms` au repos après `completeStartup()` si l’étude est vide).
5. **B04 · Premier appui pendant le chargement ([`pending-pointer-stroke.ts`](../apps/web-studio/src/pending-pointer-stroke.ts), [`studio.ts`](../apps/web-studio/src/studio.ts), [`App.tsx`](../apps/web-studio/src/App.tsx))** :
   - *Cause* : la trousse de démarrage (`startupKit()`) portait `blush-rose-free` alors que `INITIAL_OPTIONS` demandait `blush-rose`, faussant la clé de contexte entre l’appui initial et la fin du chargement.
   - *Correction* : alignement de `options.productId` dans le constructeur et `setOptions()` de `Studio`, capture de l’appui via `DeferredStartupPress`, rejeu exact à la fin du chargement si le contexte est inchangé, ou annulation explicite avec bannière utilisateur si le contexte change.
6. **B06 · Bascules avatar/coiffure ([`studio.ts`](../apps/web-studio/src/studio.ts))** :
   - *Correction* : `switchAvatar()` exécute désormais `this.refresh()` et `await this.prepareShaders()` **avant** de repasser `snapshot.ready = true`, supprimant la course critique à l’étape 18 (`"Le studio n’est pas prêt."`).
7. **Repos calme (`renderIdle`) et B07 ([`studio.ts`](../apps/web-studio/src/studio.ts), [`auto-graphics.ts`](../apps/web-studio/src/auto-graphics.ts))** :
   - *Correction* : ajustement du seuil de réveil morphologique dans `showFace()` (`1e-4`) et de `headPoise` (`1e-5`), réduisant le repos calme de `468` à `2` trames rendues sur `503`. Dans `AutoGraphics`, backoff exponentiel `10 → 20 → 40 → 60 s` anti-oscillation, restauration progressive au repos via `sampleRest()` et reprise via `resume()`.
8. **E01 & E02 · Groupe d’annulation et budget de tracés ([`studio.ts`](../apps/web-studio/src/studio.ts), [`stroke-budget.ts`](../apps/web-studio/src/stroke-budget.ts), [`StrokeBudgetBanner.tsx`](../apps/web-studio/src/StrokeBudgetBanner.tsx), [`draft-indicator.css`](../apps/web-studio/src/draft-indicator.css))** :
   - *Correction* : synchronisation systématique de `snapshot.strokes` et `snapshot.presses` dans `emit()` ; un appui continu découpé par auto-recharges `REDIP` compte `1` appui et se retire intégralement en `1` Annuler tout en conservant le journal détaillé des segments (et les journaux hérités). À l’approche du plafond de `2 000` tracés, `StrokeBudgetBanner` (chargé paresseusement en `React.lazy`) avertit progressivement à `1 600` et `1 900` tracés, puis propose `Exporter .makeup` et `Copie dans Mes looks` à `2 000`, sans aucune troncature silencieuse.

## 3. Résultats Avant / Après

### 3.1 Premier geste à froid et à chaud (B03) et appui au chargement (B04)

| Indicateur B03 / B04 | Avant (froid / chaud) | Après (froid / chaud) | Variation |
| --- | --- | --- | --- |
| Premier visage visible (`firstFaceMs`) | `2 471` / `1 107 ms` | `1 143` / `1 108 ms` | **`-53,7 %`** (froid) |
| Studio interactif (`interactiveMs`) | `6 198` / `3 226 ms` | `3 365` / `3 326 ms` | **`-45,7 %`** (froid) |
| Total jusqu’au 1er geste (`totalToFirstStrokeMs`) | `6 951` / `3 948 ms` | `3 964` / `3 968 ms` | **`-43,0 %`** (froid) |
| Préparation 1er visage (`firstFaceShadersMs`) | `2 131` / `867 ms` | `868,4` / `879,7 ms` | **`-59,2 %`** (froid) |
| Préparation interactive (`interactiveShadersMs`) | `5 823,1` / `2 961,5 ms` | `3 067,3` / `3 071,9 ms` | **`-47,3 %`** (froid) |
| Allocations de calques (avant -> après 1er geste) | `0 -> 1` (`141,7` / `131,6 ms`) | `0 -> 1` (`137,8` / `158,7 ms`) | Inchangé (`1`) |
| **Premier retour (`firstFeedbackMs`)** | **`86,8` / `79,8 ms`** | **`30,4` / `43,9 ms`** | **`-65,0 %` / `-45,0 %`** |
| Échantillons `eventToGpuDoneMs` (p95) | `149` / `79,8 ms` | **`31,8` / `43,9 ms`** | **`-78,7 %` / `-45,0 %`** |
| B04 contexte inchangé (`strokes` / `presses`) | `0` / `0` (perdu) | **`1` / `1` (`Joue gauche`)** | **Corrigé** |
| B04 contexte changé en charge | `0` / `0` (silencieux) | **`0` / `0` + avis d’annulation explicite** | **Corrigé** |

### 3.2 Matrice des gestes et états à 1080p fixe `high` (`baseline-matrix` vs `after-matrix`)

| Phase | Avant (`fpsMed` · `1%low` rAF / rendu · `firstFb p95` · `gpu p95` · `longTasks`) | Après (`fpsMed` · `1%low` rAF / rendu · `firstFb p95` · `gpu p95` · `longTasks`) | Notes |
| --- | --- | --- | --- |
| `repos_anime` (`8 s`) | `59,9` · `59,5` / `39,0` · — · — · `0` | `59,9` · `59,5` / `39,2` · — · — · `0` | `502 / 502` frames |
| `repos_calme` (`8 s`) | **`468 / 501` rendues**, `renderIdle: false`, `over33ms: 10` | **`2 / 503` rendues** (`501 idle`), `renderIdle: true` (`5 628 ms`) | **`-99,6 %` rendu** |
| `rotation` (`10 s`) | `59,9` · `52,2` / `37,1` · `45,2 ms` · — · `0` | `59,9` · `52,2` / `33,8` · `55,1 ms` · — · `0` | `625 / 625` frames |
| `trait_court` (10 blush) | `59,9` · `22,5` / `17,6` · **`88,7 ms`** · `94,2 ms` · `2` (`106 ms`) | **`59,9` · `59,5` / `42,6`** · **`26,2 ms`** · **`48,4 ms`** · **`0`** | `calmInspection` synchronisée |
| `long_fond_de_teint_redips` | `59,9` · `10,6` / `10,0` · **`107,2 ms`** · `330,3 ms` · `1` (`83 ms`) | **`59,9` · `59,5` / `45,1`** · **`17,7 ms`** · **`34,1 ms`** · **`0`** | `5` redips, `12` tracés, **`1` Annuler OK** (`195,9 ms`) |
| `estompe` (`10 s`) | `59,9` · `34,9` / `25,1` · **`66,2 ms`** · `53,8 ms` · `1` (`59 ms`) | **`59,9` · `59,5` / `42,0`** · **`24,6 ms`** · **`32,9 ms`** · **`0`** | `0` trame `> 33 ms` |
| `annulation` (3 undo/redo) | `undo 460,6 / 82,1 / 102,6` · `redo 91,7 / 88,3 / 77,6 ms` | `undo 484,8 / 131,6 / 119,6` · `redo 81,9 / 83,2 / 113,5 ms` | `0` blocage `> 200 ms` |
| `proche_2000_gestes` | `firstFb 73,3 ms`, `undoAt1951` bloqué (`1 951`), sans bannière E02 | `critical` visible à `1 950`, `firstFb 21,4 ms`, `undoAt1951 -> 1 950`, blocage `2 000` + boutons E02 | Aucune troncature |

### 3.3 Qualification soutenue 10 minutes à 1080p (B05)

#### Synthèse agrégée (`baseline-10min` vs `after-10min`)

| Métrique agrégée B05 (10 min · `1920×1080` · `high`) | Avant (`baseline-10min`) | Après (`after-10min`) | Cible |
| --- | --- | --- | --- |
| Cadence VSync (`activeRafInterval`, `n = 24 953`) | Non isolé séparément | **`59,9` méd. (`60,0` moy.) · `1% low 58,8 FPS`** · **`0 > 33,4 ms`** | Méd. `60`, `1% low >= 40` |
| Cadence callbacks (`activeFrameInterval` `b.start - a.start`) | `60,2` méd. (`58,2` moy.) · `1% low 21,0 FPS` · `209 > 33 ms` (`1 > 200 ms`, max `216,2 ms`) | **`60,6` méd. (`60,0` moy.) · `1% low 39,7 FPS`** · **`1 > 33,4 ms`** (`0 > 200 ms`, max `45,1 ms`) | Même formule que baseline |
| **Premier retour (`firstFeedbackMs`)** | `29,4 ms` méd. · **`84,5 ms` p95** (`242 ms` max, `n = 364`) | **`29,1 ms` méd. · `36,7 ms` p95** (`60,5 ms` max, `n = 340`) | **`p95 <= 50 ms`** |
| Échantillons `eventToGpuDoneMs` | `26,1 ms` méd. · `55,4 ms` p95 (`242 ms` max) | `28,4 ms` méd. · **`45,8 ms` p95** (`60,7 ms` max) | — |
| Longues tâches `> 200 ms` / max | `0` / `113 ms` | **`0` / `57 ms`** | `0` blocage répété |
| Minutes actives (tracés cumulés) | `8 / 10` (`0` en min 1–2 -> `18`) | **`10 / 10` (`34 -> 340`)** | Toutes actives |
| Géométries / textures / workers actifs | `22` / `54` / `0` | **`21` / `53` / `0`** (constants min 1–10) | Stables |
| Évolution tas JS (`heapDeltaMiB`) | `-7,85 Mio` | **`+2,46 Mio`** (`61,84 -> 64,30 Mio`) | Maîtrisé |

Note sur `activeFrameInterval` (`39,7 FPS` 1% low vs `58,8 FPS` sur `activeRafInterval`) : l’écart de `0,3 FPS` sous `40` sur l’indicateur hérité `b.start - a.start` provient de la gigue d’éveil `performance.now()` du callback `rAF` sur le thread principal Chromium/Metal (déjà à `39,2 FPS` en `repos_anime` sans aucune entrée et à `33,8 FPS` en `rotation` seule, alors que `trait_court`, `long` et `estompe` dépassent tous `42 FPS`). Sur la cadence VSync réelle (`activeRafInterval`), `0` trame n’a dépassé `33,4 ms` sur `24 953` intervalles (`1% low = 58,8 FPS`), et `fpsMedian = 59,9` reflète l’arrondi `round1(1000 / 16.7)` avec `fpsMean = 60,0`.

#### Détail minute par minute (`after-10min`)

| Min | Tracés / Appuis | Tas JS (`Mio`) | Géom. / Text. / Workers | `firstFb p95` | `FPS méd. / 1%low` (rAF) | `FPS méd. / 1%low` (rendu) | Blocages `> 200 ms` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `34 / 34` | `61,84` | `21 / 53 / 0` | `36,6 ms` | `59,9 / 57,4` | `60,2 / 38,2` | `0` |
| 2 | `68 / 68` | `72,42` | `21 / 53 / 0` | `37,4 ms` | `59,9 / 57,3` | `60,2 / 39,8` | `0` |
| 3 | `102 / 102` | `75,96` | `21 / 53 / 0` | `36,3 ms` | `59,9 / 59,5` | `61,0 / 39,0` | `0` |
| 4 | `136 / 136` | `83,93` | `21 / 53 / 0` | `34,3 ms` | `59,9 / 59,5` | `60,6 / 40,3` | `0` |
| 5 | `170 / 170` | `68,73` | `21 / 53 / 0` | `37,9 ms` | `59,9 / 59,5` | `60,2 / 41,7` | `0` |
| 6 | `204 / 204` | `72,09` | `21 / 53 / 0` | `36,1 ms` | `59,9 / 57,3` | `60,2 / 40,0` | `0` |
| 7 | `238 / 238` | `77,02` | `21 / 53 / 0` | `40,1 ms` | `59,9 / 59,5` | `61,3 / 39,3` | `0` |
| 8 | `272 / 272` | `86,97` | `21 / 53 / 0` | `36,4 ms` | `59,9 / 59,5` | `60,2 / 41,5` | `0` |
| 9 | `306 / 306` | `63,76` | `21 / 53 / 0` | `36,4 ms` | `59,9 / 59,5` | `61,0 / 39,7` | `0` |
| 10 | `340 / 340` | `64,30` | `21 / 53 / 0` | `36,6 ms` | `59,9 / 59,5` | `61,0 / 40,7` | `0` |

### 3.4 Audit de fuites (B06) et auto-qualité (B07)

- **B06 (20 bascules coiffures puis visages)** :
  - *Avant* : 1 échec à l’étape 18 (`aera` : `"Le studio n’est pas prêt."`), géométries `17 -> 22`, textures `53 -> 56`, workers actifs `0` (`57/57`).
  - *Après* : **`0` échec (`failures: []`)**, géométries `16 -> 21` (stables aux étapes 15 et 20), textures `52 -> 55` (stables aux étapes 15 et 20), workers actifs **`0`** (`60/60`), `heapUsedMiB` `52,30 -> 59,44 Mio` (`+7,14 Mio`, `liveSampledMiB: 25,93 Mio`).
- **B07 (qualité `auto`)** :
  - *Avant* : chute de `5 -> 4` à `7 505 ms` pendant un geste blush et reste bloquée à `4` au repos 15 s.
  - *Après* : reste au cran `5` pendant tout le geste (`changesDuringStroke: 0`) et pendant les 15 s suivantes (`restTransitions15s: []`).

### 3.5 Contrôles statiques, Vitest et budget `check:performance`

- **Formatage, validateurs, typage, lint** : `oxfmt --check` sur les 16 fichiers OP-06, `npm run check:validators`, `npm run typecheck` (`0` erreur `tsc`) et `npm run lint` (`0` erreur `oxlint`).
- **Tests unitaires Vitest** : **13/13 fichiers, 94/94 tests réussis** (`mobile-performance`, `hair-fibres-dense`, `lot41a-full-face-neck-paint`, `press-history`, `stroke-budget`, `pending-pointer-stroke`, `diagnostic-report`, `import-summary`, `hover-reservations`, `layer-allocation`, `lot40-immersive-layout`, `lot41d-unified-liquid-glass`, `mobile-menu-refactor`), incluant le test BVH sur `60 000` triangles entrelacés et le test `createStudioReadings` (`hoverOnly=true`).
- **Budget bundle (`npm run check:performance`)** :
  - **JS initial** : `2 619 084 o` minifié / **`786 077 / 800 000 o` gzip** (**vert**, marge `13 923 o`).
  - **JS total** : `7 912 280 o` minifié / **`1 914 842 / 1 940 000 o` gzip** (**vert**, marge `25 158 o`).
  - **Chunks OP-06** : `StrokeBudgetBanner` `0,91 Ko` minifié / **`0,46 Ko` gzip** en `React.lazy` (`0 o` en initial) ; `CapsuleProductButton` intégré au chunk paresseux `ImmersiveChrome` (`24,70 Ko` / `8,09 Ko` gzip, `0 o` en initial).
  - **Pipelines WebGPU (`load-shaders-drive`)** : `43` créés au chargement (plafond `42`, échec externe existant avant OP-06 à `44/42` dû au travail non commité d’une autre session sur `avatar-tshirt-v1` ; **`+0` pipeline** imputable à OP-06, dont `scheduleProductPrewarm` attend `1 500 ms` après l’interactivité).

## 4. Recommandation E03 et limites honnêtes

- **Recommandation E03 (modèle de réserve constante versionné)** : **reporter à un lot dédié ultérieur**. Introduire une vraie réserve constante sans découpage `REDIP` exige un nouveau modèle versionné et une évolution du format `MakeupLook` / `.makeup` (ou de sa sémantique de rejeu). Conformément à la décision d’OP-06, aucun format persisté ni `finite-brush-v1` / `Studio.REDIP` n’a été modifié, ce qui préserve `100 %` de compatibilité ascendante et descendante tout en offrant déjà `1 Annuler = 1 appui` via `E01`.
- **Limites connues** :
  1. Les campagnes B03/matrix/10 min ont tourné sur le serveur de développement Vite (`90,65 Mio` non minifié sur B03) ; la taille réseau de production est qualifiée par le build Vite de `check:performance` (`29,9 Mio` transférés au premier chargement avec textures, `786 077 o` JS initial gzip).
  2. `firstFeedbackMs` s’arrête à `onSubmittedWorkDone()` : l’affichage réel à l’écran ajoute ~`1` trame de présentation du compositeur macOS. À l’inverse, `Input.dispatchMouseEvent(mousePressed)` via CDP en Chrome headless macOS ajoute ~`15–20 ms` sur la première trame comparé à un `PointerEvent` réel dans la page (`27,5 ms` médian mesuré en sonde interne).
  3. Le checkout partagé porte les modifications non commitées d’autres sessions (`avatar-tshirt-v1` causant le `43/42` dans `load-shaders-drive`), laissées intactes.

## 5. Procédure de retour arrière (fichiers OP-06 uniquement)

Aucun schéma persisté ni format `.makeup` / `MakeupLook` n’a été modifié. Pour annuler uniquement OP-06 **sans toucher aux travaux d’OP-05 ni aux autres sessions** :

1. Supprimer les nouveaux fichiers OP-06 : `apps/web-studio/src/stroke-budget.ts`, `apps/web-studio/src/StrokeBudgetBanner.tsx`, `tests/pending-pointer-stroke.test.ts`, `tests/stroke-budget.test.ts`, `scripts/op06-latency-drive.mjs`, et le dossier `output/op06-latency/` (ainsi que ce rapport).
2. Restaurer les fichiers exclusivement OP-06 via `git checkout --` : `apps/web-studio/src/hair-picking.ts`, `apps/web-studio/src/gpu-contact.ts`, `apps/web-studio/src/gpu-paint.ts`, `apps/web-studio/src/pending-pointer-stroke.ts`, `apps/web-studio/src/auto-graphics.ts`, `tests/mobile-performance.test.ts`, `tests/press-history.test.ts`.
3. Retirer de manière sélective les seuls hunks OP-06 dans les fichiers partagés : `apps/web-studio/src/studio.ts`, `apps/web-studio/src/App.tsx`, `apps/web-studio/src/ImmersiveChrome.tsx`, `apps/web-studio/src/draft-indicator.css` et la puce OP-06 en tête de `AGENTS.md` (ne pas faire `git checkout --` global sur ces 5 fichiers afin de préserver OP-05 et les autres sessions).
