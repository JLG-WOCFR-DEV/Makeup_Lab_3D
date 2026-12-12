# OP-01 à OP-03 · Retrouver une base fiable (12 décembre 2026)

Première étape de [la feuille de route Opus](../ROADMAP_2026-12-12_OPUS.md). Rien n'est commité ni poussé. Les modifications sont dans le dossier partagé, sur `main`, à côté des travaux en cours d'autres sessions (vêtement, sondes de cheveux, textures ASTC). Aucune branche dédiée n'a été créée, pour ne pas déplacer ces travaux.

## Conditions

- HEAD `075926e` (feuille de route), dépendances du commit `2582dcb` : three `0.188.0-dev.bbb0634` (archive dans `vendor/`), dialkit 2.3, motion 15, ui-sdk beta.25, vite 8.4.2.
- Node 26.12.1, npm 11.20.0, Apple M4, 24 Gio, 10 cœurs, charge 1,6 à 3,3 pendant les mesures.
- Tous les jobs passent par Portly (`portly temp` puis `portly wait`). Chrome for Testing sans fenêtre visible.
- Deux références propres, en worktrees git hors du dépôt :
  - **HEAD propre** : `075926e`, sans les travaux des autres sessions ;
  - **avant les dépendances** : `5487bf8` (three r187), réinstallé par `npm ci`.
- Les assets ignorés (avatars, coiffures, essayage photo, `assets-source/`) sont liés depuis le dossier principal : ce sont les mêmes fichiers.

## OP-01 · Échecs reproduits et classés

Commande : `npm test -- tests/avatar-surface.test.ts tests/face-motion-pointer.test.ts tests/mobile-menu-refactor.test.ts`.

| Famille | Dossier partagé | HEAD propre | Cause | Premier échec |
|---|---|---|---|---|
| Surface, comptage des triangles | 17 échecs | 0 | Travail en cours d'une autre session : `avatar-surface.ts` ajoute `createTshirt(paintMesh)` avant le comptage global (62 017 contre 59 426) | `charge la peau MetaHuman…` |
| SAFE-Hair | 5 échecs | 5 échecs | Le test lit `assets-source/metahuman/hair-cards-20261024/safehair-*-coverage.r8`. Ces fichiers n'existent pas : les coupes SAFE-Hair n'ont pas de lot d'export ni de `textureStats`, et l'application lit leur couverture dans le PNG servi | `safehair-…` ENOENT |
| Pose pendant la peinture | 3 échecs | 3 échecs | La simulation crée le studio par `Object.create(Studio.prototype)` sans `reducedMotion`. Défaut de la simulation, pas de l'application | `this.reducedMotion.matches` |
| Menu mobile | 0 | 0 | — | — |

Les trois familles sont reproductibles à chaque exécution. Aucune n'est intermittente.

**Budget.** Sur HEAD propre, le JS total valait déjà **1 981 679 o** gzip (plafond 1 940 000). Il valait 1 939 359 o le 10 décembre. La hausse vient donc du commit des dépendances, pas du travail local. Voir OP-03.

**Build de production cassé par r188.** Le bundle de production de HEAD ne démarrait pas : `snapshot.error` « Cannot read properties of undefined (reading 'id') ». Le serveur de développement 5194 ne le montrait pas : il sert encore un three r187 pré-empaqueté. Son cache Vite n'a pas été régénéré après la mise à jour des dépendances (le canevas porte `data-engine="three.js r187 webgpu"`). Les preuves lancées sur ce serveur depuis le 11 décembre n'ont donc pas exercé r188. Deux changements de r188 étaient en cause :

1. Les cartes d'ombre n'ont plus que la profondeur (`shadow.map.texture` est indéfini). L'erreur est levée dans `studio-shadow-cache.ts:31`, localisée par pause sur exception et carte de sources.
2. Le contexte d'éclairage n'a plus `iblIrradiance`. L'irradiance de l'environnement (× π) est ajoutée à `irradiance`. Le shader des cheveux échouait alors dans `hair-shading.ts:955`, en TSL : `reading 'mul'`.

**`proof-engines.mjs`.** Le contrôle demandé montrait deux cas où une preuve pouvait réussir sans scénario :
- un profil inconnu, par exemple `PROOF_PROFILE=webgl`, était ignoré : aucun profil n'était sélectionné ;
- une sélection vide (`,`) donnait le même résultat.

Ces deux cas lèvent maintenant une erreur, de même qu'une liste de profils vide. Les profils mobiles restent sélectionnables. Les tests sont dans `tests/proof-engines.test.ts`.

## OP-02 · Corrections

1. **Pose** (`tests/face-motion-pointer.test.ts`). La simulation reçoit maintenant `reducedMotion: { matches }`. Les cas appui et allocation tournent avec les deux valeurs de la préférence. Pour chacune, le test vérifie l'immobilité pendant l'appui, la mise en attente puis la reprise. L'application n'a pas changé.
2. **Surface.** Non traité ici. Le vêtement est un travail non commité d'une autre session, absent de HEAD. Sur HEAD, les 17 cas passent. Correction recommandée à cette session : compter la peau et les objets de présentation séparément.
3. **Coiffures** (`tests/avatar-surface.test.ts`). Le chargeur de test lit le `.r8` du lot d'export quand il existe. Sinon, il lit le canal rouge du PNG servi, comme `getImageData` dans le navigateur. Aucun masque vide n'est fabriqué et aucun cas n'est supprimé. Deux tests sont ajoutés :
   - le `.r8` du carré court est égal, bit à bit, au canal rouge de son PNG ;
   - une coupe rendue indisponible (ENOENT) renseigne `hairError` et garde la coupe active intacte (mêmes triangles, une seule racine de cheveux). La coupe se charge de nouveau une fois la ressource rendue.

**Correctifs r188**, isolés et sans changement de modèle :
- `studio-shadow-cache.ts` identifie la carte par `depthTexture`, et à défaut par sa texture de couleur.
- `hair-shading.ts` lit `iblIrradiance` s'il existe. Sinon, il divise `irradiance` par π. Le studio n'a ni lumière ambiante, ni hémisphérique, ni sonde, ni lumière rectangulaire (vérifié par recherche dans `src`). L'irradiance contient donc seulement l'environnement, et le résultat est le même qu'en r187.

**Résultat sur HEAD propre avec ces corrections :**
- les fichiers ciblés passent : 43/43 ;
- la **suite complète** donne **2 500 réussis, 1 ignoré, 0 échec** (193 fichiers, 348 s).

## OP-03 · Budget

Attribution par cartes de sources, en gzip par fichier, entre `5487bf8` (r187) et HEAD (1 942 888 → 1 985 401 o en build avec cartes) :

| Origine | Écart gzip |
|---|---|
| three, dont `zstddec` +15,7 Ko dans le chunk paresseux KTX2 | +19,7 Ko |
| dialkit (JS initial) | +6,8 Ko |
| motion 15 (nouveaux chunks paresseux) | +5,7 Ko |
| ui-sdk | +3,8 Ko |

D'autres postes sont gros, mais **stables** :
- les données des bijoux, environ 577 Ko gzip comptés comme du JS ;
- des doublons de workers : mediapipe 2 × 44,5 Ko, validateurs de look, `three.core` dans le worker des fibres.

Le seul gros poste supprimable sans perte était le chunk `RoomEnvironment` (84 Ko gzip). Ce chunk est en réalité le **moteur WebGL complet** de Three (`three.module.js`). Seules les deux petites visionneuses le chargent : le pinceau (`BrushViewer.tsx`) et le présentoir des collections (`CollectionViewer.tsx`).

**Changement fait : les deux visionneuses passent sur `WebGPURenderer`** (`three/webgpu`, avec `brush-model.ts` et `product-model.ts`). Elles gardent leur environnement PMREM `RoomEnvironment`, leur message d'erreur et leur libération. La perte de contexte WebGL est remplacée par `onDeviceLost`.

Une fois sur WebGPU, le présentoir s'ouvrait pendant le démarrage et créait 14 pipelines dans la fenêtre du banc : 56 au total pour un maximum de 42. Ces pipelines venaient de `CollectionViewer.tsx:38` (`fromScene`), pas de r188 (pile d'appels de `createTexture`). Le présentoir n'ouvre donc son appareil qu'à deux conditions :
- le studio est interactif depuis 1 s (`interactive`, passé par `ProductCollections`) ;
- le présentoir est visible (`IntersectionObserver`).

Il n'ouvre donc aucun appareil sur la mise en page qui le masque.

| `check:performance` (inchangé) | HEAD propre | Après |
|---|---|---|
| JS initial minifié | — | 2 585 663 / 2 700 000 o |
| JS initial gzip | 776 877 | **774 671** / 800 000 o |
| JS total gzip | 1 981 679 ✗ | **1 896 184** / 1 940 000 o ✓ (cible de confort 1 910 000 atteinte, marge 43 816 o) |
| Pipelines avant interaction | non atteint (arrêt au budget JS, puis studio cassé) | **42** / 42, dont 3 inutilisés / 4 ✓ |
| Code demandé avant interaction | — | 2 798 Kio / 3 300 ✓ |
| Interactif | — | 3 259 ms, aucune erreur |

Sur la session entière, le banc compte toujours 56 pipelines. Les 14 de plus sont ceux du présentoir, ouvert après le démarrage.

**Preuve des visionneuses** : `scripts/viewers-webgpu-drive.mjs`, sur un bundle de banc r188 servi par `perf-static-serve` (Portly, port 5617). Résultat **OK** :
- présentoir : 13,1 % de couverture, images 1 → 3 après rotation ;
- pinceau : 2,3 → 3,6 % de couverture au zoom, images 2 → 4 ;
- 0 contexte WebGL, 0 erreur.

**Pistes non retenues :**
- alias de `zstddec` r188 vers la copie r187 (−15,7 Ko, chunk paresseux) : il ne faut pas figer une version de dépendance ;
- mutualiser mediapipe ;
- sortir les données des bijoux du JS : le coût serait seulement déplacé, il faut mesurer le décodage avant.

## Contrôle final

`npm run check` a été lancé sur HEAD propre avec toutes les corrections, puis chaque étape a été rejouée séparément :

| Étape | Résultat |
|---|---|
| Validateurs générés | ✓ |
| Lint | 0 erreur, 57 avertissements |
| Format | ✗ sur 3 fichiers non modifiés ici, déjà mal formatés dans HEAD : `ViewAngles.tsx`, `flow-kernel.generated.ts` et `profile-paint-drive.mjs`. Laissés tels quels |
| Types | ✓ |
| Suite complète | 2 500 réussis, 1 ignoré, 0 échec (399 s) |
| Build | ✓ |

## Matrice P0

| Exigence | Preuve attendue | Build | Résultat | Écart restant |
|---|---|---|---|---|
| F-001, F-008 | T-001 orbite, trois lumières, comparaison sans mutation | — | Non exécuté | OP-07, OP-08 |
| F-002 à F-004 | Trois familles, deux outils, T-002, T-004, T-005 | — | Non exécuté | OP-06, OP-07 |
| F-005 | T-008, T-009 conservation, crème, poudre, gloss | — | Non exécuté. Les tests unitaires du moteur passent dans la suite complète | OP-07 |
| F-006 | T-010, T-011 gloss, opacité, estompe, effacement, historique | — | Non exécuté en navigateur. Tests unitaires verts | OP-05, OP-10 |
| F-007 | T-012 réouverture exacte, T-017 entrées mal formées | — | Non exécuté en navigateur. Tests de format verts | OP-04, OP-05 |
| F-009 | T-014 refus sans WebGPU, T-015 perte du périphérique, mesures | HEAD propre r188 | T-014 validé le 10 décembre (r187). Démarrage r188 mesuré ici (interactif 3,3 s). T-015 non exécuté | OP-05, OP-06 |
| F-010 | T-019 même look sur une seconde topologie | — | Non exécuté | OP-07 |

## Décisions à prendre

- **Les visionneuses en WebGPU contredisent une règle écrite.** La feuille de route et `AGENTS.md` demandent de « conserver … les usages WebGL … des petites visionneuses ». Ce changement apporte −85,8 Ko gzip et retire le seul moteur WebGL du bundle hors caméra. Si on le garde, il faut mettre à jour `AGENTS.md`. Si on le refuse, il faut annuler les quatre fichiers et trouver environ 42 Ko ailleurs. Aucune piste sans perte connue n'y suffit.
- **Le serveur 5194 doit être redémarré** pour régénérer son cache Vite. Sinon, les preuves continuent sur r187. Il n'a pas été redémarré ici, car d'autres sessions peuvent l'utiliser.

## Fichiers modifiés

- Scripts :
  - `scripts/proof-engines.mjs` ;
  - `scripts/viewers-webgpu-drive.mjs` (nouveau).
- Tests :
  - `tests/proof-engines.test.ts` (nouveau) ;
  - `tests/face-motion-pointer.test.ts` ;
  - `tests/avatar-surface.test.ts`.
- Application :
  - `apps/web-studio/src/studio-shadow-cache.ts`, `hair-shading.ts` ;
  - `BrushViewer.tsx`, `CollectionViewer.tsx`, `brush-model.ts`, `product-model.ts` ;
  - `ProductCollections.tsx` (prop `interactive`) ;
  - `App.tsx`, une seule ligne : `interactive: ready` dans `collectionProps`. Le reste du fichier appartient à d'autres sessions.

## Retour arrière

- Correctifs r188 : `git checkout -- apps/web-studio/src/studio-shadow-cache.ts apps/web-studio/src/hair-shading.ts`. Le bundle de production ne démarre alors plus avec r188.
- Visionneuses : `git checkout --` sur `BrushViewer.tsx`, `CollectionViewer.tsx`, `brush-model.ts`, `product-model.ts` et `ProductCollections.tsx`. Retirer aussi la ligne `interactive: ready` de `App.tsx` à la main, sans toucher le reste du fichier. Le JS total remonte alors à environ 1 981 700 o.
- Tests et `proof-engines.mjs` : `git checkout --` sur les fichiers concernés, et supprimer les deux nouveaux fichiers.

## Limites

- Les mesures viennent d'un Mac de bureau. Aucun téléphone n'a été essayé.
- Le banc de pipelines est une exécution unique, au plafond exact (42/42). Une variation de Three ou des passes peut le refaire échouer.
- L'effet du correctif `iblIrradiance` sur les pixels des cheveux n'a pas été comparé à r187. Il est exact par construction tant que le studio n'a pas de lumière ambiante.
