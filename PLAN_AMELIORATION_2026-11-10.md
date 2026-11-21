# Plan d’amélioration du studio — 10 novembre 2026

Plan rédigé pour être exécuté par **Claude Opus**, lot par lot. Il s’appuie sur
`benchmarks/2026-11-08-performances-pistes.md`, `BILAN_CLAUDE_2026-10-28.md`,
`benchmarks/2026-11-09-cheveux-references-pistes.md`, l’état du dépôt au
10 novembre (branche `codex/trousse-pinceaux-3d`, Three `0.186.1`) et la veille
Three.js du même jour (r187 publiée, branche `dev` en `188dev`, commits du
9 novembre au soir inclus).

Ce document est un plan, pas un rapport : aucun chiffre ci-dessous n’est
nouveau, et aucun lot n’est commencé.

> **Mise à jour du 10 novembre, au démarrage de la vague 1.**
> - **r188dev est déjà intégré sur une autre branche.** `claude/three-r188`
>   (worktree `.claude/worktrees/three-r188`, rapport
>   `benchmarks/2026-11-09-three-r188-rapport.md`) installe three r188dev au
>   commit `8389fc19` du 9 novembre. Ce commit inclut #35414. La branche ajoute
>   `pipeline-warmup-v1` et mesure de −12 à −29 % de temps d’image au repos,
>   sans dégradation visible. **T2 est donc fait** ; ne pas le refaire.
> - **Deux lignes divergent depuis `6b2d403`.**
>   - Ligne du checkout principal (`codex/trousse-pinceaux-3d`) : cheveux
>     v13–v15 (reflets continus, ombres, lisière), plus du travail non commité.
>   - Ligne `claude/integration-portrait` → `claude/three-r188` : sourire
>     `face-motion-v2`, `render-quality-v1` (niveaux Haut / Moyen / Bas et
>     définition), coupes guidées, teintes à dégradé et r188dev.
>   - **Collision :** les deux lignes définissent un `hair-shading-v13`
>     différent, sous la même préférence `makeup-lab.hair-shading.v9`.
> - **Nouveau lot prioritaire R0 : réconcilier ces deux lignes** (§ 3, vague 1).
>   Il bloque T1, et en pratique T1 devient « adopter r188 publié ». Le choix du
>   modèle qui garde le numéro v13 revient à l’utilisateur.
> - **P5 (résolution adaptative)** recoupe `render-quality-v1`, qui propose
>   déjà des définitions fixes de 1,5×, 1,25× et 1×. P5 ne doit ajouter que
>   l’automatisme, au-dessus de ces niveaux.
> - Le lot P0 (qualification) a démarré sur la ligne du checkout principal en
>   r186, avec un bundle de production figé (`scripts/perf-qualification-*`).
>   Outillage livré ; premières séries non qualifiantes, la charge du Mac
>   allant de 24 à 196 (`benchmarks/2026-11-10-qualification-performance-rapport.md`).
> - **Défaut bloquant sur `claude/three-r188`** : `gpu-paint.ts:461` et
>   `gpu-pickup.ts:127` passent une taille de dispatch à `renderer.compute()`.
>   r187+ lève alors une erreur à chaque échantillon de peinture WebGPU.
>   **Corrigé le même jour sur la branche, sans commit** : `kernel.count` est
>   réglé avant l’appel (rapport `2026-11-10-three-r188-dispatch-rapport.md`
>   du worktree).
> - **Champs GPU r186 / r188dev identiques au bit près** sur six cas (prélèvement
>   128² et 1024², densité, étalement) : `benchmarks/2026-11-10-champs-gpu-r186-r188-rapport.md`.
>   Le WGSL, lui, diffère dans les 39 noyaux relevés : le critère de T1 devient
>   l’égalité des bits des champs, pas celle du texte des shaders.

---

## 0. Règles d’exécution (à relire avant chaque lot)

1. Lire `AGENTS.md` en entier ; il prime sur ce plan en cas de conflit.
2. **Checkout partagé.** Au 10 novembre, l’arbre contient des modifications non
   commitées d’autres sessions (étagère, pinceau illimité, largeur des panneaux,
   survol, `tests/zz-probe-lips.test.ts`, `.impeccable/`). Ne pas les toucher, ne
   jamais utiliser `git add -u` ni `git add .` : ajouter les chemins nommés.
   Chaque lot travaille dans **son propre worktree / sa propre branche** partant
   d’un commit qui contient ce travail (demander à l’utilisateur de le faire
   commiter d’abord si nécessaire). Committer seulement sur demande.
3. **Serveurs** : Portly uniquement (`/Applications/Portly.app/Contents/Resources/portly-cli`),
   `portly status --json` d’abord. Tests et builds via
   `portly temp '<commande>' --path <dossier> --timeout 30m` puis `portly wait <id>`.
   Tests complets : `npm test -- --maxWorkers=1` si le Mac est chargé.
4. **Invariants non négociables** : modèles et constantes versionnés inchangés
   (nouvelle version sinon) ; égalité au bit près des checkpoints, de
   l’historique et des buffers ; CPU = GPU dans les tolérances des harness
   existants ; pause pixel-identique ; étude courante IndexedDB jamais remplacée
   (harness en `proof-<UUID>`) ; look / profil morphologique / réglages de rendu
   séparés ; nouveaux réglages de rendu dans `RenderDials.tsx`, sans `persist`
   DialKit ni `dialkit/styles.css` ; cibles de 44 px.
5. **Assets Epic** et dérivés, `output/` : jamais versionnés. Aucune nouvelle
   requête Epic n’est nécessaire pour ce plan.
6. **Chaque lot se termine par** : un rapport `benchmarks/2026-11-XX-<sujet>-rapport.md`
   (mesures avant/après, preuves, limites), une ligne dans `AGENTS.md` sous la
   bonne section, et les tests ciblés + `npm run typecheck` + `npm run build`.
   Distinguer ce qui est mesuré, ce qui est déduit et ce qui reste à faire.
7. Mesures de performance : bundles figés A/B servis par Portly sur 127.0.0.1,
   alternés, deux tours minimum (`scripts/perf-studio-drive.mjs`,
   `scripts/perf-features-drive.mjs`), charge moyenne du Mac notée. Écarter le
   premier passage (préchauffage).

---

## 1. État de départ (rappel des mesures du 8 novembre)

| Situation | 1440 × 900 | 1920 × 1080 |
| --- | --- | --- |
| Repos | 54 img/s | 33 img/s (18 ms/image, GPU) |
| Rotation (après piste 1) | 43–47 img/s | 28–32 img/s (GPU) |
| Peinture | 43 img/s, CPU 78–85 % | 34 img/s |
| Chargement (dev) | 6,0 s | 8,7 s, ~105 Mio, 2,5 s de tâches longues |

Coûts GPU au repos en Full HD : cheveux 5,1 ms (dont fibres 3,4), occlusion
ambiante 4,2 ms. Objectifs du cahier non atteints : 60 img/s médiane,
1 % low ≥ 40, retour pinceau ≤ 50 ms P95.

Reste du P0 (bilan du 28 octobre, toujours ouvert) : qualification de
performance publiée, matrice de conformité F-001…F-010 / T-001…T-020,
applicateurs différenciés et calques complets (opacité), qualification du
réalisme, pont image/clip.

---

## 2. Three.js : r187 et nouveautés de la bêta r188dev

### 2.1 Ce qui est publié

- **r187** : publiée le 30 octobre 2026 (`three@0.187.0`, `@types/three@0.187.0`
  le même jour). Elle aura deux semaines le **13 novembre** : ne pas épingler
  avant cette date (même règle que DialKit).
- **r188dev** : `REVISION = '188dev'` depuis le 6 novembre sur la branche `dev`,
  **non publiée sur npm**. Les commits du 9 novembre au soir et du 10 novembre
  sont listés ci-dessous. La publication de r188 devrait suivre la cadence
  habituelle (5 à 8 semaines) ; ce n’est pas une date annoncée.

### 2.2 r187 — ce qui touche le studio

| Changement (PR) | Où dans le studio | Action |
| --- | --- | --- |
| Code déprécié depuis r177 retiré (#34517) | Tout le code `three/webgpu`, `three/tsl`, addons | `typecheck` + recherche des API retirées (guide de migration 186→187) |
| `WebGLRenderer` : la densité de pixels ne s’applique au canevas que dans `setViewport()` / `setScissor()` (#34460) | `shelf-scene.ts`, `CollectionViewer.tsx`, `BrushViewer.tsx` (WebGLRenderer, `setPixelRatio`) | Vérifier netteté et taille des trois vues, y compris Retina |
| Correction de l’ajustement ACES Filmic (#35110) | Les trois vues ci-dessus + option `aces` de `studio-lighting.ts` | Écart d’image attendu ; Neutral (défaut) non touché |
| `PhysicalLightingModel` : intensité spéculaire en lumière directe (#34764) | Peau, yeux, bijoux, emballages | Écart d’image attendu ; à mesurer |
| `GTAONode` : fausse auto-occlusion des surfaces inclinées lointaines (#34718) | `studio-lighting.ts` (GTAO demi-résolution) | Écart attendu sur l’occlusion |
| `ShadowFilterNode` : rayon PCF des cartes non carrées (#35018), uniformes PCF créés une fois (#35047) | `hair-shading.ts` (`keyShadowFilter` appelle `PCFShadowFilter`) | Vérifier la signature et l’ombre clé des cheveux |
| TSL : promotion de types dans les opérateurs (#33695), cache de conversions, `select()` par composante (#34425), boucles dans les fonctions (#34643) | Noyaux de peinture `gpu-paint.ts`, `gpu-pickup.ts`, `gpu-contact.ts`, étalement | **Comparer le WGSL généré avant/après** (précédent : `benchmarks/flow-wgsl-*.txt`) |
| `RangeNode` : `hash()` et valeurs indépendantes de l’ordre de création (#34897, #34920) | Tout usage de `range()` (aucun trouvé au 10 novembre ; revérifier) | Contrôle |
| `compileAsync()` compile les pipelines en parallèle (#34816) ; `PassNode` compile avec la configuration de rendu (#35168) | `FaceShape.warmup()`, préparation de shaders, pause de 2 s à l’ajout de produit | Mesurer avant/après |
| Cibles de rendu **profondeur seule** (#34782) | Pré-passe d’occlusion, carte d’opacité profonde des cheveux | Utilisé au lot P4 |
| Textures compressées : données non compressées, `CompressedCubeTexture` (#35082, #35083), KTX2 embarqué dans glTF (#35193) | Piste 8 (KTX2) | Utilisé au lot P8 |
| `TextureNode.getTextureGradient()` : gradients UV analytiques (#35121) | Filtrage d’atlas des cheveux (v5), iris | Piste d’étude, pas d’adoption automatique |
| Inspector : temps GPU, triangles des tirages indirects (#35256, #35070) | Outillage de profilage en dev | Optionnel, hors bundle de prod |
| `count` + `dispatchSize` ensemble lèvent une erreur (#34813) | Aucun usage trouvé | Contrôle |
| Tampons de structures toujours liés en tableau (#34807), `uint16` élargis (#34734) | Noyaux de calcul, indices de la peau | Couverts par la requalification |

### 2.3 r188dev — commits du 9 novembre au soir et du 10 novembre

| Commit (PR) | Intérêt pour le studio |
| --- | --- |
| **NodeMaterial : fusion des sorties MRT par texture de cible** (#35402, 9 nov.) + `MRTNode.isCompatible()` (#35376, 8 nov.) | Direct : `studio-lighting.ts` a deux MRT (pré-passe `normalView`, passe principale `output` + `hairMask` RG16F lu par `HairTemporalNode` / `HairCameraTemporalNode`). Gain possible, mais risque sur la stabilisation v6/v7 : requalifier `hair-jitter-proof` et `hair-camera-proof`. |
| **WebGPUBackend : horodatages imbriqués corrigés** (#35414, 9 nov.) | Permet enfin des temps GPU fiables par passe (`trackTimestamp`) pour la qualification de performance (lot P0) et la capture « coût de la pré-passe d’occlusion » demandée le 8 novembre. |
| `WebGLNodesHandler` : référence `camera` (#35415) | Concerne les nœuds sous `WebGLRenderer` ; sans effet sur le moteur WebGL2 de `WebGPURenderer`. |
| `BufferGeometryUtils.computeMorphedAttributes()` : normales des maillages skinnés (#35413) et normales absentes (#35423, 10 nov.) | Piste 2 (positions animées calculées une fois par image) : candidat, à comparer à `face-motion-rig.ts`. |
| `MeshSSSNodeMaterial` honore `retroreflectivity` et `diffuseRoughness` (#35434, 10 nov.) | Référence de comparaison pour la diffusion sous-surfacique, encore absente de `skin-shading-v1`. Pas de remplacement. |
| `TAARenderPass` : redimensionnement (#35422) | Hors chemin (addon WebGL). |
| `RayTracedRadiosity` / LightMapper (#35302, #35418) | Éclairage cuit de scènes statiques : sans objet pour le visage ; à la rigueur pour l’étagère, non prioritaire. |

Autres commits r188dev depuis r187 utiles au studio :

| Commit (PR) | Intérêt |
| --- | --- |
| **GTAONode, SSGINode : silhouettes sombres à résolution réduite corrigées** (#35361, 5 nov.) | Direct : le studio rend GTAO à `resolutionScale = .5`. Corrige les liserés autour du visage et des cheveux ; écart d’image attendu. |
| **`WebGPURenderer.compileAsync()` réécrit** (#35359, 5 nov.) | Pistes 9 et 10 (préparation de shaders, pause à l’ajout de produit, ouverture de l’étagère). |
| `BufferGeometry` : bornes avec `morphTargetsRelative` (8 nov.) | `morph-bounds.ts` élargit ses propres bornes ; les cheveux, fibres, baby hairs et le rig du visage utilisent `morphTargetsRelative`. Vérifier que `computeBoundingBox()` ne change ni le picking ni les hashes de bornes attendus par les tests. |
| TSL `storageStruct()` (#35309) ; argument `count` de `storage()` retiré (#35310) | `gpu-paint.ts`, `gpu-pickup.ts`, `gpu-contact.ts`, `compute-probe.ts` passent ce troisième argument : sans effet (il était inutilisé) mais le typage peut casser. |
| `DenoiseNode` réécrit en SVGF (#35318) | Éventuel débruitage de l’occlusion ou des cheveux ; exploratoire. |
| `TileShadowNode` / `ShadowNode` : ombres transmises (#35351, #35343) | Les cheveux utilisent leur propre transmittance dans le filtre de la clé ; à étudier seulement si l’on revoit ce chemin. |
| `TRAANode` échange l’historique au lieu de copier (#35299), TAA conserve les projections (#35313), `VelocityNode` (#35236) | Le studio a sa propre stabilisation des cheveux ; pas d’adoption. |
| `Info` : taille mémoire des textures compressées, mipmappées, cubes (#35291) | Mesure de mémoire GPU plus juste (aujourd’hui, « les chiffres de fichiers ne sont pas des mesures de VRAM »). |
| `ViewportDepthNode.depthToViewZ()` (#35375) | Simplification possible des reprojections de profondeur. |

### 2.4 Stratégie de montée de version

- **Lot T1 (après le 13 novembre)** : passer à `three@0.187.0` et
  `@types/three@0.187.0`, versions exactes, sur une branche dédiée.
- **Lot T2 (veille r188dev)** : *ne pas* dépendre d’un build `dev` dans `main`.
  Dans un worktree jetable, construire `three` depuis un SHA précis de `dev`
  (postérieur à #35402 / #35414) avec `npm pack`, l’installer dans ce worktree
  seulement, et mesurer les quatre points qui comptent : MRT fusionnées,
  GTAO demi-résolution, `compileAsync()`, horodatages GPU. Résultat : un
  rapport et une liste « à adopter dès r188 + 2 semaines ». Aucun merge.
- **Lot T3** : à la sortie de r188 (+ 2 semaines), refaire T1 avec ce rapport.

---

## 3. Vagues de travail

Ordre recommandé : la vague 1 sécurise les mesures et la base technique ; la
vague 2 améliore le ressenti ; la vague 3 ferme le P0 ; la vague 4 étend le
réalisme. Chaque lot est indépendant sauf mention contraire.

### Vague 1 — Base et mesures

#### Lot H0 — Hygiène du checkout (petit, à faire en premier)

- `tests/zz-probe-lips.test.ts` : sonde d’une autre session qui attend
  `PROBE_OUT` et écrit des PNG. **Ne pas supprimer** sans accord : demander à
  l’utilisateur, puis l’exclure de `vitest.config.ts` (comme `.claude/**`) ou la
  déplacer dans `scripts/`.
- `scripts/jewelry/__pycache__/` : à ignorer dans `.gitignore`.
- Vérifier que `npm test -- --maxWorkers=1` est vert en dehors de cette sonde
  (867/867 au 9 novembre) avant toute montée de version, pour avoir une
  référence.

#### Lot R0 — Réconcilier les deux lignes (décision de l’utilisateur)

> **11 novembre : fusion prête, non commitée**, sur la branche `claude/integration-r0`
> (worktree `.claude/worktrees/integration-r0`, serveur Portly `studio-integration-r0` sur 3026).
> - **Choix de l’utilisateur** : les reflets continus gardent v13. Le dégradé devient `hair-shading-v16`
>   = v15 + `hair-tint-gradient-v1`, préférence `makeup-lab.hair-shading.v12`.
> - **Preuves** : v15 = v16 au pixel près hors teintes à dégradé, sur trois moteurs ; champs GPU identiques à r186.
> - **Tests** : 1 699/1 725 en un passage sous charge ; les 26 échecs étaient un vrai défaut, corrigé,
>   un fixture absent et des dépassements de délai, et les 8 fichiers concernés relancés passent (351/351).
>   Le build réussit.
> - **Rapport** : `benchmarks/2026-11-11-fusion-r0-rapport.md` dans le worktree.
> - **Non inclus** : le travail non commité du checkout principal.

1. L’utilisateur choisit le modèle cheveux qui garde `hair-shading-v13`.
   L’autre est renuméroté (v16 ou suivant), avec sa propre préférence
   versionnée. Une étude ou une préférence déjà enregistrée sous l’ancien
   numéro doit retrouver exactement le modèle qu’elle désignait.
2. Fusionner sur une branche neuve, sans réécrire les branches existantes.
   Les sessions propriétaires des deux lignes doivent avoir commité leur
   travail avant.
3. Fusionner AGENTS.md et les rapports en conservant les deux historiques.
4. Recette : suite complète, `hair-realism-proof` sur les deux modèles et sur
   les retours v12, `render-quality`, et `three-ab-drive` sur la branche fusionnée.

#### Lot T1 — Three publié (après R0 ; r188 attendu le 25 novembre, + 2 semaines)

La branche r188dev remplace la montée intermédiaire vers r187. Les étapes
ci-dessous s’appliquent au passage de `file:…188.0-dev…tgz` à `0.188.0` publié,
comparé à la ligne r188dev et à r186.

1. Avant toute modification, capturer les références sur r186.1 :
   - WGSL généré des noyaux de peinture, prélèvement, contact, étalement
     (méthode de `benchmarks/flow-wgsl-*.txt`) ;
   - images de référence des bancs : `pigment-qualification`,
     `density-qualification`, `hair-realism-proof`, `hair-camera-proof`,
     `eye-lighting-proof`, `iris-color-proof`, `collections-drive.mjs`,
     `layer-allocation-drive.mjs`, `history-proof` ;
   - mesures `perf-studio-drive.mjs` / `perf-features-drive.mjs` (bundle figé).
2. Mettre à jour les deux versions exactes dans `apps/web-studio/package.json`
   et `package.json`, `npm install`, `typecheck`, corriger les API retirées.
3. Contrôler chaque ligne du tableau 2.2.
4. Critères d’acceptation :
   - WGSL des noyaux identique, ou chaque différence expliquée **et** champs
     GPU = CPU aux tolérances existantes (1e-5 champs, 2/255 composition) ;
   - égalité au bit près de l’historique et des checkpoints sur les trois
     moteurs (WebGPU compute, CPU sur WebGPU, WebGL2) ;
   - pause pixel-identique partout ; projets `.makeup` v1/v2 et JSON relus ;
   - écarts d’image dus à three (ACES, spéculaire direct, GTAO) mesurés et
     montrés dans le rapport, avec captures avant/après ; aucun modèle du
     studio n’est renuméroté pour un changement de three, mais le rapport
     note la révision three dans les conditions de chaque banc ;
   - `npm test` complet, `build`, mesures de perf avant/après.
5. Rapport `benchmarks/2026-11-XX-three-r187-rapport.md`.

#### Lot P0 — Qualification de performance publiée (dépend de T1 de préférence)

Objectif : le livrable manquant du P0, et la base pour juger les lots P.

- Scène fixe documentée, 1080p et Retina 1,5× (panneau réel **et** sans
  écran), séquence prolongée (≥ 60 s) : médiane, 1 % low, P95 du retour
  pinceau (pointeur → image affichée), temps CPU / GPU, mémoire, chargement.
- Temps GPU par passe via `trackTimestamp` (fiable seulement avec #35414 :
  sinon utiliser des passes isolées et le signaler).
- Instantané mémoire du tas (~600 Mio) : part des champs CPU, morphs, cheveux,
  cache d’historique (64 Mio LRU).
- Compteur d’appels de dessin par image (le compteur du pilote se cumule :
  faire la différence entre deux images).
- Script réutilisable `scripts/perf-qualification-drive.mjs` + rapport. Ce
  rapport devient la référence de toutes les vagues suivantes.

#### Lot T2 — Veille r188dev — **fait par une autre session**

Voir `benchmarks/2026-11-09-three-r188-rapport.md` (branche `claude/three-r188`).
Points de ce plan qu’il ne couvre pas encore : effet de la fusion des MRT
(#35402) sur `hair-jitter-proof` / `hair-camera-proof`, et égalité du WGSL des
noyaux de peinture entre r186 et r188dev.

### Vague 2 — Fluidité (pistes du 8 novembre)

Toutes ces pistes ne changent aucun solveur. Celles qui changent l’image
exigent une comparaison d’images et, si l’apparence change, un nouveau modèle
versionné du réglage concerné.

| Lot | Piste (n° du 8 nov.) | Notes d’exécution |
| --- | --- | --- |
| **P2 — fait le 11 novembre, non commité**, sur `claude/integration-r0` (`benchmarks/2026-11-11-peinture-rayons-rapport.md` du worktree) : rayon 5 à 9 fois moins coûteux, mêmes intersections au bit près | Positions animées une fois par image + BVH remis à jour | Peinture : CPU 78–85 %. Construire un tampon de positions animées par image (rig `face-motion-rig.ts` + morphologie) et un BVH de la peau mis à jour (`refit`), puis lancer les rayons dessus. Preuve : jeu fixe de rayons → **même triangle, mêmes UV au bit près** qu’aujourd’hui, sur les neuf visages, formes extrêmes et visage vivant actif. Comparer à `computeMorphedAttributes()` (corrigé en r188dev) sans en dépendre. Garder les raycasts natifs des cheveux et le picking des fibres. Respecter la limite des huit tampons de sommets de la peau (aucun attribut ajouté). |
| **P3** | Build de production servi par Portly pour l’usage quotidien | Enregistrer un serveur Portly `studio-prod` (build + serveur statique 127.0.0.1). Le serveur de dev reste pour les preuves qui en dépendent. Documenter dans `RUNTIME.md` (nouvelle section). |
| **P4** | Pré-passe d’occlusion sans cheveux/fibres, ou profondeur reprise de la passe principale | Jusqu’à 4 ms en Full HD. Commencer par mesurer (lot P0). Pistes : couche de rendu dédiée pour exclure cheveux et fibres de `prePass`, cible **profondeur seule** (r187). Le correctif GTAO demi-résolution de r188dev (#35361) peut changer la conclusion : le noter. Versionner `studio-light` si l’ombrage change visiblement. |
| **P5** | Résolution adaptative | Au repos et en rotation seulement, jamais pendant un geste (netteté du contour). Hystérésis, plancher de densité, réglage DialKit « Résolution adaptative » mémorisé hors look/projet. `sizeStale` / `setSize` dans `frame()` comme aujourd’hui ; invalider les historiques temporels des cheveux à chaque changement de taille (déjà prévu). |
| **P6** | Nombre de fibres réglé sur le temps d’image | En plus des bandes de zoom 1 200 / 3 000 / 4 800 ; plages de dessin seulement, sans reconstruire les buffers. Hystérésis lente ; stabilisation v7 inchangée. Banc `hair-camera-proof`. |
| **P7** | Moins de rendus React pendant les gestes | Instantané limité à un par image, panneaux mémoïsés, `useSyncExternalStore` si utile. Mesurer en **build de production** (le dev gonfle `jsxDEV`). Aucune donnée en retard au relâchement. |
| **P8** | Textures KTX2/Basis décodées en worker | 35 Mio de PNG. Normales et SRMF **linéaires**, `flipY=false` pour les atlas des cheveux : formats et espaces colorimétriques à préserver exactement. Requalifier `epic-skin-detail-v1` (signe de la normale, F0) et les atlas `epic-hair-cards-v1`. Pipeline hors ligne additif (fichiers ignorés par git), repli PNG conservé. Mesurer VRAM via `Info` (plus juste en r188). |
| **P9** | Disposition des tuiles dans un tampon plutôt qu’en constantes | Supprime la pause de 2 s à l’ajout de produit. Fort : égalité au bit près des champs et des checkpoints, adaptation `adaptCheckpoint()` / `boundaryKeys()` inchangée. À faire après P0 et T1. |
| **P10** | Un contexte WebGL partagé (étagère, présentoirs, pinceaux), shaders préparés | Libération correcte à la fermeture ; ne jamais redimensionner la scène pendant un geste. |

Ordre conseillé : P2 et P3 (ressenti immédiat), puis P4, P5, P7, P6, P8, P10,
P9.

### Vague 3 — Fermer le P0

| Lot | Contenu |
| --- | --- |
| **F1 — Matrice de conformité** | Tableau F-001…F-010 / T-001…T-020 de `02_DOSSIER_TECHNIQUE/04_PLAN_DE_TESTS.md` et du cahier : pour chaque exigence, preuve existante (test, harness, rapport), statut, écart. Livrable : `CONFORMITE_P0.md`. C’est un inventaire honnête, pas une déclaration de P0 terminé. |
| **F2 — Calques complets** | Opacité par calque, réordonnancement si le cahier l’exige. Probablement un nouveau marqueur dans MakeupLook (v0.15) : les anciens looks gardent leur lecture ; `boundaryKeys()` / `reach()` doivent absorber l’opacité ; historique exact. |
| **F3 — Applicateurs différenciés** | Vérifier ce que `BRUSH_CONTACT_MODEL.md` et les douze applicateurs couvrent déjà ; combler l’écart avec le cahier via un modèle versionné, sans toucher `finite-brush-v1`. |
| **F4 — Recette anatomique peinte** | Peinture réelle paupières / teint / lèvres / joues sur les neuf visages, face/profil/gros plan, formes extrêmes, coutures et frontières de densité. Étend `tests/anatomy.test.ts` et un pilote navigateur. |
| **F5 — Pont image / clip** | Appliquer un `MakeupLook` à une image ou un court clip fourni explicitement par l’utilisateur : détection MediaPipe déjà en dépendance, projection vers le canonique, composition. Commencer par un ADR dans `02_DOSSIER_TECHNIQUE` (sans modifier l’archive reçue : nouveau fichier). Aucune donnée envoyée hors de la machine. |

### Vague 4 — Réalisme

| Lot | Contenu |
| --- | --- |
| **R1 — Diffusion sous-surfacique** | `skin-shading-v2` : SSS en espace écran ou par diffusion de texture, comparé à `MeshSSSNodeMaterial` (r188dev) comme référence. v1 conservé à l’identique ; GPU = CPU sur les sorties de peau composées. |
| **R2 — Occlusion de la bouche, cils section 6** | Restes de `eye-surround-v1` et du bilan du 28 octobre. |
| **R3 — Calibration couleur** | ColorChecker pour `pigment-km-v1` → `pigment-km-v2` ; recettes multi-pigments. Ne jamais présenter le modèle comme une mesure avant calibration. |
| **R4 — Coupes supplémentaires** | Piste C1 du 9 novembre : UpdoBuns, PulledBack, BobSlick, SweptUp par la chaîne additive existante ; puis R3 cheveux (profil de fibre par coupe). |
| **R5 — Surveillance** | L’échec isolé « pause non identique en v15 » (1/4, WebGPU compute) : relancer le banc après T1 et à chaque lot qui touche les cheveux ; l’expliquer avant d’ajouter un modèle cheveux. |

---

## 4. Ce qu’Opus doit livrer à la fin de chaque lot

- La branche, les fichiers modifiés (chemins nommés), sans commit sauf demande.
- Le rapport dans `benchmarks/`, la ligne `AGENTS.md`.
- Les commandes de preuve relançables et leur sortie résumée, échecs compris.
- Ce qui n’a pas été vérifié, dit explicitement.

## 5. Sources de la veille Three.js

- Releases : <https://github.com/mrdoob/three.js/releases> (r187, 30 octobre 2026)
- Branche de développement : <https://github.com/mrdoob/three.js/commits/dev>
  (commits du 30 octobre au 10 novembre 2026 relus le 10 novembre)
- npm : `npm view three time`, `npm view @types/three dist-tags`

## 6. Pistes à envisager

**MetaHuman Maker — ajouté le 18 novembre 2026.** Cet outil Blender de TREE Industries pourrait servir à préparer un nouvel avatar à partir d’un maillage ou de photos. Le projet documente un export GLB statique et un export web distinct avec contrôles faciaux et coiffures. La préversion distribuée cible Windows x64, Blender 5.2 et Unreal Engine 5.8. Si la piste est retenue, commencer par comparer un visage exporté à MakeupNeutral dans le studio, en vérifiant les UV de peau et de maquillage, le placement d’une coiffure et le rendu d’un look existant jusqu’aux oreilles et au cou. [Dépôt et plateformes prises en charge](https://github.com/TREE-Ind/MetahumanMaker) · [Exports pour le Web et Three.js](https://github.com/TREE-Ind/MetahumanMaker/blob/main/docs/workflows.md#web-and-threejs)
