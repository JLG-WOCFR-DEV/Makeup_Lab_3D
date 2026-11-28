# Lot 2 — Symétrie miroir, stabilisateur de tracé, pipette et conforts — 28 novembre 2026

Base de référence : `022ecc4` (Lot 1). Voir [ROADMAP_2026-11-28.md](/Volumes/Dev/Code/Makeup_Lab_3D/ROADMAP_2026-11-28.md).

## Changements

1. **L2.1 — Symétrie miroir gauche ↔ droite (`brush-assist.ts`, `brush-cursor.ts`, `studio.ts`)**
   - Préférence locale `makeup-lab.brush-symmetry.v1`, désactivée par défaut (absente des options = comportement historique pour tous les harness).
   - Second curseur 3D miroir (`mirrorCursor`, placé en O(1) par `placeMirrorCursor()` autour de l’axe sagittal local X du visage, sans raycast supplémentaire) et préchauffage des zones miroirs au survol dans `prewarmZones()`.
   - À la clôture de chaque segment (`finishStroke()` ou recharge en glisser `REDIP`), `buildMirrorStroke()` produit un `BrushStroke` standard en UV miroir (`u → 1 - u`, `angleRad → -angleRad`, peau périphérique `outerSkin` exclue), avec `simulationTick` monotone calé sur le tick courant, `tMs` réinitialisé et couches continues recalculées côté opposé (ou allocation automatique si une couche manque).
   - Le geste miroir partage le même identifiant d’appui (`pressOf`) que le geste principal : un seul **Annuler / Rétablir** (`⌘Z` / `⇧⌘Z`) défait ou rétablit les deux côtés ensemble.
   - **Aucun changement de schéma `MakeupLook`, de format `.makeup`, de shader ou de solveur CPU/GPU.**

2. **L2.2 — Stabilisateur de tracé, diamètre lisible & raccourcis (`brush-assist.ts`, `shortcuts.ts`, `EyesToggle.tsx`, `App.tsx`)**
   - `StrokeStabilizer` et préférence locale `makeup-lab.brush-stabilization.v1` (`off` par défaut) :
     - `Direct` (`off`) : UV brutes inchangées ;
     - `Doux` (`soft`, `alpha = 0,45`) : lissage exponentiel des micro-tremblements ;
     - `Précis` (`steady`, `alpha = 0,24`, corde `0,0035` UV) : mode « lazy mouse » pour l’eyeliner et le contour des lèvres ; réinitialisation automatique aux sauts d’îlot (`> 0,045` UV) et à chaque nouvel appui.
   - `formatBrushDiameter()` remplace l’unité technique « UV » par une estimation en millimètres (`~2,5 mm` à `~38 mm`, base ~210 mm / UV) dans « Le geste », les raccourcis `−`/`+` et la barre mobile.
   - Nouveaux raccourcis clavier sans modificateur : **`M`** (symétrie miroir) et **`O`** (cycle yeux ouverts / fermés, synchronisé avec `EyesToggle.tsx`), ajoutés à `SHORTCUTS`, aux infobulles et aux attributs `aria-keyshortcuts`.

3. **L2.3 — Pipette (`Alt + clic`) & actions rapides mobiles (`brush-assist.ts`, `studio.ts`, `ToolOverlay.tsx`, `App.tsx`, `mobile-studio.css`)**
   - `pickPaintedProduct()` parcourt `look.strokes` du plus récent au plus ancien (dépôts sur calques visibles) pour retrouver instantanément le produit posé sous le pointeur sans relecture GPU ; déclenché par `Alt + clic` sur le visage (`Studio.onProductPicked`).
   - Bouton rapide **Symétrie miroir** (44 px) dans la barre flottante bureau `ToolOverlay.tsx` et deux boutons rapides (48 px, **Symétrie miroir** + **Contours pointillés**) dans `.mobile-brushbar`.

## Vérifications

- **Build et types** : `npm run build` (`tsc --noEmit` + Vite 8.3.6) passe sans erreur (Portly `tmp_da988431`, `dist/assets/index-CdxCBfee.js` 1 919,87 kB / 605,77 kB gzip).
- **Tests unitaires ajoutés / enrichis** (`tmp_da988431`, 4 fichiers / 36 tests au vert) :
  - `tests/brush-assist.test.ts` (7 tests) : miroir UV et exclusion `outerSkin`, stabilisateur (`off`, `soft`, `steady` et saut d’îlot), `buildMirrorStroke()` validé par `parseLook()` et rejoué sur `PaintAtlas` CPU (dépôt symétrique vérifié sur les deux joues), détection des couches manquantes côté miroir, `formatBrushDiameter()`, `pickPaintedProduct()` (dépôt, calque masqué, gomme, hors geste), préférences locales tolérantes aux valeurs inconnues.
  - `tests/ergonomics.test.ts` : raccourcis `m`/`M` et `o`.
  - `tests/study-capacity.test.ts` (12 tests) : régression détectée lors de la suite complète `tmp_d5a0b852` (mock `Object.create(Studio.prototype)` sans `this.stabilizer`), corrigée par `this.stabilizer?.reset()` puis re-validée au vert dans `tmp_da988431`.
- **Suite complète précédente** (`tmp_d5a0b852`, avant ce correctif d’une ligne) : 132 fichiers sur 133 et 1 848 tests sur 1 860 au vert ; seul `tests/study-capacity.test.ts` échouait, confirmé au vert juste après (`tmp_da988431`).

## Limites

- Le geste miroir s’applique à la clôture du segment (ou à chaque recharge `REDIP` en pinceau illimité) afin de garantir l’ordre séquentiel strict et l’identité bit à bit entre direct, rejeu et `.makeup` ; pendant le glisser, seul le second curseur 3D suit en temps réel.
- Les gestes tactiles multi-doigts (tap 2 doigts = Annuler / 3 doigts = Rétablir) du Lot 2 restent à faire dans un lot dédié pour éviter tout conflit avec l’arbitrage tactile existant de 80 ms / OrbitControls.
- Non encore essayé dans un navigateur réel WebGPU/mobile ni publié sur Sites.
