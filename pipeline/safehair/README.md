# Pipeline hors ligne SAFE-Hair → Makeup Lab 3D (Lot 42b)

Ce dossier fournit le pont autonome hors ligne permettant de convertir un groom reconstruit par **SAFE-Hair** (`.npz` ou `.hair` binaire Cem Yuksel) en assets prêts à l’emploi pour :

- **Le studio natif Rust (`apps/desktop-gpui/`)** : fichier `<nom>.hair` recalé dans le repère MetaHuman (`ada` ou `MakeupNeutral`), chargeable directement via `MAKEUP_SAFEHAIR_FILE`.
- **Le studio Web (`apps/web-studio/`)** : rubans de cheveux `<nom>.glb` (glTF 2.0 binaire avec `POSITION`, `NORMAL`, `TEXCOORD_0`, `TANGENT` et nœud `scale = [0.01, 0.01, 0.01]`) + atlas procéduraux `<nom>-attribute.png` et `<nom>-tangent.png` alignés sur `apps/web-studio/src/hair-shading.ts` (`hair-shading-v1` à `v16`) et `hair-skull-fit-v2`.

Aucun Blender ni dépendance lourde n’est exigé : le script tourne en **Python 3 standard** sur **macOS Apple Silicon** et **Windows** (NumPy est utilisé automatiquement s’il est installé, avec un lecteur `.npy`/`.npz` et un encodeur PNG `zlib` intégrés en repli pur Python).

> **Licence** — SAFE-Hair et les grooms qu'il reconstruit sont réservés à la recherche non commerciale. Les fichiers `.npz`, `.hair`, `.glb` et leurs atlas restent locaux : ne jamais les versionner, les mettre en ligne ni les livrer dans un produit. Dans le studio, ces coupes ne sont proposées que sur option (« Coupes IA »).

---

## 1. Génération du groom sur la station GPU (`JEJE_12900K`)

Depuis le dépôt `SAFE-Hair` sur `JEJE_12900K` (voir `SAFE-Hair/docs/INFERENCE.md`) :

```bash
# Exemple d'inférence portrait -> groom 3D SAFE-Hair
python infer.py \
  --image portraits/modele.png \
  --output outputs/modele_safehair \
  --export-npz \
  --export-hair
```

SAFE-Hair produit notamment :
- `outputs/modele_safehair/hair.npz` (contenant `points` / `strands`, `guide_families` ou `follicle_ids`, `scalp_uv`, `hair_color`),
- `outputs/modele_safehair/hair.hair` (format binaire Cem Yuksel `cyHairFile`).

---

## 2. Transfert vers le Mac

Copier le fichier `.npz` (recommandé, car il conserve `guide_families`, `scalp_uv` et `hair_color`) ou `.hair` dans un dossier local de travail hors dépôt git (par exemple `/Volumes/Dev/SafeHair_Exports/`), via `scp`, Tailscale ou partage réseau :

```bash
mkdir -p /Volumes/Dev/SafeHair_Exports
scp jeje@JEJE_12900K:/chemin/SAFE-Hair/outputs/modele_safehair/hair.npz \
  /Volumes/Dev/SafeHair_Exports/modele.npz
```

---

## 3. Conversion locale par `convert_safehair.py`

### Validation rapide sans fichier externe (`--demo`)

```bash
python3 pipeline/safehair/convert_safehair.py \
  --demo \
  --out-dir /tmp/safehair-demo \
  --name demo-curls
```

### Conversion d’un fichier `.npz` ou `.hair` SAFE-Hair

Pour cibler la tête MetaHuman **`ada`** (recommandé pour `apps/desktop-gpui/`) :

```bash
python3 pipeline/safehair/convert_safehair.py \
  --input /Volumes/Dev/SafeHair_Exports/modele.npz \
  --out-dir /Volumes/Dev/SafeHair_Exports/converted \
  --name modele-ada \
  --target ada \
  --max-cards 640 \
  --segments 14 \
  --tex-size 512
```

Pour exporter une coiffure destinée au catalogue **`makeup-neutral`** du Studio Web (où `applyFaceHairFit` adapte ensuite la coupe à tous les visages presets via `hair-fit.json`) :

```bash
python3 pipeline/safehair/convert_safehair.py \
  --input /Volumes/Dev/SafeHair_Exports/modele.npz \
  --out-dir /Volumes/Dev/SafeHair_Exports/converted-web \
  --name modele-web \
  --target makeup-neutral \
  --max-cards 1024 \
  --segments 14 \
  --tex-size 1024
```

### Options principales

| Option | Défaut | Description |
| --- | --- | --- |
| `--input <fichier>` | — | Fichier source `.npz` ou `.hair` (mutuellement exclusif avec `--demo`). |
| `--demo` | — | Génère un groom bouclé/ondulé synthétique en repère USC (mètres). |
| `--out-dir <dossier>` | *(requis)* | Dossier de sortie. |
| `--name <nom>` | nom du fichier | Préfixe commun aux 5 fichiers générés. |
| `--target` | `ada` | Repère MetaHuman cible (`ada` ou `makeup-neutral`). |
| `--hair-fit <json>` | auto | Chemin explicite vers `hair-fit.json` (résolu automatiquement, y compris depuis un worktree git). |
| `--source-units` | `auto` | Force les unités d’entrée (`auto`, `m`, `cm`, `mm`). |
| `--hair-units` | `cm` | Unités des points dans `<nom>.hair` (`cm` MetaHuman ou `m`). |
| `--max-cards` | `256` | Budget maximal de hair cards dans `<nom>.glb`. |
| `--card-layout` | `families` | `families` : une carte moyenne par famille de guides (historique). `strands` : `strand-cards-v1`, une carte par vraie mèche, racines réparties par secteurs de 5° × 10° du crâne. Préférer `strands` pour une coupe réelle : la moyenne des familles laisse le sommet du crâne dégarni de part et d’autre de la raie. |
| `--max-drop-cm` | aucune | Coupe chaque mèche sous « centre de la tête − N cm », seuil varié de ±1 cm par mèche pour garder des pointes effilées. SAFE-Hair invente l’arrière de la coiffure, invisible sur le portrait : sur une coupe courte, des mèches peuvent y pendre jusque dans le dos. Le shag du lot 43 utilise 16. Les bords des cartes sont aussi repoussés hors du profil du crâne, comme les mèches. |
| `--segments` | `12` | Segments longitudinaux par carte (`2 × segments` triangles par carte). |
| `--tex-size` | `512` | Résolution carrée des atlas PNG (`512` recommandé pour desktop, `1024` pour gros plans Web). |

---

## 4. Sorties produites et conventions techniques

Dans `--out-dir`, le script écrit 5 fichiers :

1. **`<nom>.hair`** : fichier binaire Cem Yuksel (`HAIR`, en-tête 128 octets, points recalés MetaHuman avec clamp anti-pénétration crâne `clearance = 1,5 mm`, couleurs par point si présentes).
2. **`<nom>.glb`** : glTF 2.0 binaire (`POSITION` en cm MetaHuman, `NORMAL`, `TEXCOORD_0`, `TANGENT` `VEC4` avec `w = +1`, nœud racine `scale = [0.01, 0.01, 0.01]` produisant des mètres en espace monde Three.js, exactement comme `bob.glb` et `ada.glb`).
3. **`<nom>-attribute.png`** : atlas linéaire RGBA8 à 4 bandes (du plus dense au plus aérien) :
   - `R` : couverture alpha multi-brins (utilisée par `hairCoverageAt` pour le picking CPU et par `hair-shading.ts`),
   - `G` : profondeur / occlusion vers la racine (`occlusionNode`),
   - `B` : graine aléatoire constante par fibre (`seed` pour la variation de mélanine, rugosité et micro-variation v16),
   - `A` : `255` partout (préserve les canaux RGB lors de la lecture canvas 2D).
4. **`<nom>-tangent.png`** : atlas linéaire RGBA8 à 4 bandes :
   - `R` : composante tangente latérale `tx * 0.5 + 0.5`,
   - `G` : composante longitudinale inversée `-ty * 0.5 + 0.5` (alignée sur `vec2(atlas.r*2-1, -(atlas.g*2-1))` de `hair-shading.ts` et `atlasDirection` de `hair-flow-map.ts`),
   - `B` : relief cylindrique transversal `tz * 0.5 + 0.5`,
   - `A` : coordonnée `racine (0) → pointe (255)` (`uvConvention = gltf-flipY-false`, ligne `y = 0` = racine).
5. **`<nom>-manifest.json`** : statistiques complètes (mèches source, cartes, triangles, boîtes englobantes cm/m, points repoussés hors crâne, couleur dominante + teinte `HAIR_TINTS` suggérée, empreintes SHA-256 et temps de conversion).

---

## 5. Chargement dans Makeup Lab 3D

### A. Studio natif Rust (`apps/desktop-gpui/`)

Passer le fichier `.hair` recalé via la variable d’environnement `MAKEUP_SAFEHAIR_FILE` :

```bash
MAKEUP_SAFEHAIR_FILE=/Volumes/Dev/SafeHair_Exports/converted/modele-ada.hair \
  cargo run --release --manifest-path apps/desktop-gpui/Cargo.toml
```

### B. Studio Web (`apps/web-studio/`)

1. Lancer la conversion avec `--target makeup-neutral`.
2. Copier `<nom>.glb`, `<nom>-attribute.png` et `<nom>-tangent.png` dans `apps/web-studio/public/assets/avatars/makeup-neutral/hair/`.
3. Ajouter le bloc `webStudioEntry` (et `files`) issu de `<nom>-manifest.json` dans `apps/web-studio/public/assets/avatars/makeup-neutral/hair/manifest.json` (et déclarer l’identifiant dans `HAIR_STYLES` si vous souhaitez l’exposer dans la galerie).
4. Les hair cards héritent automatiquement du rendu `hair-shading-v16`, du recalage `hair-skull-fit-v2`, de la physique `hair-physics-v1` et du masquage pinceau `hairCoverageAt`.
