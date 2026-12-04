# Lot 32 — Mode « Shooting & Catwalk », Export Reel 9:16 & « Inspire-moi » (4 décembre 2026)

Feuille de route : `ROADMAP_2026-12-02_OPUS_CHATGPT.md`, lot 32. Branche `t3/lot32-shooting-reel-inspire`, depuis `main` (`9e2af77`).

## Ce qui est livré

| Élément | Fichiers | Rôle |
| --- | --- | --- |
| Expressions Shooting & Catwalk | `apps/web-studio/src/face-motion.ts`, `head-poise.ts`, `studio.ts` | 5 expressions déclenchables déterministes ajoutées de façon strictement additive sur les 16 canaux cuits existants de `face-motion-v1` : *Sourire franc* (`smile`, 2,8 s), *Clin d’œil* asymétrique (`wink`, 1,8 s), *Regard caméra* (`gaze`, 2,6 s), *Moue éditoriale* (`pout`, 2,6 s) et *Tour de tête Catwalk* (`catwalk`, trajectoire tête + caméra fluide de 4 s avec retour exact au cadrage initial). Aucun écart hors déclenchement (`FACE_MOTION` et `FACE_MOTION_CHANNELS` inchangés). |
| Décors bokeh & Flash photo | `apps/web-studio/src/shooting-backdrop.ts`, `studio-lighting.ts`, `studio.ts` | 4 décors procéduraux équirectangulaires générés localement sur Canvas2D (*Studio crème*, *Nuit bokeh*, *Golden hour*, *Éditorial néon*) + *Neutre studio* (`none`), avec flou de profondeur (`scene.backgroundBlurriness`) et option **Flash appareil photo** (éclat spéculaire bref via `keyLight` + exposition existants sans lumière ni pipeline ajouté, plus éclat radial et grain argentique déterministe sur la capture Shooting). Restauration automatique du fond neutre et coupe du flash à la sortie (`0/255` hors mode Shooting). |
| Export Reel / Story 9:16 | `apps/web-studio/src/reel-plan.ts`, `timelapse-render.ts`, `TimelapseExport.tsx`, `ProjectFiles.tsx` | Format **Reel / Story 9:16** WebM en `720 × 1280` (Story HD) et `1080 × 1920` (Reel Full HD), 24 i/s, 100 % local via le cadre `timelapse.html` : **0,8 s visage nu → 3,0 s timelapse des étapes → 2,0 s transition flash + tour de tête Catwalk + bandeau éditorial des teintes visibles utilisées** (`5,8 s`, `139` images). Nettoyage complet des canevas intermédiaires (`width = height = 0`), pistes `MediaStream` et studio temporaire ; export Timelapse historique `576 × 720` inchangé. |
| « Inspire-moi » (Palette photo + Roulette) | `apps/web-studio/src/inspire-palette.ts`, `look-styles.ts` | Extraction locale k-means++ déterministe en CIELAB (`extractPhotoPalette`, sous-échantillonnage uniforme ≤ 64×64) → 5 couleurs dominantes appariées par **CIELAB ΔE2000** (`deltaE2000` de `challenge-score.ts`) aux teintes du catalogue filtrées selon la carnation du visage ouvert (`carnation-advice.ts`) + bouton **« Préparer cette trousse »**. Roulette **« Surprends-moi »** combinant famille de style, ambiance d’éclairage et accent créatif conforme aux règles carnation/styles (ex. Latte sans blush rose), applicable en 1 clic. |
| Interface paresseuse & accès | `apps/web-studio/src/ShootingStudio.tsx`, `shooting-studio.css`, `App.tsx`, `StylesPanel.tsx` | Panneau non modal combiné `ShootingStudio` chargé en `React.lazy` (0 octet au démarrage), cibles interactives ≥ 44 px, fermeture `Échap` + restauration du focus, libellés en français. Accessible depuis la barre de scène (*Shooting*, *Inspire-moi*), l’étape *Styles*, le menu *Exporter* (*Reel / Story 9:16 WebM*) et `⌘K` (*Mode Shooting*, *Inspire-moi*). |
| Budget performance | `apps/web-studio/src/look-styles.ts` | Extraction sans perte des métadonnées utiles de `look-styles.ts` (évite d’embarquer les 71 Ko de `data/look-templates.json` réservés aux scripts de génération dans le bundle applicatif, synchronisé et vérifié par test contre `look-templates.json`). |
| Preuves unitaires | `tests/lot32-shooting-inspire.test.ts` (10 tests) | Couvre les 5 expressions (bornes `[0, 1]`, déterminisme, signatures, Catwalk 4 s, retour au repos), les 4 décors bokeh, k-means déterministe 4K `< 150 ms` + appariement CIELAB ΔE2000 + filtrage carnation + « Surprends-moi » + synchronisation `look-styles.ts` ↔ `look-templates.json`, et le plan/rendu Reel 9:16 (dimensions, durées, bandeau teintes). |

## Invariants vérifiés

- **Aucun changement de schéma `MakeupLook` ni `.makeup`** : `npm run check:validators` passe sans régénération ; `crates/makeup-core/` n’est pas modifié.
- **0 texture ni attribut ajouté à la peau, +0 pipeline WebGPU au chargement** : `39 / 42` pipelines mesurés par `npm run check:performance` (identique à `main`).
- **0/255 hors mode Shooting** : sans expression déclenchée, `FaceMotionDirector.step()` suit exactement le chemin historique ; à la fermeture de `ShootingStudio`, le fond neutre (`scene.backgroundNode = this.backdrop`), le flash (`0`) et la pose neutre sont rétablis.
- **100 % local (0 appel réseau externe)** : décors bokeh procéduraux Canvas2D, analyse photo k-means CIELAB et encodage WebM Reel 9:16 tournent entièrement dans le navigateur.

## Mesures

### Performance k-means CIELAB + appariement catalogue (photo 4K `3840 × 2160`, 20 passes)

| Indicateur | Mesuré | Seuil | Statut |
| --- | --- | --- | --- |
| Extraction 5 couleurs + ΔE2000 catalogue (médiane) | **1,09 ms** | < 150 ms | Conforme (×137 sous le seuil) |
| Min / P95 / Max (4K `3840 × 2160`) | **0,76 ms / 3,63 ms / 3,63 ms** | < 150 ms | Conforme |

### Budget de performance (`npm run check:performance` via Portly, charge Mac 3,1)

| Indicateur | Mesuré | Plafond | Statut |
| --- | --- | --- | --- |
| JS initial minifié | **2 643 117 o** | 2 700 000 o | Conforme (−56 883 o) |
| JS initial gzip | **798 884 o** | 800 000 o | Conforme (−1 116 o) |
| JS total gzip | **1 934 508 o** | 1 940 000 o | Conforme (−5 492 o ; −614 o vs `main`) |
| Chunk paresseux `ShootingStudio` | 13,38 kB (**5,48 kB gzip**) | — | 0 o au démarrage |
| Code réseau au démarrage (`?step=makeup`) | **3 177 KiB** | 3 300 KiB | Conforme |
| Pipelines WebGPU au chargement | **39** (705 Ko) | 42 | Conforme (+0 pipeline) |
| Pipelines jamais utilisés au chargement | **3** (17 Ko) | 4 | Conforme |
| Doublons de pipelines / erreurs console | **0 / 0** | 0 / 0 | Conforme |
| Premier visage / interactif | **1 199 ms / 3 068 ms** | < 4 000 ms | Conforme |

### Qualité & tests

- `oxfmt --check` (16 fichiers modifiés/créés) : **vert** (0 écart).
- `oxlint` sur les 14 fichiers modifiés/créés hors `App.tsx` : **0 erreur, 0 avertissement** ; `npm run lint` global : **0 erreur**, 44 avertissements préexistants (identique à `main`).
- `npm run check:validators` : **vert**.
- `npm run typecheck` : **vert**.
- `npm run build` : **vert**.
- Suite Vitest ciblée (14 fichiers : `lot32-shooting-inspire`, `face-motion`, `face-motion-pointer`, `carnation-advice`, `lighting`, `zone-outlines`, `novice-help`, `study-capacity`, `makeup-rules`, `storage-keys`, `lot31-coton-palette-asmr`, `lot30-atelier-fx`, `lot6-integration`, `studio-modules`) : **14/14 fichiers, 131/131 tests passés** en 1,63 s (dont 10/10 pour Lot 32).

## Limites

- Les expressions Shooting réutilisent les 16 canaux déjà cuits dans `face-motion-v1` (pas de nouveau bake DNA nécessaire) ; un sourire dents découvertes ou une moue asymétrique plus poussée nécessiterait de nouveaux canaux versionnés.
- L’encodage Reel 9:16 WebM repose sur `MediaRecorder` + `HTMLCanvasElement.captureStream` du navigateur local (comme le Timelapse 4:5 historique) ; le rendu réel du flux vidéo 9:16 n’a pas été rejoué sur Safari iOS.
- L’extraction de palette photo tourne hors GPU après redimensionnement `96 × 96` (`createImageBitmap`) sur le fil principal (~1,1 ms médiane), sans dupliquer le noyau CIELAB dans un Web Worker séparé afin de préserver le budget JS total gzip.

## Corrections suite à la revue indépendante (Gemini 4 Neon)

- **Bloquant 1 — Expressions sur avatar sans `faceRig` / `switchAvatar`** : `playExpression()` vérifie désormais `!this.disposed && !this.facePinned && !!this.surface?.faceRig && !!this.options.faceMotion` (zéro boucle de rendu infinie sur `canonical` ou visage figé) ; `switchAvatar()` et `clear()` appellent `clearExpression()`, et `setShootingBackdrop()` / `clearExpression()` / `triggerFlash()` ignorent tout appel après `dispose()`.
- **Bloquant 2 — Double-déclenchement et interruption `catwalk`** : `catwalkBase` n’est capturé qu’au premier déclenchement (plus de dérive cumulative du cadrage), et `setOrbiting(true)` ainsi que `view()` interrompent immédiatement le `catwalk` et remettent la tête au repos (`headPoise.rest()`).
- **Moyens & mineurs** : capture haute définition (`'photo'`) pour le Reel 9:16 720p (supprime l’étirement `405 × 720 → 720 × 1280`), garde `try/catch` + contrôle `recorder.state === 'recording'` dans `recordReelFrames`, remise à zéro de `flashLevel` sur changement d’ambiance, restauration `catwalk` dans `captureLightingPreviews`, reset du filtre temporel cheveux dans `setShootingBackdrop()`, garde `mounted` + validation taille (25 Mio) / MIME / message français dans `ShootingStudio.tsx`, `role="group"` valide WAI-ARIA, compteur dynamique de couleurs et respect de `prefers-reduced-motion` sur `.shooting-flash-veil`.
