# Lot 34 — Ergonomie & Confort : Liquid Glass, Miroir de loge, Clic droit pinceau, Menu radial `Tab`, Lumière directe, Nuanciers vivants & « Discussion au salon »

Date : 4 décembre 2026  
Branche : `t3/lot34-liquid-glass-ux`

## Résumé

Ce lot livre les cinq évolutions d’ergonomie et de vie du studio sans toucher au schéma `MakeupLook` / `.makeup`, sans modification dans `crates/` ni `packages/`, sans ajout de texture ni d’attribut de sommet à la peau (pipelines inchangés à `39/42`), et en ramenant le budget JS gzip **sous** les seuils de qualification (`check:performance`).

### 1. Mode « Miroir de loge » & Overlays Liquid Glass
- Feuille de styles dédiée `apps/web-studio/src/liquid-glass.css` avec la recette « Liquid Glass » (un seul `backdrop-filter: blur(18px) saturate(1.8) brightness(.9)` par surface, hiérarchie `--lg-tint` 42 % dock / 70 % panneaux / 77 % menu contextuel, état actif ivoire `#e7e8d8` / `#16171b`, anneau `:focus-visible` `#fff3a7`, cibles tactiles ≥ 44 px).
- Respect de `prefers-reduced-transparency: reduce` (détection réactive via `useSyncExternalStore`) et bascule manuelle `.solid-ui` persistée dans `makeup-lab.liquid-glass.v1` (`apps/web-studio/src/liquid-glass.ts`, enregistrée dans `apps/web-studio/src/storage-keys.ts`).
- Bascule depuis la barre de scène (« Miroir »), la palette de commandes (`⌘/Ctrl+K`) et le raccourci `H` : déploie le canevas 3D en plein écran avec rail gauche en overlay (`apps/web-studio/src/LiquidGlassOverlay.tsx`, chargé en `React.lazy`), dock vertical d’outils pinceaux (Déposer, Estomper, Effacer, Coton, Rotation, Symétrie, Recharger, Lumière directe, Menu radial, Annuler/Rétablir), tiroir rapide d’options graphiques (ambiance, qualité, détails peau, mèches animées, discussion au salon, verre/opaque) et bouton discret « Quitter le miroir » en haut à droite.
- Conteneurs d’overlays en `pointer-events: none` (enfants en `pointer-events: auto`) et cascade `Escape` : popover pinceau → lumière directe → menu radial → quitter Miroir de loge.

### 2. Clic droit pinceau façon Photoshop & Menu radial `Tab`
- **Clic droit bref** sur la toile (`apps/web-studio/src/App.tsx` + `isBriefRightClick` dans `liquid-glass.ts`) : déplacement `< 5 px` et durée `< 350 ms` ouvre `apps/web-studio/src/BrushContextMenu.tsx` (chargé en `React.lazy`), recadré dans le viewport (`clampPopoverPosition`), avec outils rapides, Taille, Intensité/Opacité, Dureté/Débit, Angle, Symétrie, Recharger et Annuler. Un **clic droit + glisser** (`≥ 5 px` ou `≥ 350 ms`) laisse le panoramique `OrbitControls` intact.
- **Menu radial `Tab`** (`apps/web-studio/src/RadialBrushMenu.tsx`, chargé en `React.lazy`) : ouvert par `Tab` sur la scène (hors champs de saisie et modales ouvertes) ou depuis le dock du Miroir de loge. Supporte le clic direct et le geste maintenir-`Tab` / survoler / relâcher (`≥ 180 ms`), fermeture sur clic extérieur ou `Escape`.

### 3. Lumière directe (orientation rapide de la `keyLight`)
- `apps/web-studio/src/studio-lighting.ts` (`setDirectLight`, `getDirectLightAngles`, `hasDirectLightOverride`) et `apps/web-studio/src/studio.ts` permettent d’orienter en direct l’azimut (`−135°..+135°`) et l’élévation (`−25°..+75°`) de la `keyLight` sans impacter `MakeupLook`. Tout changement de préréglage d’éclairage réinitialise proprement l’écart.
- `apps/web-studio/src/DirectLightPad.tsx` (chargé en `React.lazy`), accessible via le raccourci `L` ou le rail Miroir de loge : dôme interactif (pointeur + flèches clavier), lecture numérique en degrés et bouton « Rétablir ».

### 4. Nuanciers vivants
- `swatchFinish` et `swatchClass` dans `apps/web-studio/src/kit.ts` déduisent le fini optique (`matte`, `satin`, `gloss`, `glitter`) depuis les paramètres existants du produit (`family`, `roughness`, `specular`, `fx.glitter`, `fx.duochrome`), sans aucune texture WebGPU supplémentaire.
- Rendu CSS dédié dans `apps/web-studio/src/liquid-glass.css` appliqué sur `ProductCollections.tsx`, `LayersPanel.tsx`, `FocusPalette.tsx`, `App.tsx` et les nouveaux overlays.

### 5. Visage vivant au repos — « Discussion au salon » muette (`face-talk-v1`)
- Ajout additif et déterministe dans `apps/web-studio/src/face-motion.ts` (`FACE_TALK`, `SALON_TALK_KEY = 'makeup-lab.salon-talk.v1'`, `salonTalk` sur `FaceMotionSettings` / `FaceMotionInput`, `salonTalkEnabled`, `FaceMotionDirector.salonNod` et `salonTalkLevel`), avec PRNG dédié pour ne jamais perturber la séquence historique de `face-motion-v1`.
- **Intégrité absolue** : `FACE_MOTION`, `FACE_MOTION_CHANNELS`, `scripts/face-motion/channels.mjs` et les GLB restent inchangés bit à bit. Absent des options ou sous `prefers-reduced-motion: reduce`, le mode reste inactif.
- Enchaîne des cycles syllabiques fluides (`jawRelax`, `lipsPout`, `lipsPress`, `softSmile`, `browRaise`, `softSquint`, micro-regards `lookLeft/Right`) alternant avec des pauses d’écoute complice et de doux micro-hochements (`HeadPoise.followGaze` dans `head-poise.ts` et `painting-face-motion.ts`).
- **Sécurité peinture** : sur `holdMouth === true` ou tracé actif, la parole s’estompe immédiatement (`fadeOutTau = 0,03 s`) jusqu’à `0` exact.
- Exposé dans DialKit sous `Visage vivant.Discussion au salon` (`apps/web-studio/src/RenderDials.tsx`), sans perturber l’ordre de `.render-settings` ni `render-detail.ts`.

## Budget JS gzip (`scripts/perf-qualification.vite.config.mjs` + `zlib.gzipSync`)

Pour absorber le Lot 34 avec une marge nette positive sur le budget critique (`799 981 / 800 000 o` initial et `1 939 617 / 1 940 000 o` total avant ce lot) :
- Tous les nouveaux panneaux UI (`LiquidGlassOverlay`, `BrushContextMenu`, `RadialBrushMenu`, `DirectLightPad`) sont chargés en `React.lazy`.
- `FaceEditor`, `FaceGallery` (`StudioInspector.tsx`), `HairGallery` (`RenderDials.tsx`) et les modules de portraits (`App.tsx`) sont chargés à la demande hors démarrage maquillage.
- `fiber-contact.ts` et `fiber-contact-data.ts` n’importent plus `three/webgpu` au runtime (`ContactVec3` structurellement compatible avec `THREE.Vector3`), évitant l’inclusion dupliquée de `three.core.js` dans `fiber-contact-worker` (`55 472 o` → `30 557 o` gzip, tests `fiber-contact` et `fiber-contact-dense` inchangés et validés en WASM).

| Métrique | Avant Lot 34 | Après Lot 34 | Plafond | Marge |
| --- | ---: | ---: | ---: | ---: |
| JS initial minifié | `2 647 005 o` | `2 641 975 o` | `2 700 000 o` | `+58 025 o` |
| **JS initial gzip** | `799 981 o` | **`798 084 o`** | `800 000 o` | **`+1 916 o`** |
| JS total minifié | `8 102 933 o` | `8 054 418 o` | — | — |
| **JS total gzip** | `1 939 617 o` | **`1 928 080 o`** | `1 940 000 o` | **`+11 920 o`** |

## Vérifications exécutées

- `npx oxfmt --check` : OK (838 fichiers).
- `npx oxlint` : 0 erreur sur tout le dépôt ; **0 warning / 0 erreur** sur les 22 fichiers créés ou modifiés par le Lot 34.
- `npm run typecheck` (`tsc --noEmit`) : OK.
- `npx vitest run tests/lot34-ergonomics-salon.test.ts tests/face-motion.test.ts tests/storage-keys.test.ts tests/render-detail.test.ts tests/ergonomics.test.ts tests/fiber-contact.test.ts tests/fiber-contact-dense.test.ts` : **7 fichiers / 58 tests réussis**.
- `npm run build` : OK (`vite build` sans avertissement d’import dynamique inefficace).
- Vérification budget gzip via `scripts/perf-qualification.vite.config.mjs` : `initialGzip = 798 084 o ≤ 800 000 o`, `totalGzip = 1 928 080 o ≤ 1 940 000 o`.

## Corrections suite à la revue indépendante (Gemini 4 Neon)

- **Navigation clavier `Tab` & `Escape` (`App.tsx`, `RadialBrushMenu.tsx`)** : ouverture de `RadialBrushMenu` sur `Tab` restreinte au focus effectif sur `<canvas>` dans `.stage` ; flèches directionnelles (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`) ajoutées entre les `menuitem` ; `onHoverAction` stabilisé via `useCallback` (focus initial séparé du cleanup) ; `Escape` aligné sur le `z-index` (`radialMenu` → `brushMenu` → `directLightOpen` → `mirrorMode`), actif depuis un curseur `range` et respectueux de `dialog[open]`.
- **Mode Miroir de loge & cibles tactiles (`liquid-glass.css`)** : sélecteurs réels `.viewport-heading`, `.viewport-section`, `.shelf-panel`, `.shelf-rail` et `.studio-layout.is-setup-step:not(.is-shelf-open)` ; `min-height: 44px` sur `.lg-slider-group input[type='range']` ; `max-height: calc(100dvh - 24px); overflow-y: auto;` sur `.lg-context-menu`.
- **Clic droit pinceau (`BrushContextMenu.tsx`, `App.tsx`)** : retrait de `onClose()` sur `onContextMenu` du backdrop (évite la fermeture immédiate sous Windows/Linux), mesure dynamique `useLayoutEffect` (repli `530 px`), débit aligné sur `0,1–2,0 ×` (défaut `1`), nettoyage `rightClickStart` sur `pointercancel`.
- **Discussion au salon, `fiber-contact` & lumière directe (`face-motion.ts`, `studio.ts`, `fiber-contact.ts`, `App.tsx`)** : intensité `stepSalonTalk` autorisée jusqu’à `0`, suivi de `headPoise.rotation.x` dans `changed`, `ContactVec3.distanceTo` via `Math.sqrt(distanceToSquared)` (parité 1 ULP), réinitialisation de `directLightState` au changement de préréglage, garde `mobile`/`ready` dans `⌘K` et `choosePortrait`/`choosePortraitAppearance`.
- **Budget final vérifié** : JS initial gzip **`798 110 / 800 000 o`** (`+1 890 o`), JS total gzip **`1 928 390 / 1 940 000 o`** (`+11 610 o`), `39/42` pipelines.
