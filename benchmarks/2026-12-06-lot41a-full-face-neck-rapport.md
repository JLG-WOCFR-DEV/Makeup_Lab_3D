# Lot 41a — Couverture intégrale visage, menton, mâchoire et cou — 6 décembre 2026

## Problème corrigé

Sur le maillage MetaHuman (`48 004` triangles, 9 visages), plusieurs bandes frontales visibles restaient inaccessibles au maquillage lors de l’uniformisation du teint :

1. **Bordure menton / mâchoire (`94` triangles sur chacun des 9 visages)** : `skin-boundary.ts` ne prolongeait le collier que sur le front (`1 - uv.y > 0,73`) et le haut des tempes (`1 - uv.y > 0,35`), jamais sur le bas des joues, la mâchoire et le menton. En parallèle, `neck-mapping-v1` s’arrêtait sous le menton (`y < 149,3` ou `z < 8,8`) et `inOuterSkinDomain` ne démarrait qu’à `jawV = 0,695` sur `u0 ∈ [0,30 ; 0,70]`, laissant une bande morte de `34` sommets / `94` triangles entre `faceSkin` et `neck`.
2. **Côtés du bas du cou / clavicules (`69` à `154` triangles selon le visage, `78` sur `ada`)** : hors de `neckPaintValid` (`|x| > 7 cm`) et exclus par `lowerWidth = 0,28` (`u0 < 0,22` ou `u0 > 0,78` à `v0 ≥ 0,90`).
3. **Coupures et incohérence d’échelle au passage d’îlot dans `studio.ts` et `brush-cursor.ts`** :
   - `prewarmZones` court-circuitait `outerSkin` tant que `!hasOuterSkin(this.look)`.
   - Le glisser continu `faceSkin` ↔ `neck` ↔ `outerSkin` ne fermait pas le sous-geste avant le stabilisateur sur la transition visage ↔ cou (`neck`).
   - Sur l’îlot `neck` (`0,14 × 0,12` en UV), le rayon non mis à l’échelle produisait un anneau ~4,6× plus grand qu’au visage.

## Architecture retenue (zéro changement de schéma, zéro buffer GPU supplémentaire)

- **`apps/web-studio/src/skin-boundary.ts`** :
  - Sépare `fadeEligible` (front/tempes, pour l’atténuation `weights` dans `lidUV.z` — jamais d’atténuation pâle sur le menton ni la mâchoire) de `collarEligible` (tout le pourtour facial externe y compris bas des joues, mâchoire et menton, en gardant `openedBack = 0`).
  - Ajoute `prepareNeckSeam` / `setNeckSeam` : prolonge `neckUV` et `neckPaintValid` (dans le tampon entrelacé existant, zéro attribut WebGPU ajouté, zéro texture ajoutée) par ajustement affine local pondéré en espace UV0 depuis les sommets valides de `neckUV`, borné dans `SURFACE_ISLANDS.neck` (`[0,021 ; 0,159] × [0,021 ; 0,139]`). Restauré au bit près à la désactivation (`setNeckSeam(g, false)`).
- **`apps/web-studio/src/avatar-surface.ts`** & **`apps/web-studio/src/surface-picking.ts`** :
  - Parité stricte CPU picking ↔ GPU fragment (`lidUV` → `alarUV` → `neckUV` → `neckSeamUV` → `uv` `outerSkin` → `boundaryUV`).
  - `paintEdgeWeight` utilise `this.neckFragment = onFace.not().and(onNeck)` pour assurer une couvrance pleine (`1,0`) sur les triangles mixtes de la couture menton/cou.
- **`apps/web-studio/src/studio.ts`** & **`apps/web-studio/src/brush-cursor.ts`** :
  - Autorise `prewarmZones` sur `outerSkin` dès que `canExtendSkin(this.look)` est vrai et synchronise `syncSkinBoundary()` après promotion.
  - Détecte les changements d’îlot (`face` ↔ `neck` ↔ `outerSkin`) et les sauts de couture arrière **avant** `StrokeStabilizer`, clôt proprement le sous-geste (`finishStroke(false, true)`) et repart aussitôt dans le même appui (`press` conservé pour un `Annuler` groupé).
  - Cohérence visuelle 3D du pinceau sur `neck` (`neckRadius = max(0,002, radius × 0,22)`) alignée sur le visage et `outerSkinRadius`.
- **Contrats historiques préservés** : aucune modification de `MakeupLook` (`v0.1..v0.25`), aucun changement de `p1-regions-v6/v7/v8/v9`, `OUTER_SKIN_V2_CELLS.outerSkin = 46 592` et `crates/makeup-core` intacts.

## Mesures avant / après

### 1. Couverture géométrique sur les 9 visages MetaHuman (`tests/lot41a-full-face-neck-paint.test.ts`)

| Visage | Triangles manquants menton/mâchoire (avant → après) | Triangles manquants bas du cou frontal (avant → après) |
| --- | ---: | ---: |
| Neutre (`makeup-neutral`) | `94` → **`0`** | `94` → **`0`** |
| Vivian | `94` → **`0`** | `111` → **`0`** |
| Aoi | `94` → **`0`** | `154` → **`0`** |
| Lani | `94` → **`0`** | `70` → **`0`** |
| Zuri | `94` → **`0`** | `97` → **`0`** |
| Aera | `94` → **`0`** | `138` → **`0`** |
| Asha | `94` → **`0`** | `130` → **`0`** |
| **Ada** | `94` → **`0`** | `78` → **`0`** |
| Tuya | `94` → **`0`** | `69` → **`0`** |

- Balayage BVH multi-vues sur `ada` (`front`, plongée `low-chin-neck`, `left-3/4`, `right-3/4`, `> 1 000` rayons sur menton/sous-menton/mâchoire/cou `v0 ≥ 0,62`) : **`0` `pickMiss`**, **`0` `gpuMiss`**, **`0` `regionMiss`**.

### 2. Preuve Chrome WebGPU headless sur `ada` (`apple · metal-3`, `WebGPU compute`)

- Survol face (hors lèvres) : **`18 / 18`** (`100 %`) `allowed: true`, `0` refus.
- Survol vue **Cou** (grille dense menton, sous-menton, mâchoires gauche/droite, cou haut/milieu/bas) : **`80 / 80`** (`100 %`) `allowed: true`, `0` refus.
- Gestes continus enregistrés sans erreur (`pageErrors: 0`, `consoleErrors: 0`, `schemaVersion: 0.24.0`, `p1-regions-v9`) : `24` gestes répartis sur `faceSkin` (`9`), `neck` (`7`), `rightCheek` (`4`), `leftCheek` (`3`) et `outerSkin` (`1`).
- Dépôt réel mesuré sur le rendu WebGPU (`avant` vs `après` en vue `Cou`) :
  - Bande menton / mâchoire : `22 871 / 61 440` pixels modifiés (`37,22 %`, ΔRVB moyen `17,53`)
  - Bande haut du cou : `46 599 / 61 440` pixels modifiés (`75,84 %`, ΔRVB moyen `21,03`)
  - Bande bas du cou / clavicules : `45 967 / 61 440` pixels modifiés (`74,82 %`, ΔRVB moyen `21,85`)

### 3. Qualité & budget de build

- `vitest` : `12 / 12` fichiers, **`85 / 85`** tests verts (`lot41a-full-face-neck-paint`, `outer-skin`, `outer-skin-domain`, `skin-boundary`, `continuous-skin`, `hover-reservations`, `neck-mapping-buffer`, `study-capacity`, `alar-mapping`, `paint-uv-repair`, `skin-application`, `boundary-pickup`).
- `oxlint` (fichiers touchés) : `0` erreur, `0` avertissement (`oxlint` global conserve uniquement 1 erreur préexistante dans `studio-glass.ts:112`, hors périmètre).
- `oxfmt --check` (fichiers touchés) & `npm run typecheck` : verts.
- Budget `check:performance` : initial **`761 554 o`** gzip (`≤ 800 Ko`), total **`1 927 079 o`** gzip (`≤ 1,940 Mo`), `39` pipelines, `0` erreur.
