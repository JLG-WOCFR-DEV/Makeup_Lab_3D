# Lot 33 — Réalisme Macro (4 décembre 2026)

## 1. Périmètre livré

1. **Pinceau 3D vivant (`live-brush-v2`)** (`apps/web-studio/src/live-brush.ts`, `studio.ts`) :
   - Déformation souple en TSL (`MeshStandardNodeMaterial` sur `positionNode`) pour la touffe de poils (`InstancedMesh`) et l’éponge : compression le long de l’axe de contact proportionnelle à la pression (`uPressure`), évasement radial sous appui, et flexion amortie opposée à la vitesse du tracé (`uVelocity`) dans le repère de la touffe, avec retour exact au repos (`relax()` / `resetDynamics()`) sans bloquer la mise au repos à 0 FPS.
   - Pool de 13 vecteurs pré-alloués dans `LiveBrush` : **0 allocation par image** pendant le survol et le tracé.
   - **Teintage progressif de la pointe** (`colorNode`, `uTipTint`, `uTipCharge`) piloté par `product.parameters.opticalTintLinear` et la charge (`brushReserve` / `blenderReserve`), nettoyé à vide ou sur gomme/coton.
   - Chargé à la demande dans `Studio.init()` via `import('./live-brush')` en parallèle de l’avatar (hors chunk d’entrée initial), préservant le budget `check:performance`.

2. **Lèvres macro réactives (`lip-microfold-v1`)** (`apps/web-studio/src/skin-shading.ts`, `paint-material.ts`, `avatar-surface.ts`, `RenderDials.tsx`, `render-preferences.ts`) :
   - Micro-relief vertical procédural des lèvres en TSL dans l’enveloppe UV canonique `upperLip`/`lowerLip` (`mx_noise_float` déjà préchauffé par `primeSkinNoise`), **0 texture, 0 attribut de sommet, 0 pipeline ajouté**.
   - Commutable par uniforme (`SkinNodeMaterial.lipMicrofoldNode`, `0` par défaut) sans recompilation shader : accentué sous un fini mat/velours (`matteBoost`), et **lissé dynamiquement** là où le film gloss/véhicule (`clearcoat`) est épais (`glossSmooth`), avec fondu anti-crénelage `fwidth`.

3. **Peau vivante : sébum zone T & matification (`skin-sebum-v1`)** (`apps/web-studio/src/skin-shading.ts`, `paint-material.ts`, `avatar-surface.ts`, `RenderDials.tsx`, `render-preferences.ts`, `storage-keys.ts`) :
   - Masque UV canonique procédural à quatre lobes gaussiens (front, arête du nez, pointe/ailes du nez, menton), **0 texture, 0 attribut, 0 pipeline ajouté**, désactivé par défaut (`0/255` au démarrage).
   - Réduit la rugosité et renforce l’intensité spéculaire sur peau nue, puis **se matifie en temps réel** dès qu’une poudre (`powder`) ou un fond de teint mat (`cover` + rugosité élevée) recouvre la zone.

4. **Yeux macro : ombre douce des cils (`lash-shadow-v1`) & hétérochromie** (`apps/web-studio/src/eye-color.ts`, `eye-shading.ts`, `skin-shading.ts`, `avatar-surface.ts`, `RenderDials.tsx`, `render-preferences.ts`, `storage-keys.ts`) :
   - **Ombre douce procédurale des cils** sur la paupière supérieure en UV canonique (arc parabolique calé sur les repères MediaPipe du bord ciliaire supérieur, renforcé vers le coin externe), appliquée en TSL sur la diffuse directe et l’AO de peau (**0 texture, 0 attribut, 0 pipeline ajouté**, désactivée par défaut).
   - **Hétérochromie** : uniformes indépendants gauche (`+X`) et droite (`-X`) dans `eye-color.ts` (`setEyeColors`, `resolveEyeColors`, `eyeMeshSide` dans `eye-shading.ts`), préservant à 100 % `setEyeColor()` et `EYE_COLORS` quand les deux yeux sont identiques. Exposée dans DialKit (`Yeux.Hétérochromie` + `Yeux.Œil droit`) et mémorisée sous `makeup-lab.eye-color-right.v1`.

## 2. Invariants vérifiés

- **Schémas `MakeupLook` et `.makeup`** : aucun changement ; `crates/` non touché.
- **Rendu au démarrage (`0/255`)** : les trois options de peau (`lip-microfold-v1`, `skin-sebum-v1`, `lash-shadow-v1`) sont désactivées par défaut (`uniform = 0`), et l’hétérochromie est `null` par défaut (les deux yeux reçoivent la même teinte historique).
- **Limites matérielles de la peau** : **+0 attribut de sommet** (limite stricte 8 respectée), **+0 texture fragment** (limite stricte 16 respectée), **+0 pipeline WebGPU au chargement (`39/42`)**.
- **DialKit & stockage** : ordre `.render-settings` et cibles ≥ 44 px préservés, aucun `persist` DialKit, aucun import CSS Google Fonts ; 4 nouvelles clés inscrites dans `storage-keys.ts` (`makeup-lab.eye-color-right.v1`, `makeup-lab.lip-microfold.v1`, `makeup-lab.skin-sebum.v1`, `makeup-lab.lash-shadow.v1`).

## 3. Mesures vérifiées (via Portly sur `t3/lot33-macro-realism`)

| Vérification | Résultat mesuré | Seuil / attendu |
|---|---|---|
| `oxfmt --check` (14 fichiers modifiés/créés) | **PASS** (0 écart) | 0 écart |
| `oxlint` (13 fichiers TS/TSX modifiés/créés) | **PASS** (0 erreur, 0 avertissement) | 0 erreur, 0 avertissement |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit 0) | exit 0 |
| `npm run build` | **PASS** (`2,39 s`) | exit 0 |
| `vitest` ciblé (`lot33-macro-realism`, `eye-color`, `eye-skin-models`, `collection-models`, `storage-keys`, `portrait-appearance`, `render-detail`) | **7/7 fichiers · 38/38 tests PASS** | 100 % |
| `npm run test:fast` + re-test fixtures (`brush-transfer`, `jewelry-import`) | **165/165 fichiers · 1 580 tests PASS** (1 ignoré, 0 échec) | 0 échec |
| `check:performance` — JS initial gzip | **`799 940 o`** (`2 646 889 o` minifié) | ≤ `800 000 o` (`2 700 000 o`) |
| `check:performance` — JS total gzip | **`1 939 606 o`** (`8 102 809 o` minifié) | ≤ `1 940 000 o` |
| `check:performance` — Pipelines WebGPU chargement | **`39` créés (`3` inutilisés, `0` doublon)** | ≤ `42` (≤ `4` inutilisés) |
| `check:performance` — Code réseau démarrage / premier visage | **`3 189 Ko`** / **`1 720 ms`**, **0 erreur WebGPU** | ≤ `3 300 Ko` / < `4 000 ms` |

## 4. Limites & points déduits

- **Mesuré** : compilation réelle des 66 modules WGSL (`660 Ko`) et 39 pipelines WebGPU sur Metal headless (`check:performance`, `erreurs: []`), taille exacte des chunks gzip, comportement dynamique/amortissement/teintage de `LiveBrush` v2, parité des masques UV procéduraux et persistance `localStorage` en Vitest.
- **Déduit / non mesuré dans ce lot** : captures macro comparatives A/B multi-moteurs (CPU-WebGPU et WebGL2) et chronométrage fin en gros plan yeux/lèvres (`≤ 0,8 ms`) à confirmer lors de la passe de qualification dédiée.
- **Approximations assumées** : `lip-microfold-v1`, `skin-sebum-v1` et `lash-shadow-v1` sont des approximations visuelles procédurales non calibrées (constantes versionnées), dépendant uniquement de l’UV canonique et des signaux déjà calculés (`clearcoat`, `roughness`, `powder`, `cover`).

## Corrections suite à la revue indépendante (Gemini 4 Neon)

- **`skin-sebum-v1` (`skin-shading.ts`)** : remplacement de `.pow(2)` sur `cu.sub(s.u)` / `cv.sub(s.v)` par `du.mul(du).add(dv.mul(dv))` pour éliminer le comportement indéfini WGSL/GLSL (`pow(x < 0, 2.0)`) et préserver la symétrie et l’invariant `0/255`.
- **`lip-microfold-v1` (`skin-shading.ts`)** : `.max(0).pow(0.7)` remplacé par `.max(1e-5).pow(0.7)` afin d’éviter `pow(0.0, y)` hors lèvres.
- **`lash-shadow-v1` (`skin-shading.ts`)** : isolation de la contribution `directDiffuse` par lumière (`previousDiffuse`) pour éviter le sur-assombrissement quadratique en multi-lumières.
- **Groupe `Yeux` en mode Simple (`RenderDials.tsx`)** : conditionnement du groupe sur `has(PATH.eyeColor)` au lieu de `has(PATH.eyeShading)` afin de conserver `Couleur`, `Hétérochromie` et `Œil droit` visibles en mode Simple par défaut tout en maintenant `advancedDialCount(fullConfig)` exact ; factorisation de `eyeColorOptions`.
- **`LiveBrush` (`studio.ts`, `live-brush.ts`)** : réinitialisation de la dynamique lorsque `hover()` masque le pinceau sur une zone interdite et remise à `null` de `this.model` dans `dispose()` (idempotent).
- **Budget `check:performance` final** : JS initial gzip `799 981 / 800 000 o`, JS total gzip `1 939 617 / 1 940 000 o`, `39/42` pipelines.
