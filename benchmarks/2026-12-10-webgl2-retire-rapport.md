# WebGL2 retiré du studio — 10 décembre 2026

## Demande

« fais l'étape 2, supprime le code WebGL2 ». L'étape 1 (même jour) avait sorti WebGL2 des preuves obligatoires
(`2026-12-10-webgl2-hors-preuves-rapport.md`). Cette étape retire le moteur WebGL2 du studio lui-même.

## Ce qui change

Studio (`apps/web-studio/src/`) :

- `studio.ts` : le paramètre `?backend=webgl` (`forceWebGL`) n'existe plus. Sans `navigator.gpu`, le studio
  s'arrête avant de créer le moteur de rendu. Si `navigator.gpu` existe mais qu'aucun adaptateur ne répond, Three
  bascule seul vers WebGL2. Le studio le détecte après `renderer.init()` et s'arrête aussi. Dans les deux cas,
  l'écran d'erreur habituel affiche `WEBGPU_REQUIRED` : « Ce navigateur n'expose pas WebGPU : le studio en a
  besoin. Ouvrez-le dans une version récente de Chrome, Edge ou Safari. ». L'instantané annonce toujours
  `backend: 'WebGPU'` une fois prêt.
- `compute-probe.ts` : la branche « Backend WebGL2 : calcul GPU indisponible » est retirée. Le statut
  `unavailable` reste la valeur d'attente de l'instantané initial.
- `ring-environment.ts` : `loadRingEnvironment(preset)` ne reçoit plus le moteur de rendu, qui ne servait qu'au
  test WebGL2.
- Commentaires mis à jour dans `studio.ts` (sonde de coût GPU) et `zone-outlines.ts`.

Restent en place :

- le **repli CPU** (`?paint=cpu`), qui reste la référence GPU = CPU. Le studio l'utilise aussi si la sonde
  compute échoue ;
- le compositeur WebGL2 de l'**essayage caméra** (`camera-webgl.ts`). C'est un calque 2D sur la vidéo, pas le
  moteur 3D. Son repli Canvas 2D est inchangé ;
- les deux petites visionneuses `THREE.WebGLRenderer` (`BrushViewer.tsx`, `CollectionViewer.tsx`) des pinceaux et
  des collections, chargées à la demande, sans peau ni maquillage.

Pilotes et bancs (`scripts/`) :

- `proof-engines.mjs` : `withWebGL` et `isWebGL` sont retirés. `selectEngines` ne filtre plus que sur la liste
  demandée.
- Les profils `webgl` sont retirés de ces pilotes : `lot30-fx`, `lot6-integration`, `lot6-shade-swap`,
  `paint-uv-repair`, `zone-outlines`, `challenge`, `eyelash-color`, `lot24-render-demand`, `lot25-shades`,
  `jewelry-roots-proof`, `mobile-performance`, `lot4-library`, `lot40c-glass` (partie `webgl`) et
  `lot5-options-backends.sh`. `option-effect-delta` compare désormais `gpu` et `cpu`.
- `lot3-drive` et `lot6-history-drive` gardaient la mise en page mobile émulée sur leur profil WebGL2. Ce profil
  devient `mobile` sur WebGPU, pour ne pas perdre cette couverture.
- Les pilotes à mode explicite (`collections`, `continuous-skin`, `continuous-studio`, `cosmetic-surface`,
  `layer-allocation`, `skin-boundary`, `alar-contact`, `mascara-contact`) refusent le mode `webgl`.
- Les bancs isolés qui créaient eux-mêmes un moteur WebGL2 (`skin-proof`, `skin-translucency-proof`,
  `studio-frame-proof`, `hair-fibres-render`) n'ont plus l'option. Les 22 bancs historiques qui étiquetaient
  leurs sorties `webgl` ont perdu cette branche.
- `browser-resilience.js` : le contrôle « repli WebGL2 utilisable » devient « sans WebGPU, refus explicite ».

Documentation : `AGENTS.md` (décision du 10 décembre, harness des cheveux), `RUNTIME.md`.

## Vérifications

| Contrôle | Résultat |
|---|---|
| `tsc --noEmit` | 0 erreur |
| `oxlint` | 0 erreur |
| `oxfmt --check` sur les fichiers modifiés | conforme |
| `node --check` sur les pilotes `.mjs` | conforme |
| `check:performance`, worktree propre avec ce seul changement | JS initial 768 433 o, total 1 939 359 / 1 940 000 o, 39/42 pipelines, `perf=0` |
| Même mesure à `f18b8a8` sans ce changement | total 1 939 338 o (+21 o gzip, −100 o minifiés) |
| `vitest run`, checkout partagé | 2 467 réussis, 25 échecs dans `avatar-surface` et `face-motion-pointer` |
| Ces deux fichiers, worktree propre, avec et sans ce changement | mêmes 8 échecs dans les deux cas : 5 coupes `safehair-*` (fichiers de couverture absents), 3 tests de pose de `face-motion-pointer`. Les 17 autres échecs du checkout partagé viennent des modifications en cours d'autres sessions |

Navigateur headless (Chrome, studio de développement sur 5194, canevas masqué, sans capture) :

| Cas | `backend` | Peinture | Erreur |
|---|---|---|---|
| WebGPU | WebGPU | WebGPU compute | aucune |
| ancienne URL `?backend=webgl` | WebGPU | WebGPU compute | aucune (paramètre ignoré) |
| `?paint=cpu` | WebGPU | CPU reference | aucune |
| `navigator.gpu` retiré | Initialisation | — | message `WEBGPU_REQUIRED`, affiché dans l'alerte |
| `requestAdapter()` → `null` (Three passe en WebGL2) | Initialisation | — | message `WEBGPU_REQUIRED`, affiché dans l'alerte |

Dans le checkout partagé, `check:performance` échoue sur le JS total (1 944 512 o). Le même contrôle passe dans
un worktree propre avec ce seul changement : l'écart vient des modifications en cours d'autres sessions dans ce
checkout.

## Conséquences

- Un navigateur sans WebGPU n'ouvre plus le studio. Avant, il le rendait en WebGL2 avec la peinture CPU.
- `lot4-library-drive` avec `PROOF_ENGINE=webkit` passait par WebGL2. Il ne fonctionne plus que si le WebKit de
  Playwright expose WebGPU.
- Les mentions « trois moteurs » et `?backend=webgl` des rapports et de `AGENTS.md` sont historiques.
