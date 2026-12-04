# Lot 31 — Coton micellaire, Palette « Dos de la main » (KM) & Audio ASMR synthétique (4 décembre 2026)

Feuille de route : `ROADMAP_2026-12-02_OPUS_CHATGPT.md`, lot 31. Branche `t3/lot31-coton-palette-asmr`, depuis `main` (`933c548`).

## Ce qui est livré

| Élément | Fichiers | Rôle |
| --- | --- | --- |
| Coton micellaire `micellar-cotton-v1` | `packages/paint-engine/src/micellar-cotton.ts`, `pickup.ts`, `atlas.ts`, `apps/web-studio/src/gpu-pickup.ts`, `gpu-paint.ts`, `pointer-stroke.ts`, `brush-assist.ts`, `shortcuts.ts`, `studio.ts`, `BlenderSupply.tsx`, `ToolOverlay.tsx`, `FocusPalette.tsx` | Dissolution progressive selon l’état du film (rapide sur poudres et films humides, résistante sur eyeliner/films secs → plusieurs passages), légère traînée réaliste par prélèvement + faible redépôt, indicateur de saturation/teinte (`cottonPadTint`), bouton « Nouveau coton » (`cleanBlender()`), raccourci clavier `C`, symétrie miroir, annuler/rétablir. Réutilise exactement les noyaux compute `GPUPickup` existants (+0 pipeline GPU) et les 8 Float32/produit de `paint-f32-v2` (0 changement de schéma). |
| Palette « Dos de la main » (Kubelka-Munk) | `packages/paint-engine/src/km-mix.ts`, `apps/web-studio/src/MixPalette.tsx`, `mix-palette.css`, `App.tsx`, `ToolOverlay.tsx` | Panneau non modal chargé en `React.lazy`, cibles ≥ 44 px, fermeture `Échap` + restauration du focus. Sélection de 2 à 3 produits, proportions normalisées, mélange physique Kubelka-Munk à deux flux ($K_{\text{mix}}, S_{\text{mix}}$, $R_\infty = 1 + (K/S) - \sqrt{(K/S)^2 + 2(K/S)}$, rugosité, spéculaire, fini) produisant un `CosmeticProduct` standard ajouté à la trousse courante et exportable/réimportable en `.makeup` sans perte ni changement de schéma. |
| Audio ASMR synthétique | `apps/web-studio/src/studio-audio-preference.ts`, `studio-audio.ts`, `storage-keys.ts`, `studio-types.ts`, `studio.ts`, `App.tsx`, `ToolOverlay.tsx` | Synthèse Web Audio API pure (bruit rose généré localement, 0 octet réseau, 0 MP3/WAV), désactivée par défaut, préférence locale `makeup-lab.studio-audio.v1` enregistrée dans `storage-keys.ts` (hors look et projet). Chargé en `import()` dynamique uniquement si activé ; création paresseuse de l’`AudioContext` au premier geste utilisateur ; isolation totale sans `AudioContext` (Node/SSR). Textures distinctes modulées par vitesse, pression et saturation (`powder`, `cream`, `gloss`, `pencil`, `cotton`) + clics doux (`tool`, `case`, `cotton`). |
| Budget initial | `apps/web-studio/src/FocusPalette.tsx`, `ResetDialog.tsx`, `LookComparison.tsx`, `ToolOverlay.tsx`, `App.tsx` | Chargement paresseux de `MixPalette`, `studio-audio`, `FocusPalette`, `ResetDialog` et `LookComparison` + icônes SVG légères dans la barre d’outils pour rester sous les plafonds `check:performance`. |
| Preuves | `tests/lot31-coton-palette-asmr.test.ts` (11 tests) | Mélange KM (identité, 2/3 produits, gloss, bornes, `.makeup` aller-retour `sameBits`), coton micellaire (poudre/humide vs eyeliner sec, plusieurs passages, traînée, bilan de masse, « Nouveau coton », non-régression `erase`, miroir, `.makeup`), audio ASMR (préférence par défaut, isolation Node sans `AudioContext`, création paresseuse). |

## Invariants vérifiés

- **Aucun changement de schéma `MakeupLook` ni `.makeup`** : `npm run check:validators` passe sans régénération ; `crates/makeup-core/` n’est pas modifié.
- **Non-régression stricte de la gomme historique (`erase`) et de l’estompeur (`smudge`)** : un geste `erase` sans préfixe `micellar-cotton-` exécute le code historique inchangé (et ne touche pas la réserve outil) ; `brush-pickup-v1` et `brush-pickup-v2` gardent leurs équations exactes sur CPU et GPU.
- **Conservation de masse du coton** : $\text{face}(P+B+V) + \text{released} + \text{carried}(P+B+V) + \text{removed}(P+B+V)$ est invariant après chaque passage et après « Nouveau coton » (`cleanTool`).
- **Parité CPU ↔ GPU** : `pickup.ts` et `gpu-pickup.ts` consomment les mêmes constantes gelées `micellarProfile(product)` et les mêmes 5 noyaux de transfert/budget (0 pipeline GPU supplémentaire).
- **Audio ASMR** : désactivé par défaut, 0 requête réseau, 0 erreur sans `AudioContext`, aucun nœud Web Audio alloué par échantillon de tracé (seuls `frequency`, `Q` et `gain` sont modulés sur la voix unique).

## Mesures

### Budget de performance (`scripts/perf-qualification.vite.config.mjs` + `scripts/load-shaders-drive.mjs`)

Note d’environnement : lors des mesures, le serveur HTTP interne de `Portly.app` (`PID 2356`) a cessé de répondre (`Error: Portly is not running and could not be launched`), empêchant l’exécution bout-en-bout du wrapper `npm run check:performance` (qui invoque `portly-cli temp`). Les deux contrôles exacts qu’exécute `check:performance` ont été exécutés directement dans le worktree :

| Indicateur | Mesuré | Plafond | Statut |
| --- | --- | --- | --- |
| JS initial minifié | **2 657 598 o** | 2 700 000 o | Conforme (−42 402 o) |
| JS initial gzip | **799 509 o** | 800 000 o | Conforme (−491 o) |
| JS total gzip | **1 939 785 o** | 1 940 000 o | Conforme (−215 o) |
| Chunk paresseux `MixPalette` | 7,24 kB (3,16 kB gzip) | — | 0 o au démarrage |
| Chunk paresseux `studio-audio` | 3,72 kB (1,60 kB gzip) | — | 0 o au démarrage |
| Code réseau au démarrage (`?step=makeup`) | **3 210 KiB** | 3 300 KiB | Conforme |
| Pipelines GPU au chargement (WebGPU compute) | **39** (699 Ko) | 42 | Conforme (+0 pipeline) |
| Pipelines jamais utilisés au chargement | **3** (17 Ko) | 4 | Conforme |
| Doublons de pipelines / erreurs console | **0 / 0** | 0 / 0 | Conforme |
| Premier visage / interactif (charge Mac 4,5) | **1 417 ms / 3 387 ms** | < 4 000 ms | Conforme |

### Qualité & tests

- `oxfmt --check` sur tous les fichiers ajoutés/modifiés : **vert** (0 écart).
- `npm run check:validators` : **vert**.
- `npm run lint` (`oxlint`) : **0 erreur**, 44 avertissements préexistants (identique à `main`).
- `npm run typecheck` (`tsc --noEmit`) : **vert**.
- `npm run build` : **vert**.
- Suite ciblée Vitest (19 fichiers : `lot31-coton-palette-asmr`, `lot30-atelier-fx`, `lot6-integration`, `storage-keys`, `pickup`, `boundary-pickup`, `film`, `flow`, `pigments`, `project`, `replay-cache`, `ergonomics`, `brush-assist`, `brush-contact`, `brush-transfer`, `cosmetic-finish`, `continuous-skin`, `layer-allocation`, `shade-swap`) : **19/19 fichiers, 227/227 tests passés** en 5,09 s (dont 11/11 pour Lot 31, y compris les allers-retours `.makeup` à 1024² vérifiés au bit près via `sameBits`).

## Limites

- Le coton micellaire s’appuie sur le préfixe d’identifiant `micellar-cotton-` sur un geste `mode: 'erase'` pour préserver à 100 % les schémas `MakeupLook` v0.5–v0.25 et le format `.makeup` v1/v2 sans casser la parité `crates/makeup-core/`. Modifier ses constantes exige un nouveau modèle versionné.
- Le disque de coton n’a pas encore de maillage 3D dédié sur le curseur `LiveBrush` (prévu dans l’évolution pinceau vivant du Lot 33) : la teinte et la saturation sont affichées en direct dans le panneau `BlenderSupply`.
- Le mélangeur Kubelka-Munk ne propage pas les finis créatifs `fx` (duochrome/paillettes/fluorescence) des produits de l’Atelier FX : un mélange reste un produit beauté standard compatible avec toutes les versions d’étude récentes.
- Relancer `npm run check:performance` via Portly une fois `Portly.app` redémarré pour confirmer l’exécution intégrée du wrapper.

## Corrections suite à la revue indépendante (Gemini 4 Neon)

- **Bloquant 1 — Capacité coton micellaire vs `paint-f32-v2` / `crates/makeup-core`** : `MICELLAR_COTTON.capacityMultiplier` ramené à `1` (`brushCapacity(product)`) dans `micellar-cotton.ts` et suppression de `micellarCapacity` dans `studio.ts`. Un coton saturé reste désormais 100 % valide pour `validateCheckpoint()` (TS) et `project_io.rs` (Rust), sans saut de jauge au passage `cotton` ↔ `smudge`.
- **Bloquant 2 — Régions sourcils dans le mélangeur KM** : `rightEyebrow` et `leftEyebrow` ajoutées à `EXCLUDED_REGIONS` et filtrées du repli `SKIN_APPLICATION_REGIONS` dans `km-mix.ts`. Mélanger des produits peau issus de la trousse (`skinApplicationProduct()`) produit un `CosmeticProduct` accepté par `parseLook()` et `crates/makeup-core`.
- **Audio ASMR** : `StudioAudio` suspend l’`AudioContext` à la coupure (`setEnabled(false)`) et sur `visibilitychange` (onglet masqué, nettoyé dans `dispose()`), protège `playClick()` par `try/catch` + déconnexion dans `osc.onended` ; `App.tsx` élimine l’appel redondant et la course asynchrone de `bindAudio()`.
- **Palette KM & accessibilité** : déduplication du sélecteur par `sourceProductId`, contrôle de la limite de 32 produits (`kitFull`) avant fermeture, fermeture de `AtelierFxPanel` depuis la commande `⌘K`, et cibles tactiles ≥ 44 px sur `.mix-slot-ratio input[type='range']`. Factorisation de `srgbByte` entre `micellar-cotton.ts` et `km-mix.ts`.
