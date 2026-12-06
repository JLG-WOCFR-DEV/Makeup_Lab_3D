# Lot 41d — Unification complète Liquid Glass, disparition de l’Atelier classique & révision UX/UI

Date : 6 décembre 2026  
Branche : `t3/lot41d-unified-liquid-glass`

## Objectif

Unifier à 100 % le langage visuel du studio web vers **Liquid Glass** (zéro design hybride ou ancien), supprimer définitivement l’ancien mode « Atelier classique » de l’interface utilisateur, fusionner l’ancien « Miroir de loge » en **Mode Zen / Aperçu pur (`H`)** et auditer l’ergonomie Desktop + Mobile sans aucune perte de fonctionnalité.

## Principaux changements

### 1. Système Liquid Glass unifié (100 % des surfaces)
- **Tokens unifiés** ([tokens.css](../apps/web-studio/src/tokens.css), [canvas-overlays.css](../apps/web-studio/src/canvas-overlays.css), [liquid-glass.css](../apps/web-studio/src/liquid-glass.css)) :
  - Filtre unique performant par surface : `--glass-filter: blur(20px) saturate(1.8)`.
  - Bordure translucide spéculaire unifiée : `inset 0 1px 0 rgba(255, 255, 255, 0.55)`, `inset 0 -1px 0 rgba(255, 255, 255, 0.12)` + ombre portée douce.
  - Harmonisation chromatique entre les îlots clairs translucides du studio (fond studio `#e7e7e3`) et le verre fumé chaud des popovers/menus contextuels (`ToolCapsule`, `BrushContextMenu`, `RadialBrushMenu`, `DirectLightPad`, `ToolOverlay`, bouton de sortie Mode Zen) : teinte fumée prune-charbon `rgb(28 23 27 / 80%)` et état actif porcelaine rosée `#f5e4ea` / `#221b20`.
  - Unification Liquid Glass de **toutes les modales `<dialog>` et cartes flottantes** : `CommandPalette`, `LookLibrary`, `ProjectFiles` (`.export-options`), `ShootingStudio`, `MixPalette`, `AtelierFxPanel`, `LightingGuide`, `WelcomeCard`, `TutorialDialog`, `ResetDialog`, `LookComparison`, `BrushDialog`, `ChallengeMode`, `HistoryTimeline`, `LightingPanel`, `ShadeGradientPicker`.
  - **Contraste WCAG AA ≥ 4,5:1** vérifié mathématiquement sur verre clair (`#221d21`, `#3f393d`, `#722d45`), sur verre réfracté WebGPU (`72 %`) et sur verre fumé (`#f8f4f6`, états actifs > 10:1).
  - **Mode opaque `.solid-ui`** conservé et activé automatiquement si `prefers-reduced-transparency: reduce` ou via la bascule **Interface opaque** exposée dans DialKit (`Graphismes.Interface opaque`), `⌘K` et le menu `…` Plus mobile.
- **Réfraction réelle `studio-glass-v1`** ([studio-glass.ts](../apps/web-studio/src/studio-glass.ts)) :
  - Correction de l’erreur `oxlint` à `studio-glass.ts:112` (`!style.backgroundColor.endsWith(', 0)')`).
  - Extension de `GLASS_ISLAND_SELECTORS` (et `[data-studio-glass]` dans [immersive.css](../apps/web-studio/src/immersive.css)) à `.zen-exit-button` et `.mobile-more-menu`.

### 2. Disparition de l’Atelier classique & Mode Zen (`H`)
- **Mode unique Liquid Glass** ([immersive-layout.ts](../apps/web-studio/src/immersive-layout.ts), [App.tsx](../apps/web-studio/src/App.tsx)) :
  - Suppression complète du bouton « Atelier classique / Plein écran » de la barre haute, de la palette de commandes (`⌘K`) et du menu `…` Plus mobile.
  - Nettoyage des branches JSX/CSS et imports dédiés à l’ancien design (`LiquidGlassOverlay`, `FocusPalette`, `PanelResizer`, `MobileNavigation`, `mobile-brushbar`).
  - **Compatibilité totale des bancs `?step=`** : `shouldOpenDrawerInitially()` ouvre directement le tiroir (bureau) ou la feuille (mobile) sur l’étape demandée dans l’interface Liquid Glass unifiée.
- **Mode Zen / Aperçu pur (`H`)** :
  - Masque temporairement tous les îlots (`.app-shell.is-zen`) sur bureau et mobile pour admirer le visage en 100 % plein écran, en ne laissant qu’un discret bouton Liquid Glass « Afficher les outils (`H`) » en haut à droite (`opacity: 0.55`, `1` au survol/focus).
  - Sortie immédiate dès le premier appui sur `Escape` ou `H` (y compris lorsqu’un tiroir était ouvert avant l’entrée en Mode Zen).

### 3. Zéro perte de fonctionnalité (Desktop + Mobile) & révision UX/UI
- **Desktop** ([ImmersiveChrome.tsx](../apps/web-studio/src/ImmersiveChrome.tsx), [immersive.css](../apps/web-studio/src/immersive.css)) :
  - Accès en 1 clic à **Mode Zen (`H`)** et **Commandes (`⌘K`)** depuis l’îlot haut droit.
  - Clic sur l’étape déjà active du rail gauche : rouvre le tiroir s’il avait été replié.
  - Repositionnement sans superposition de `.welcome-card`, `.shooting-card`, `.atelier-fx-card`, `.mix-palette-card`, `.challenge-card` et `.lg-light-pad` (zéro collision vérifiée en `1440×900` et `1280×800`).
  - Cibles tactiles **≥ 44 px** garanties (y compris les boutons `.view-angles button`).
- **Mobile** ([MobileMoreMenu.tsx](../apps/web-studio/src/MobileMoreMenu.tsx), [immersive-mobile.css](../apps/web-studio/src/immersive-mobile.css)) :
  - Ajout des 2 contrôles manquants du Lot 40e : **Yeux forcés** (contrôle segmenté `Auto` / `Ouverts` / `Fermés`) et **Indicateur Graphismes & FPS** en direct (`GraphicsStatus`).
  - Ajout des accès directs **Éclairage**, **Atelier FX**, **Palette Dos de la main**, **Mode Zen**, **Interface opaque** et **Commandes (`⌘K`)**.
  - **Correction du retour de focus** sur le bouton `…` (`.more-toggle`) après fermeture de `PhotoTryOn` ou `CameraTryOn` sur mobile (`focusReturnedToMore: true`).
  - Zéro superposition vérifiée en `390×844` portrait et `844×390` paysage (décalage de `.mobile-more-menu` à droite du rail paysage `.capsule-steps.is-rail`).

## Vérifications et mesures

- **Formatage (`oxfmt --check apps/web-studio/src/ tests/`)** : vert (`0` écart).
- **Lint (`oxlint`)** : **0 erreur** sur 841 fichiers (erreur `studio-glass.ts:112` résolue).
- **TypeScript (`npm run typecheck`)** : vert (`0` erreur).
- **Tests unitaires Vitest** : `12/12` fichiers, `67/67` tests verts (`lot41d-unified-liquid-glass`, `lot41c-gradients-categories-lighting`, `lot34-ergonomics-salon`, `lot40-immersive-layout`, `lot40e-touch-hold`, `studio-glass`, `mobile-performance`, `storage-keys`, `ergonomics`, `welcome`, `render-detail`, `lot6-integration`).
- **Build & budget gzip (`check:performance` via Portly sur WebGPU Apple M4)** :
  - **JS initial gzip** : **`759 545 o`** (`2 552 190 o` minifié, seuil ≤ `800 000 o`, marge de `40 455 o`)
  - **JS total gzip** : **`1 928 610 o`** (`8 073 508 o` minifié, seuil ≤ `1 940 000 o`, marge de `11 390 o`)
  - **Pipelines au démarrage** : **`39`** créés (`3` inutilisés, `0` doublon, seuil ≤ `42`)
  - **Erreurs console / page** : **`0`**
- **Vérification géométrique Playwright headless (4 viewports)** :
  - `1440×900` & `1280×800` : `0` superposition entre barre haute, vues caméra, rail gauche, tiroir, en-tête et capsule ; Mode Zen `H` / `Escape` vérifié.
  - `390×844` portrait & `844×390` paysage : `0` superposition entre menu `…`, rail paysage et capsule ; Yeux forcés, Graphismes & FPS, Éclairage, Atelier FX, Palette Dos de la main, Mode Zen présents ; retour de focus sur `.more-toggle` après fermeture Photo vérifié.
