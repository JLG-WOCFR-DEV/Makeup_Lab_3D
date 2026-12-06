# Rapport Lot 42b — Pipeline hors ligne SAFE-Hair → Makeup Lab 3D (6 décembre 2026)

## Objectif et périmètre

Livrer un pipeline hors ligne autonome, exécutable en **Python 3 standard** (macOS Apple Silicon et Windows, sans Blender ni dépendance obligatoire), convertissant les grooms **SAFE-Hair** (`.npz` ou `.hair` binaire Cem Yuksel) — ainsi qu’un mode synthétique `--demo` — vers :

1. **`<nom>.hair`** (format binaire Cem Yuksel `cyHairFile`) recalé dans le repère MetaHuman (`ada` ou `MakeupNeutral`) pour chargement direct dans `apps/desktop-gpui/` (`MAKEUP_SAFEHAIR_FILE=...`).
2. **`<nom>.glb`** (glTF 2.0 binaire) contenant des rubans de cheveux (*hair cards*) orientés le long des mèches ou familles de guides (`guide_families`), avec `POSITION` en cm MetaHuman, `NORMAL`, `TEXCOORD_0`, `TANGENT` (`VEC4`, `w = +1`), indices et nœud `scale = [0.01, 0.01, 0.01]` produisant des mètres en espace monde Three.js (convention identique à `bob.glb` et `ada.4ab97aae1367.glb`).
3. **`<nom>-attribute.png` et `<nom>-tangent.png`** (atlas linéaires RGBA8 à 4 bandes) alignés bit pour bit sur les conventions de `apps/web-studio/src/hair-shading.ts` (`hair-shading-v1` à `v16`), `apps/web-studio/src/hair-flow-map.ts` et `apps/web-studio/src/avatar-hair.ts`.
4. **`<nom>-manifest.json`** regroupant métadonnées, boîtes englobantes cm/m, empreintes SHA-256, couleur dominante + teinte `HAIR_TINTS` suggérée et commandes d’intégration.

Périmètre respecté : aucune modification dans `apps/web-studio/src/`, `crates/`, `packages/` ni `AGENTS.md` (zéro impact sur le budget JS du studio Web et zéro conflit avec le Lot 42a).

---

## Fichiers livrés

- `pipeline/safehair/convert_safehair.py` : convertisseur CLI pur Python 3 (lecteur `.npz`/`.npy` intégré avec accélération NumPy optionnelle, lecteur/écrivain binaire `.hair` Cem Yuksel, recalage crâne `hair-fit.json` + `hair-profile.json` compatible git worktree, générateur de hair cards glTF 2.0 binaire, encodeur PNG RGBA8 `zlib` intégré).
- `pipeline/safehair/README.md` : guide complet bout en bout (`JEJE_12900K` → transfert Mac → conversion → chargement `apps/desktop-gpui/` et Studio Web).
- `tests/lot42b-safehair-bridge.test.ts` : suite Vitest validant `--demo`, roundtrip `.hair` et entrée `.npz` SAFE-Hair (`points` en mm USC, `guide_families`, `follicle_ids`, `scalp_uv`, `hair_color`).
- `benchmarks/2026-12-06-lot42b-safehair-bridge-rapport.md` : présent rapport.

---

## Conventions vérifiées (alignement studio Web & desktop)

- **Repère MetaHuman (`ada` / `MakeupNeutral`)** :
  - `apps/web-studio/src/hair-profile.json` définit le crâne neutre `MakeupNeutral` en mètres (`HEAD_CENTRE = (0, 1.632, 0.021)` m).
  - `apps/web-studio/public/assets/avatars/ada/hair-fit.json` (`face-hair-fit-v1`) fournit la similitude `transform` (`scale = 0,948137`), `clearanceMetres = 0,0015` et la grille `radialOffsetMetres` (`65 × 33`), ce qui place le centre crânien d’`ada` à `(0,013 ; 164,569 ; 1,711)` cm et le sommet à `172,678` cm (à `0,001 cm` du maillage réel `ada.4ab97aae1367.glb` dont `maxY = 172,679 cm`).
  - Comme `bob.glb` et `ada.4ab97aae1367.glb`, `<nom>.glb` stocke `POSITION` en centimètres MetaHuman avec un nœud `scale = [0.01, 0.01, 0.01]` afin que `GLTFLoader` (Three.js) et `apps/desktop-gpui/src/avatar_loader.rs` évaluent directement des mètres en espace monde (`hair-skull-fit-v2` et `hair-motion.ts`).
- **Atlas linéaires (`uvConvention = gltf-flipY-false`, `colorSpace = linear`)** :
  - `Attribute.png` : `R` = couverture alpha multi-brins, `G` = profondeur/occlusion racine, `B` = graine aléatoire constante par fibre, `A = 255` partout.
  - `Tangent.png` : `R = tx * 0.5 + 0.5`, `G = -ty * 0.5 + 0.5` (inversé une fois pour correspondre à `vec2(atlas.r*2-1, -(atlas.g*2-1))` dans `hair-shading.ts`), `B = tz * 0.5 + 0.5`, `A = 0` (racine, ligne `y = 0`) → `255` (pointe, ligne `y = H - 1`).

---

## Mesures de performance et dimensions (Apple Silicon, Python 3.14.6 pur sans NumPy/Pillow)

| Scénario | Mèches / Points | Cartes / Triangles | Atlas PNG | Taille `.hair` | Taille `.glb` | Taille PNG (Attr / Tang) | Boîte `.glb` (cm MetaHuman) | Temps total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `--demo` (`ada`, défaut 512²) | 480 / 9 600 | 96 / 2 304 | 512 × 512 | 230 528 o | 135 152 o | 206 650 o / 265 463 o | `[-12,22 ; 141,09 ; -11,90]` → `[11,38 ; 173,04 ; 11,05]` | **2 028 ms** *(dont 1 808 ms atlas)* |
| `--demo` (`makeup-neutral`, 1024²) | 2 000 / 40 000 | 192 / 5 376 | 1024 × 1024 | 960 128 o | 310 256 o | 475 411 o / 800 772 o | `[-12,22 ; 141,25 ; -12,33]` → `[11,64 ; 172,34 ; 11,90]` | **4 864 ms** *(dont 4 519 ms atlas)* |
| Roundtrip `.hair` (`ada`, 512²) | 480 / 9 600 | 113 / 2 712 | 512 × 512 | 230 528 o | 158 516 o | 206 650 o / 265 463 o | `[-12,22 ; 141,09 ; -11,90]` → `[11,38 ; 173,04 ; 11,05]` | **1 422 ms** *(unit=`cm`, `fitScale=1.0`, `tx=ty=tz=0`)* |

- **Comparaison de référence** : `bob.glb` (Epic MetaHuman) occupe `[-12,49 ; 150,16 ; -11,80]` → `[11,88 ; 174,28 ; 11,28]` cm (en monde Three.js : `[-0,125 ; 1,502 ; -0,118]` → `[0,119 ; 1,743 ; 0,113]` m).
- **Preuve Three.js `GLTFLoader`** : chargement réel de `demo-ada.glb` via `three/addons/loaders/GLTFLoader.js` réussi (`meshes = 1`, `tris = 2304`, attributs `uv` et `tangent` présents, boîte monde `[-0,1222 ; 1,4109 ; -0,1190]` → `[0,1138 ; 1,7304 ; 0,1105]` m).

---

## Vérifications exécutées

| Commande | Résultat |
| --- | --- |
| `npx oxfmt --check tests/lot42b-safehair-bridge.test.ts` | **PASS** (0 problème de formatage) |
| `npx oxlint tests/lot42b-safehair-bridge.test.ts` | **PASS** (0 avertissement, 0 erreur) |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 erreur) |
| `npx vitest run tests/lot42b-safehair-bridge.test.ts` | **PASS** (`3/3` tests en `4,99 s` : `--demo`, roundtrip `.hair`, `.npz` SAFE-Hair) |
