# Feuille de route ambitieuse & exécution OPUS / ChatGPT — 2 décembre 2026

> **Document de pilotage commun pour Claude Opus (conception, UX, shaders, créatif) et ChatGPT / Codex / Astra (qualification, benchmarks A/B, revues bit-à-bit, Rust/WASM, packaging & Sites).**
>
> Ce document prolonge [ROADMAP_2026-11-28.md](/Volumes/Dev/Code/Makeup_Lab_3D/ROADMAP_2026-11-28.md) et [ROADMAP_2026-12-01.md](/Volumes/Dev/Code/Makeup_Lab_3D/ROADMAP_2026-12-01.md) sans les remplacer. **`AGENTS.md` prime en cas de conflit.**

---

## 0. État vérifié au 2 décembre 2026 & environnement réel

### État du dépôt
- **Dernier commit sur `main` / `origin/main`** : `cad8897` (**Site v72**, Lots 1 à 21 livrés : studio 3D WebGPU, symétrie miroir, stabilisateur, pipette, rideau Avant/Après, galerie locale, timelapse WebM, essayage Photo & Caméra en direct avec intensité, miroir et position de rideau conservée).
- **Travail local non commité sur `ergonomie/lots-22-23`** : **Lots 22 à 27** déjà développés et vérifiés localement :
  - **Lot 22** : bouton `Guide` unique (`?`), `⌘K` (`CommandPalette.tsx`), regroupement `Après / Rideau / Avant` et `Essayer` (Photo + Caméra), `Alt/Maj + molette`, menu contextuel calques (−128 px de hauteur).
  - **Lot 23** : profils de référence, report explicite de la recette physique iPhone/Android.
  - **Lot 24** : survol hors React (`studio-readings.ts`), MediaPipe en Web Worker (`camera-landmarker-worker.ts`), composition caméra WebGL2 (`camera-webgl.ts`), rendu à la demande (« Repos » à 0 frame/s immobile), pinceau prêt plus tôt.
  - **Lot 25** : ménisque lacrymal (`tear-meniscus-v1`) activé par défaut, aperçu teinte au survol (`shade-preview.ts`), `?hairTextures=ktx2` sur le carré bob.
  - **Lot 26** : validateurs Ajv précompilés à la génération (`packages/domain/src/*-validators.generated.*`, chargés à la demande), `ViewAngles.tsx`, `CpuPaintTextures`, garde-fou `npm run check:performance` (plafond JS initial gzip 800 000 octets, mesuré à 792 176 o).
  - **Lot 27** : noyau Rust/WASM `packages/paint-flow-kernel` pour `surface-flow-v1` (−29 à −31 % en étalement CPU, bit à bit identique).
- **Trois crates Rust existent déjà** dans `packages/` : `fiber-contact-kernel`, `fiber-reconstruction-kernel`, `paint-flow-kernel`. Aucun `Cargo.toml` racine n’existe encore.

### Chaîne d’outils installée localement (vérifiée le 2 décembre)
- `rustc 1.97.1` / `cargo 1.97.1`
- Cibles installées : `aarch64-apple-darwin`, `wasm32-unknown-unknown`
- Optimiseur WASM : `/opt/homebrew/bin/wasm-opt` (`wasm-pack` non installé)
- Serveurs & tâches : Portly (`/Applications/Portly.app/Contents/Resources/portly-cli`)
- Qualité JS/TS : Vite `8.4`, Vitest `5.1.2`, Oxlint `1.96`, Oxfmt `0.81`, `npm run check:performance`

---

## 1. Protocole de collaboration OPUS ↔ ChatGPT (Codex / Astra)

### Répartition des rôles
| Rôle | **OPUS (Claude)** | **ChatGPT (Codex / Astra)** |
|---|---|---|
| **Architecture & contrats** | Conçoit les modèles versionnés, l’UX, les interactions créatives, les shaders TSL/WGSL et les specs de lot | Contre-vérifie chaque plan (angles morts, coûts cachés, compatibilité descendante, failles de chronologie/formats) |
| **Implémentation** | Développe en priorité les lots UX, créatifs, rendu artistique et architecture applicative | Développe en priorité les noyaux Rust/WASM, le bas niveau `wgpu`/performances, les bancs automatisés et les correctifs de qualification |
| **Qualification & preuve** | Écrit les tests unitaires et les scénarios d’usage du lot | Lance la revue indépendante en lecture seule / sonde, exécute les benchmarks A/B (charge Mac < 4), valide `sameBits` / `0/255` / `check:performance` |
| **Livraison** | Documente `benchmarks/YYYY-MM-DD-lotXX-*.md` et met à jour `AGENTS.md` | Gère le packaging compatibilité Sites GPT, la recette en production et la vérification des routes R2 |

### Invariants non négociables (valables sur TOUS les lots, Web comme Rust)
1. **Worktree dédié obligatoire** par lot à partir d’un `main` propre. **Jamais** `git add -u` ni `git add .` (toujours des chemins nommés). Ne jamais toucher `tests/zz-probe-lips.test.ts` ni `.claude/` ni `.impeccable/`.
2. **Rétrocompatibilité stricte** : aucun format `MakeupLook` v0.1…v0.24 ni `.makeup` v1/v2 n’est réinterprété. Toute nouvelle physique ou matière est **additive et versionnée** (ex. `makeup-fx-v1`, `lip-microfold-v1`), avec option absente = rendu historique bit à bit.
3. **Parité prouvée** : CPU = GPU dans les tolérances existantes, `sameBits` sur les champs/checkpoints, pause pixel-identique (`0/255`), étude IndexedDB utilisateur jamais écrasée (`proof-<UUID>`).
4. **Portly obligatoire** : aucun serveur persistant lancé hors Portly ; builds/tests bornés via `portly temp '<cmd>' --path <dir> --timeout 30m` puis `portly wait <id>`. Toujours conserver le code de sortie réel (jamais `| tail` sans `pipefail`).
5. **Budget de performance** : `npm run check:performance` (JS initial gzip ≤ 800 Ko, pipelines inutilisés sous plafond, premier visage < 4 s sur Mac M4) doit rester vert sur chaque lot Web.
6. **Clôture de chaque lot** : `oxlint` + `oxfmt --check` + `tsc --noEmit` + `npm run build` + tests ciblés + rapport `benchmarks/YYYY-MM-DD-lotXX-<sujet>.md` (mesuré / déduit / limites) + résumé dans `AGENTS.md`.

---

## 2. Vue d’ensemble des 12 lots (Lots 28 → 39)

```mermaid
flowchart TD
  L28["Lot 28 · Consolidation & Sites (Lots 22–27)"]
  subgraph ACTE_I ["Acte I · Fun & Créativité (Web)"]
    L29["Lot 29 · Mode Défi & Score CIELAB"]
    L30["Lot 30 · Atelier FX : Duochrome, Glitter BRDF, Strass 3D, UV"]
    L31["Lot 31 · Coton micellaire, Palette KM & Audio ASMR"]
    L32["Lot 32 · Shooting/Catwalk, Décors Bokeh/Flash, Reel 9:16 & Inspire-moi"]
  end
  subgraph ACTE_II ["Acte II · Qualité Macro & UX Pro (Web)"]
    L33["Lot 33 · Réalisme Macro & Pinceau 3D vivant"]
    L34["Lot 34 · Miroir de loge, Menu radial & Lumière directe"]
    L35["Lot 35 · Qualification Mobile Physique & Caméra 30 FPS"]
  end
  subgraph ACTE_III ["Acte III · Rust + NSH + gpui-kit / gpui-fast + wgpu"]
    L36["Lot 36 · Spike Go/No-Go : Rust Workspace, NSH/GPUI & wgpu"]
    L37["Lot 37 · crates/makeup-core (Domain, IO, Paint Engine bit-à-bit)"]
    L38["Lot 38 · crates/makeup-render (Moteur 3D wgpu + WGSL pur)"]
    L39["Lot 39 · apps/desktop-gpui (120 FPS) & Sortie Web unifiée"]
  end

  L28 --> L29 & L30 & L33 & L36
  L29 --> L32
  L30 --> L31 --> L32
  L33 --> L34 --> L35
  L36 --> L37 --> L38 --> L39
```

> **Deux pistes parallélisables après le Lot 28** : OPUS peut avancer sur les Actes I & II (valeur produit immédiate sur le studio Web) pendant que ChatGPT/Codex mène le Spike Rust/NSH/wgpu (Lot 36) puis `makeup-core` (Lot 37), avec revues croisées à chaque jalon.

---

## 3. Spécification ultra-détaillée lot par lot

---

### ACTE 0 — Mise au propre & publication (bloquant)

#### Lot 28 — Consolidation, commits thématiques et publication Sites des Lots 22 → 27
- **Objectif** : sécuriser les ~150 fichiers modifiés/créés sur `ergonomie/lots-22-23`, retrouver un `main` propre, et publier le saut v72 → v73 sur le Site GPT avant toute nouvelle branche.
- **Tâches précises** :
  1. Auditer `git status` et découper les changements en commits thématiques propres par chemins nommés :
     - Commit A : `Lot 22–23 : interface épurée (Guide, ⌘K, Essayer, molette) et profils`
     - Commit B : `Lot 24 : état rapide hors React, MediaPipe worker, caméra WebGL2 et rendu à la demande`
     - Commit C : `Lot 25 : ménisque par défaut, aperçu teinte au survol et options KTX2`
     - Commit D : `Lot 26 : validateurs précompilés, découpage et garde-fou check:performance`
     - Commit E : `Lot 27 : étalement CPU surface-flow-v1 en Rust/WASM`
  2. Exécuter `oxlint`, `oxfmt --check`, `tsc --noEmit`, `npm run build`, la suite Vitest complète (hors `zz-probe-lips.test.ts`), et `npm run check:performance`.
  3. Fusionner en fast-forward sur `main`, pousser sur `origin/main`.
  4. Reconstruire et publier le Site GPT (v73), vérifier la compatibilité des routes R2 historiques + la recette en production (Guide, `⌘K`, Essayer Photo/Caméra, Soft glam).
- **Répartition** : **ChatGPT** (commits propres, suite complète, build & publication Sites) · **OPUS** (relecture finale du diff, validation `AGENTS.md` / `ROADMAP_2026-12-01.md`).
- **Critères d’acceptation** : `git status` propre sur `main` (seuls `.claude/`, `.impeccable/`, `tests/zz-probe-lips.test.ts` non suivis), `check:performance` vert, Site v73 en ligne sans erreur console ni ressource 404.
- **Durée estimée** : 0,5 jour.

---

### ACTE I — Fun, Créativité & Effet « Wahou » (Lots 29 → 32)

#### Lot 29 — Mode « Défi / Makeup Challenge » avec score CIELAB & carte thermique
- **Objectif** : transformer l’entraînement au maquillage en jeu addictif, en réutilisant la mesure CIELAB déjà présente dans le studio (`measureCheeks`, `scripts/makeup-color-rules.mjs`).
- **Expérience utilisateur** :
  - Accessible depuis l’étape **Styles** ou via `⌘K` → *« Lancer un défi »*.
  - Affiche une **vignette cible** (l’un des 6 styles adaptés à la carnation du visage ouvert, ou n’importe quel `.makeup` importé en référence) + chrono optionnel (désactivable pour jouer zen).
  - À tout moment, un bouton **« Évaluer mon look »** calcule un **score sur 100** détaillé en 4 axes :
    1. **Couleurs & carnation (30 pts)** : distance perceptuelle $\Delta E_{2000}$ en CIELAB par région (teint, joues, paupières, lèvres) entre le rendu courant et la cible, dans la même pose neutre et le même éclairage Ring light.
    2. **Placement & couverture (30 pts)** : IoU pondéré (Intersection-over-Union) des champs de pigment `P` par région en espace UV canonique.
    3. **Symétrie gauche ↔ droite (20 pts)** : écart moyen entre hémisphère `u` et `1 - u` sur joues, paupières, sourcils et lèvres.
    4. **Fondu & propreté des bords (20 pts)** : gradient spatial du film (détection des plaques / bords trop durs là où la cible est fondue, et netteté attendue sur l’eyeliner/lèvres).
  - **Carte thermique d’amélioration (affichage seul, surimpression comme `zone-outlines-v1`)** : vert = réussi, ambre = trop léger/décalé, rouge = trop chargé/bord dur ; disparaît dès qu’on reprend le pinceau.
  - **Records locaux** mémorisés en `localStorage` (`makeup-lab.challenges.v1`, hors look/projet).
- **Architecture & modules** :
  - `packages/paint-engine/src/challenge-score.ts` : calcul pur (CIELAB $\Delta E_{2000}$, IoU champs UV, symétrie, netteté des bords) — 100 % testable sans GPU.
  - `apps/web-studio/src/ChallengeMode.tsx` (chargé en `React.lazy` pour 0 octet au démarrage !) + `challenge-heatmap.ts` (surimpression réutilisant le maillage enfant de peau sans ajouter d’attribut de sommet ni dépasser 16 textures).
- **Répartition** : **OPUS** (UX du défi, carte thermique, ergonomie non intrusive) · **ChatGPT** (formules CIELAB $\Delta E_{2000}$ / métrique de netteté, calibrage des scores sur les 6 styles, tests unitaires + preuve Playwright que la carte thermique à `off` reste à `0/255` d’écart).
- **Critères d’acceptation** : un look identique à la cible obtient ≥ 98/100 ; un visage nu obtient ≤ 15/100 ; 0 impact sur le bundle initial (`React.lazy`) et 0 régression `check:performance`.
- **Durée estimée** : 2 à 3 jours.

---

#### Lot 30 — Atelier FX & Créatif : Duochrome, Paillettes micro-facettes v2, Strass 3D & Club UV
- **Objectif** : ouvrir une dimension artistique, éditoriale et festival à fort effet « wahou » sans altérer les produits beauté historiques.
- **Fonctionnalités** :
  1. **Finis optiques additifs (`makeup-fx-v1`, `MakeupLook` v0.25)** :
     - **Duochrome / Multichrome** : paramètres `shiftHue`, `shiftStrength`, `fresnelPower` sur `CosmeticProduct` (optionnels). Le shader de composition module la teinte réfléchie selon `pow(1.0 - max(dot(N, V), 0.0), fresnelPower)` — vert émeraude de face → violet/or en ¾ !
     - **Paillettes micro-facettes stochastiques (`glitter-brdf-v2`)** : hash cellulaire Voronoi en espace UV canonique générant une micro-normale aléatoire par paillette ; pic spéculaire GGX serré contre la demi-vecteur `H` → scintillement individuel crédible en mouvement (évolution optionnelle de `makeup-sparkle-v1`).
     - **Pigments réactifs UV (Fluorescence)** : canal émissif conditionné à une nouvelle ambiance d’éclairage **`Club UV / Lumière noire`** (hors lumière UV, le pigment reste un pastel néon normal ; sous lumière noire, il rayonne !).
  2. **Strass, perles faciales & bijoux de peau 3D (`face-gems-v1`)** :
     - Nouvel onglet/outil **« Strass »** (cristal, perle, étoile dorée, cœur, tailles S/M/L) : clic sur le visage = pose d’une gemme instanciée (`InstancedMesh`) ancrée par coordonnées barycentriques sur le triangle de peau (même technique éprouvée que `hair-skull-fit-v1` → suit automatiquement la morphologie `FaceShape` et les clignements `FaceMotionRig` !).
     - Annulable (`undo`/`redo`), compatible symétrie miroir (pose une gemme miroir en un clic !), stocké de façon additive dans `MakeupLook` v0.25 (`faceGems?: FaceGem[]`, optionnel).
  3. **Pochoirs graphiques** : 6 masques d’empreinte optionnels pour le pinceau (étoile, cœur, croissant, taches de rousseur constellation, aile d’eyeliner graphique, goutte) appliqués dans le `brush-contact` existant (ou nouveau modèle `brush-contact-v3` additif).
- **Répartition** : **OPUS** (design du catalogue créatif, shader duochrome + glitter micro-facettes + ambiance Club UV, pose barycentrique des strass 3D + UI) · **ChatGPT** (schéma `makeup-look.v0.25.schema.json` + générateur Ajv précompilé, parité CPU/GPU des nouveaux finis, tests de non-régression v0.1…v0.24 et budget de pipelines `check:performance`).
- **Critères d’acceptation** :
  - Tous les anciens looks (v0.1…v0.24) rendus à `0/255` d’écart ;
  - Les strass suivent sans décrocher les 9 avatars + morphs + clignements (écart surface < 0,3 mm) ;
  - Scintillement visible entre deux angles caméra séparés de 5° en mode glitter v2 ;
  - Aucun dépassement des 8 attributs de sommet ni des 16 textures fragment de la peau.
- **Durée estimée** : 4 à 5 jours.

---

#### Lot 31 — Coton micellaire, Palette « Dos de la main » (mélange KM) & Audio ASMR optionnel
- **Objectif** : rendre le toucher et l’expérimentation physique jubilatoires.
- **Fonctionnalités** :
  1. **Outil « Coton démaquillant » (`micellar-cotton-v1`)** :
     - Variante physique de l’effaceur : au lieu de supprimer instantanément et uniformément, le coton **dissout progressivement** le maquillage en laissant une légère traînée réaliste (prélèvement + dilution rapide, plus fort sur les pigments humides/poudres, plus résistant sur l’eyeliner sec/waterproof — plusieurs passages nécessaires !).
     - Le coton 3D (ou son indicateur de saturation) se teinte visuellement au fil du démaquillage, avec un bouton **« Nouveau coton »** (`cleanBlender`).
  2. **Palette « Dos de la main / Mélangeur » (Kubelka-Munk)** :
     - Petit tiroir/popover (chargé en `React.lazy`) permettant de déposer 2 à 3 produits du catalogue et de régler leurs proportions (ex. 70 % rouge carmin + 30 % brun cacao + 20 % nacre champagne).
     - Calcule en temps réel la **nouvelle teinte physique Kubelka-Munk** (`K`, `S`, rugosité, fini) et l’ajoute à la trousse courante comme `CosmeticProduct` sur mesure (100 % compatible avec le format `MakeupLook` existant puisque `look.products` embarque déjà les paramètres complets du produit !).
  3. **Micro-design sonore ASMR (Web Audio API synthétique, 0 Ko d’audio MP3)** :
     - **Désactivé par défaut**, préférence locale `makeup-lab.studio-audio.v1`, respecte le geste utilisateur avant création d’`AudioContext`.
     - Bruit rose/bande-passante modulé par la vitesse et la pression du pinceau (poudre feutrée, crème lisse, crayon sec, clic doux d’un tube/boîtier, bruissement du coton). Zéro fichier audio téléchargé.
- **Répartition** : **OPUS** (palette de mélange KM, UX coton + synthétiseur Web Audio ASMR) · **ChatGPT** (vérification de conservation de masse du coton sur CPU/GPU, validation `parseLook` des produits mélangés exportés/réimportés en `.makeup`, tests d’isolation audio sans `AudioContext` dans Node).
- **Critères d’acceptation** : une teinte mélangée s’exporte en `.makeup` et se réimporte sans perte ni changement de schéma ; le synthétiseur audio consomme < 1 % CPU et 0 octet réseau ; 0 régression sur la gomme historique.
- **Durée estimée** : 3 jours.

---

#### Lot 32 — Mode « Shooting & Catwalk », Décors Bokeh/Flash, Export Reel 9:16 & « Inspire-moi »
- **Objectif** : offrir une vraie mise en scène partageable et un déclencheur d’inspiration créative.
- **Fonctionnalités** :
  1. **Studio Shooting & Expressions à la demande** :
     - Enrichir `FaceMotionDirector` avec 5 expressions déclenchables depuis le mode Shooting : *Sourire franc*, *Clin d’œil*, *Regard caméra*, *Moue éditoriale*, *Tour de tête Catwalk* (trajectoire caméra + tête fluide de 4 s).
     - 4 décors HDRI/procéduraux légers avec **profondeur de champ (bokeh fond)** et option **Flash appareil photo** (déclenchement réaliste avec légère brillance spéculaire + grain argentique subtil).
  2. **Export « Reel / Story 9:16 » (WebM 1080 × 1920 ou 720 × 1280)** :
     - Extension de `timelapse-render.ts` : génère en 1 clic une séquence montée localement (visage nu 0,8 s → timelapse des étapes 3 s → transition flash + tour de tête 2 s + bandeau propre des teintes utilisées).
  3. **« Inspire-moi » (Palette depuis photo + Roulette créative)** :
     - Importer une photo locale (robe, affiche, coucher de soleil, tableau) → quantification k-means rapide (en Worker) en 5 couleurs dominantes → appariement perceptuel CIELAB aux teintes du catalogue adaptées à la carnation du visage ouvert → bouton **« Préparer cette trousse »**.
     - Bouton **« Surprends-moi »** : combine aléatoirement (mais avec les règles de `knowledge/maquillage/` !) une ambiance, une famille de style et un accent créatif (duochrome, bouche intense, liner coloré).
- **Répartition** : **OPUS** (expressions, décors/flash, montage Reel 9:16, UX « Inspire-moi ») · **ChatGPT** (algorithme k-means/appariement CIELAB dans un Worker + tests déterministes, vérification mémoire/fuite de l’export vidéo 9:16 et recette Playwright sur Soft glam).
- **Critères d’acceptation** : export Reel 9:16 valide et lisible sans bloquer l’UI ; extraction de palette sur photo 4K en < 150 ms hors fil principal ; 0 appel réseau externe (100 % local).
- **Durée estimée** : 4 jours.

---

### ACTE II — Qualité « Macro Cinéma » & Interface Niveau Procreate / Blender (Lots 33 → 35)

#### Lot 33 — Réalisme Macro : Plis des lèvres dynamiques, Sébum/Matification, Pinceau 3D vivant
- **Objectif** : rendre le gros plan yeux/lèvres saisissant et la sensation du pinceau 3D organique.
- **Fonctionnalités** :
  1. **Pinceau 3D vivant (`LiveBrush` v2)** :
     - Vertex shader de déformation souple sur la touffe de poils de `LiveBrush` : compression le long de la normale de contact proportionnelle à la pression (`uPressure`), flexion opposée à la vitesse du tracé (`uVelocity`), et **teintage progressif de la pointe** selon la couleur et la charge (`brushReserve`) du produit en main.
  2. **Lèvres macro réactives (`lip-microfold-v1`)** :
     - Normale fine des plis verticaux des lèvres sur la région `upperLip`/`lowerLip` : plus marquée sous un fini mat/velours, et **lissée dynamiquement** là où le film gloss / véhicule est épais (effet « lèvres repulpées » authentique).
  3. **Peau vivante : sébum zone T & matification** :
     - Option de rendu (réglage Avancé dans DialKit) ajoutant une légère brillance spéculaire naturelle sur front/nez/menton qui **se matifie réellement** dès qu’on pose une poudre libre ou un fond de teint mat dessus.
  4. **Yeux macro** :
     - Ombres portées douces des cils sur la paupière + options **lentilles créatives / hétérochromie** (œil gauche et droit indépendants dans `eye-color.ts`).
- **Répartition** : **OPUS** (shaders `LiveBrush` v2, plis labiaux, sébum/matification, hétérochromie) · **ChatGPT** (contrôle strict de la limite des 8 tampons de sommets et 16 textures fragment sur les 3 moteurs WebGPU/CPU/WebGL2, captures comparatives macro, tests de non-régression `0/255` options off).
- **Critères d’acceptation** : 0 erreur shader sur WebGPU, CPU-WebGPU et WebGL2 ; temps d’image en gros plan yeux/lèvres en hausse de ≤ 0,8 ms sur Mac M4 ; option absente = rendu historique.
- **Durée estimée** : 4 jours.

---

#### Lot 34 — Interface « Miroir de loge », Menu radial (`Tab`), Lumière directe & Nuanciers vivants
- **Objectif** : hisser l’interface au niveau de confort d’un vrai logiciel de création (Procreate / Blender), tout en gardant la sobriété acquise au Lot 22.
- **Fonctionnalités** :
  1. **Mode « Miroir de loge »** :
     - Évolution du mode Focus (`F`) : le visage occupe ~90 % du viewport, et les barres périphériques s’estompent automatiquement (`opacity` sans reflow) dès que le pinceau touche le visage.
  2. **Menu radial contextuel (`Tab` ou clic-droit bref < 180 ms sans drag)** :
     - Anneau léger centré sur le curseur : 4 outils (Déposer / Estomper / Effacer / Coton), Symétrie, Pointillés, Diamètre rapide, et les **6 teintes favorites** épinglées.
     - Sélection par « flick » rapide ou clic ; 100 % navigable au clavier aussi.
  3. **Manipulation directe de la lumière sur la scène** :
     - Un bouton « Orient. lumière » (ou `Shift + clic droit` glissé) fait tourner la lampe clé directement autour du visage avec un discret anneau d’aperçu sur le canevas ; option de **lampe de remplissage colorée** (bi-ton éditorial).
  4. **Nuanciers matière vivants & barre « Mes 6 favoris »** :
     - Les pastilles des collections reflètent visuellement la texture (mat poudré, satin, gloss humide, pailleté, duochrome sensible au survol) + épinglage de 6 favoris persistés (`makeup-lab.favorites.v1`).
- **Répartition** : **OPUS** (design CSS/React du menu radial, mode Miroir de loge, nuanciers matière, favoris) · **ChatGPT** (interaction `OrbitControls` vs clic-droit bref / `Shift + clic droit`, tests clavier/accessibilité du Lot 6 + recette mobile/bureau, mesure `check:performance`).
- **Critères d’acceptation** : aucun conflit entre clic-droit long (orbite) et clic-droit bref (menu radial) ; cibles ≥ 44 px ; 0 régression sur le parcours d’accessibilité du Lot 6.
- **Durée estimée** : 3 à 4 jours.

---

#### Lot 35 — Qualification Mobile Physique (iPhone Safari + Android) & Caméra 30 FPS
- **Objectif** : solder la dette ouverte depuis le Lot 4 avant d’engager la réarchitecture Rust/GPUI.
- **Tâches précises** :
  1. Exécuter le banc `/mobile-lot4.html` (10 minutes) sur un **vrai iPhone (Safari)** et un **Android milieu de gamme** (avec l’utilisateur) : relever FPS, 1 % low, pression mémoire, chauffe, latence tactile.
  2. Optimiser les points révélés (ex. réduction de résolution caméra / fréquence MediaPipe adaptative 15/30 Hz pour tenir **30 FPS constants** en essayage caméra en direct).
  3. Publier un rapport de qualification mobile vérifié et corriger les éventuels bugs tactiles Safari/iOS (viewport, gestes 2/3 doigts, audio, exports).
- **Répartition** : **ChatGPT** (analyse des relevés JSON exportés, optimisations WebGL2/caméra 30 FPS, rapport) · **OPUS** (ajustements UX tactiles / Safari CSS).
- **Critères d’acceptation** : deux relevés physiques complets archivés dans `benchmarks/`, 0 crash OOM sur 10 min, caméra en direct ≥ 28–30 FPS stables.
- **Durée estimée** : 2 à 3 jours (dépend de la disponibilité des deux téléphones).

---

### ACTE III — Bascule maîtrisée vers Rust + NSH (Native Shell) + `gpui-kit` / `gpui-fast` + WebGPU (`wgpu`) (Lots 36 → 39)

> **Principe stratégique (« Strangler Fig »)** : ne **jamais** arrêter l’app Web qui marche pendant 6 mois. Chaque lot de l’Acte III produit un livrable mesurable, testable bit à bit contre la référence existante, et comporte un **Go/No-Go objectif** dès le Lot 36.

---

#### Lot 36 — Spike technique & Décision Go/No-Go : Workspace Rust, NSH / `gpui-kit` / `gpui-fast` & `wgpu`
- **Objectif** : lever toutes les inconnues techniques en **5 jours maximum** avant d’écrire des milliers de lignes.
- **Clarification préalable (Jour 0)** :
  - Confirmer avec l’utilisateur l’URL/crate exacte de **« NHS / Native Shell »** (ex. `longbridge/nsh`, `gpui-kit`, `gpui-fast`, ou une enveloppe spécifique) et les versions épinglées compatibles avec `rustc 1.97.1`.
- **Livrables du prototype isolé (`experimental/rust-spike/`)** :
  1. Créer un `Cargo.toml` workspace propre reliant déjà les 3 crates existantes (`packages/fiber-contact-kernel`, `packages/fiber-reconstruction-kernel`, `packages/paint-flow-kernel`) + une nouvelle crate `experimental/rust-spike`.
  2. **Preuve 1 — Surface `wgpu` dans `gpui-kit` + `gpui-fast` (macOS Metal natif)** : fenêtre avec panneau latéral GPUI (curseurs, sélecteur de teintes, barre d’outils) + viewport `wgpu` rendant un maillage glTF (tête MetaHuman) à **120 FPS**, redimensionnement fluide, capture souris + stylet (pression).
  3. **Preuve 2 — Cible Web (`wasm32-unknown-unknown` + WebGPU)** : compiler le même prototype vers le navigateur (via `gpui_web` / NSH web ou pont canvas `wgpu`) et mesurer objectivement :
     - **Taille du `.wasm` après `wasm-opt -Oz` + gzip** (seuil cible : ≤ 3 Mo gzip hors assets 3D) ;
     - **Temps jusqu’au premier affichage à froid** sur Chrome et Safari ;
     - **Compatibilité Safari WebGPU + repli WebGL2** ;
     - **Accessibilité / saisie clavier / comportement mobile tactile** (points faibles connus des UI full-canvas).
  4. **Preuve 3 — Cache de pipelines binaire sur disque (natif Metal)** : mesurer le temps d’ouverture à froid au 2e lancement (cible : **< 0,5 s**).
- **Matrice de décision Go / No-Go (fin du Lot 36)** :
  - **Voie A (Full Rust Natif + Web GPUI-WASM)** : retenue **uniquement** si le `.wasm` gzip ≤ 3,5 Mo, Safari fonctionne, et l’ergonomie mobile/clavier est acceptable.
  - **Voie B (Hybride optimale — la plus probable)** : **Noyau `makeup-core` + Moteur `makeup-render` (`wgpu`) 100 % Rust** partagés entre :
    - **App Desktop « Studio Pro »** en **NSH / `gpui-kit` / `gpui-fast`** (120 FPS, stylet natif < 8 ms, CoreML caméra 60 FPS, démarrage < 0,5 s) ;
    - **App Web légère** (UI DOM accessible ultra-fine sans Three.js, pilotant directement `makeup-render` en WASM + WebGPU) — qui garde < 1,5 Mo de JS+WASM, l’accessibilité DOM du Lot 6, Safari et mobile !
- **Répartition** : **ChatGPT** (workspace Cargo, intégration `wgpu` + `gpui-kit`/`gpui-fast`, compilation `wasm32`, benchmarks taille/FPS/mémoire) · **OPUS** (audit UX/accessibilité de la cible Web, ergonomie du prototype GPUI, rédaction de la recommandation Go/No-Go).
- **Durée estimée** : 4 à 5 jours.

---

#### Lot 37 — `crates/makeup-core` : Noyau métier & solveur de peinture 100 % Rust (bit à bit)
- **Objectif** : unifier toute la logique métier et physique dans une crate Rust pure (`no_std`-friendly pour les kernels, compilable en natif SIMD/Rayon et en `wasm32` SIMD), **immédiatement exploitable par le Studio Web actuel** même avant le basculement du renderer !
- **Contenu de `crates/makeup-core`** :
  1. `domain` : types `MakeupLook` (v0.1 → v0.25), catalogue, routine, capacités d’étude, validation stricte (remplace les 24 schémas JSON côté Rust avec `serde` + règles métier identiques).
  2. `project_io` : lecture/écriture `.makeup` ZIP + vérification SHA-256 + `paint-f32-v2` + checkpoints creux (`sparse-checkpoint`).
  3. `paint_engine` : portage complet et bit-à-bit de `density`, `stamps`, `brush-transfer` (`finite-brush-v1/v2`), `film` (`surface-film-v1`), `flow` (absorbe `paint-flow-kernel` du Lot 27), `pickup` (`brush-pickup-v1/v2`), `optics` (Kubelka-Munk `pigment-km-v1`), `surface-contact`, `replay-cache`.
  4. `geometry` : `FaceShape` (morphs 26 champs), `HairPicker` (BVH picking), `zone-outlines` (champ de distance signée BFS), `fiber-contact` et `fiber-reconstruction` (absorbe les deux crates existantes).
  5. `scoring` : métriques CIELAB du mode Défi (Lot 29).
- **Validation impitoyable (zéro dérive)** :
  - **Golden tests croisés Rust ↔ TypeScript** : chaque fixture existante (Soft glam, Smoky, Douyin, Old Hollywood, Clean girl, Latte + les 24 versions de schéma) est exécutée dans les deux moteurs et comparée par **empreinte SHA-256 bit à bit** des buffers Float32 (`values`, `materials`, `tools`).
  - **Branchement immédiat en WASM SIMD** dans le Studio Web : le repli CPU/WebGL2 passe de ~12 FPS à **40–60 FPS** sur les machines sans WebGPU.
- **Répartition** : **ChatGPT** (implémentation Rust SIMD + Rayon + build WASM + harnais de comparaison SHA-256 Rust↔TS) · **OPUS** (architecture des traits/API propres de la crate, revue des cas limites de compatibilité v0.1…v0.25, intégration Web).
- **Critères d’acceptation** : 100 % de parité SHA-256 sur les 6 looks de référence et les 24 schémas ; 0 `unsafe` non justifié ; gain mesuré ≥ ×3 sur le repli CPU Web.
- **Durée estimée** : 2 à 3 semaines (découpable en sous-lots 37a Domain/IO, 37b Paint Engine, 37c Geometry/Picking).

---

#### Lot 38 — `crates/makeup-render` : Moteur 3D `wgpu` + WGSL natif (Natif Metal/DX12/Vulkan & WebGPU)
- **Objectif** : remplacer Three.js par un moteur de rendu sur mesure, ultra-léger, déterministe et sans overhead, partageant les **mêmes shaders WGSL** sur Desktop et Web.
- **Architecture `wgpu`** :
  1. **Chargeur d’assets & Streaming asynchrone** :
     - Chargement glTF/GLB (`gltf` crate), morph targets stockés en **Storage Buffers GPU** (plus de limite Three.js sur les textures de morphs !).
     - Décodage **KTX2 / Basis / ASTC / BC7** multithreadé en arrière-plan ; upload direct GPU sans bloquer le thread principal.
  2. **Pipeline de peinture Compute WGSL unifié** :
     - Tous les noyaux (`deposit`, `smudge`, `erase`, `pickup`, `flow`, `reduction` totaux matière) écrits directement en WGSL propre, validés bit à bit contre `makeup-core` CPU (`≤ 1,2e-6` sur les champs, `0/255` en composition).
     - Suppression définitive de toute relecture GPU → CPU pendant la peinture (totaux et réserves réduits sur GPU).
  3. **Pipeline de rendu Beauté & Réalisme** :
     - Peau PBR + normale Epic (`normalScale=(1,-1)`) + SRMF + `skin-sss-v2` + maquillage KM + duochrome + glitter BRDF v2 + plis labiaux + sébum/matification.
     - Yeux (cornée réfractive + ménisque lacrymal + hétérochromie), cils & sourcils fibreux, cheveux (cartes Epic + fibres + `HairDeepShadow` cachée), bijoux pendulaires + strass 3D instanciés.
     - **GTAO demi-résolution** + filtre bilatéral conscient de la profondeur + **Tonemapping** (AgX / ACES / Neutral) + **Bokeh/Flash** (Shooting).
     - **Cache de pipelines GPU binaire sur disque** (`wgpu::PipelineCache` sur Metal/Vulkan/DX12) → recompilation quasi nulle dès le 2e lancement.
     - **Rendu à la demande natif** + **Résolution dynamique sans réallocation** (viewport dynamique dans une cible allouée une seule fois à taille max !).
- **Répartition** : **ChatGPT** (architecture `wgpu`, compute shaders peinture/réduction, pipeline cache, benchmarks FPS/VRAM/démarrage) · **OPUS** (portage fidèle des shaders beauté/peau/cheveux/yeux/FX, calibration visuelle sur captures de référence).
- **Critères d’acceptation** :
  - Parité champs GPU `wgpu` vs `makeup-core` CPU ≤ `1,2e-6` ;
  - Écart perceptuel ΔE moyen < 1,0 sur les 6 styles face aux captures de référence v73 ;
  - Démarrage à froid natif Mac M4 **< 0,8 s** (visage affiché) et **< 0,5 s** à chaud ; **120 FPS** en 1440p sur M4.
- **Durée estimée** : 3 à 5 semaines (découpable en 38a Peinture Compute + Peau, 38b Cheveux/Yeux/Cils/Bijoux, 38c Post-process/GTAO/Shooting).

---

#### Lot 39 — `apps/desktop-gpui` (NSH + `gpui-kit` + `gpui-fast`) & Sortie Web Unifiée
- **Objectif** : livrer l’application finale ultra-fluide sur **macOS / Windows / Linux** en 120 FPS et sur **Web** selon la voie (A ou B) arbitrée au Lot 36.
- **Fonctionnalités spécifiques au Shell Natif (`gpui-kit` + `gpui-fast`)** :
  1. **Interface 120 FPS zéro-reflow** reprenant toute l’ergonomie épurée (bouton Guide unique, `⌘K`, Mode Miroir de loge, Menu radial, nuanciers matière vivants, manipulation directe de la lumière).
  2. **Multi-vues dockables simultanées** (exclusivité Desktop rendue triviale par `gpui-component` + `wgpu`) : peindre un eyeliner en **gros plan macro à gauche** tout en voyant le **portrait entier de face à droite** en temps réel !
  3. **Capture stylet native 120–240 Hz** (macOS Apple Pencil/Sidecar, tablettes Wacom : pression, inclinaison, azimut, latence bout-à-bout < 8 ms).
  4. **Essayage Caméra natif 60 FPS** : capture webcam native (`nokhwa` / AVFoundation) + inférence visage sur **CoreML (Apple Neural Engine)** / ONNX Runtime (Windows DirectML) → 0 % CPU, 60 FPS réels !
  5. **Intégration OS** : association de fichiers `.makeup` (double-clic dans le Finder), glisser-déposer de photos/looks, sauvegarde native rapide.
- **Sortie Web unifiée** :
  - **Si Voie A validée au Lot 36** : déploiement du build `wasm32` GPUI/NSH + `wgpu` sur le Site GPT avec fallback documenté.
  - **Si Voie B validée au Lot 36** : déploiement de la coquille Web DOM ultra-légère (< 400 Ko JS) branchée sur `makeup-core` + `makeup-render` (`wgpu` WASM) + MediaPipe Worker `copyExternalImageToTexture` zéro-copie, avec **100 % d’interopérabilité `.makeup`** avec l’app Desktop !
- **Répartition** : **OPUS** (design complet de l’UI GPUI/NSH, multi-vues, menu radial, finitions ergonomiques) · **ChatGPT** (pont surface `wgpu` ↔ GPUI, capture stylet & webcam CoreML/ONNX, packaging `.dmg`/`.app` + build Web & publication Sites, suite de recette automatisée).
- **Critères d’acceptation** :
  - Desktop Mac M4 : **120 FPS** stables en peinture + double vue, démarrage à chaud **< 0,5 s**, latence pinceau **< 12 ms P95** ;
  - Web : `check:performance` vert, zéro régression fonctionnelle vs v73, échanges `.makeup` bit-à-bit identiques entre Desktop et Web.
- **Durée estimée** : 3 à 4 semaines.

---

## 4. Décisions utilisateur à trancher avant / pendant l’exécution

1. **Identité exacte de « NHS / Native Shell »** : confirmer le dépôt/crate précis visé (ex. `longbridge/nsh`, `longbridge/gpui-kit` + `gpui-fast`, ou autre projet) afin que ChatGPT l’épingle dès le Lot 36.
2. **Priorité immédiate après le Lot 28 (commit + Sites des Lots 22–27)** :
   - **Option 1 (Recommandée — parallèle)** : OPUS démarre **Lot 29 (Mode Défi)** ou **Lot 30 (Atelier FX : Duochrome / Glitter / Strass 3D)** pendant que ChatGPT lance le **Lot 36 (Spike Rust/NSH/`wgpu` de 5 jours)**.
   - **Option 2 (Fun & Produit d’abord)** : dérouler l’Acte I complet (Lots 29 → 32) sur le Web avant d’ouvrir l’Acte III Rust.
   - **Option 3 (Rust d’abord)** : attaquer tout de suite Lots 36 → 37 dès le Lot 28 clos.
3. **DialKit sur la version Web** : le conserver sur la version Web TS actuelle (consigne du 26 octobre) ou autoriser son remplacement par des contrôles légers maison si on garde une coquille Web DOM en Voie B.
4. **Cibles Desktop prioritaires** : macOS Apple Silicon seul en v1 (Metal + CoreML), ou macOS + Windows (DX12 + DirectML) dès le Lot 39.
5. **Qualification mobile physique (Lot 35)** : créneau pour exécuter `/mobile-lot4.html` sur un vrai iPhone et un Android.

---

## 5. Prompts prêts à l’emploi pour orchestrer OPUS et ChatGPT

### Prompt type pour lancer un lot avec **OPUS**
```text
Lis `AGENTS.md` et `ROADMAP_2026-12-02_OPUS_CHATGPT.md` (Lot XX).
Travaille dans un worktree dédié depuis `main` propre.
Implémente le Lot XX en respectant strictement les invariants (formats versionnés additifs,
option absente = rendu historique 0/255, CPU = GPU, cibles 44 px, Portly obligatoire).
Livre le code, les tests unitaires, le rapport `benchmarks/YYYY-MM-DD-lotXX-<sujet>.md`
et l'entrée dans `AGENTS.md`. Ne commite pas sans validation et prépare le brief de revue pour ChatGPT.
```

### Prompt type pour la revue & qualification indépendante par **ChatGPT (Codex / Astra)**
```text
Revue indépendante et qualification du Lot XX (référence : `ROADMAP_2026-12-02_OPUS_CHATGPT.md`,
branche/worktree <nom>).
1. Audite en lecture seule les invariants (schémas, chronologie `parseLook`, mémoire GPU,
   limites 8 attributs / 16 textures, accessibilité).
2. Exécute via Portly (charge Mac < 4) : `oxlint`, `oxfmt --check`, `tsc --noEmit`,
   `npm run build`, `npm run check:performance`, tests ciblés + preuves de pixels (`0/255`) / `sameBits`.
3. Rends un verdict structuré (validé / blocages / écarts mesurés) sans masquer aucun code de sortie.
```
