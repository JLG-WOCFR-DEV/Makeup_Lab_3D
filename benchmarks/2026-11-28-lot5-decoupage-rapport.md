# Lot 5.4 (suite) — Découpage de `studio.ts` et isolement d'un ancien modèle — 28 novembre 2026

Demande : terminer le lot 5, sujet 1. Suite de `2026-11-28-lot5-consolidation-rapport.md`.

## Fait

- `press-history.ts` : `pressTail()`, `redoGroup()` et `popPress()` sortent de la classe `Studio`, sans changement de logique. Ils prennent l'index `pressOf` (geste → appui) en premier argument ; `undo()` et `redo()` les appellent avec l'état du studio.
- `stage-frame.ts` : `stageFrameCover()` construit la copie réduite (bord long ≤ 1 280 px, classe `stage-retained`, `aria-hidden`) posée pendant une préparation de shaders. `retainStageFrame()` garde la gestion des curseurs, du rendu et de l'attachement.
- `lighting-previews.ts` reçoit trois aides des aperçus d'éclairage : `previewPresetOrder()` (ambiance courante en premier), `previewStillCover()` (image fixe posée pendant la visite des ambiances) et `drawPreviewPortrait()` (recadrage 4:5 sur fond `#e7e7e3`). `captureLightingPreviews()` garde la file, les verrous et la restauration.
- Ancien modèle isolé : `PendantSway` (`pendant-sway-v1`), qui ne sert plus qu'aux comparaisons et aux tests, passe dans `legacy/pendant-sway-v1.ts`. `jewelry-motion.ts` le réexporte : `import { PendantSway } from './jewelry-motion'` reste valable.
- `studio.ts` : 2 047 → 2 000 lignes. Les réexportations de `./studio` sont inchangées.

## Vérifié

- `tsc --noEmit` réussi ; `tests/press-history.test.ts` (nouveau, 4 cas : fin d'appui, nettoyage ancré, rétablissement groupé, charge rendue, ordre des ambiances), `jewelry-motion`, `studio-modules`, `studio-held-samples`, `storage-keys` : 21/21.
- `perf-made-up-pixels.mjs`, soft glam, bundle figé de référence `deb620d` (worktree détaché temporaire dans `output/`, supprimé ensuite) contre ce lot, vues Face et Yeux : **0/255** sur 495 444 pixels par vue. Plancher référence/référence : 0. Charge du Mac : 30 environ.
- Les champs ne sont pas touchés : aucune ligne de solveur, de moteur GPU ni de rejeu n'a changé.

## Laissé ouvert

- Les aperçus d'éclairage n'ont pas été rejoués dans un navigateur : le code extrait est une copie à l'identique, couverte seulement par le typage et le test d'ordre.
- Pointeur (`paintPointer`, `hover`, `prewarmZones`, `applyMirrorStroke`) et pilotage du visage vivant (`stepFace`) restent dans la classe : ils lisent et écrivent beaucoup d'état et demandent une interface explicite.
- Les autres anciens modèles (cheveux v1–v14, `EYE_COLOR_V1/V2`, `FACE_PRESETS_V1`, `EYELASH_FIBRES_V2/V3`) restent en place : la palette courante des yeux dérive de V1, et les modèles de cheveux partagent leurs matériaux et nœuds avec les versions courantes. Les déplacer exige les bancs `hair-realism-proof` et `iris-color-proof`.
