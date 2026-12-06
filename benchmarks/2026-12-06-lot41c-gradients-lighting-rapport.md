# Lot 41c — Dégradés continus de teintes, Séparation des catégories, Menu dédié Éclairage & Outil par défaut automatique

Date : 6 décembre 2026  
Branche : `t3/lot41c-gradients-categories-lighting`

## 1. Objectifs livrés

1. **Menu dédié « Éclairage » & séparation claire des catégories**
   - Ajout de l'étape dédiée `id: 'lighting'` (`label: 'Éclairage'`, `title: 'L’éclairage'`, `dials: ['Éclairage']`, `group: 'studio'`) dans `apps/web-studio/src/workflow-steps.ts`, avec icône `Sun` (`StepRail.tsx`), aide novice (`novice-help.ts`), tutoriel pas à pas (`step-tutorials.ts`) et intégration mobile (`mobile-layout.ts`, `MobileStudio.tsx`).
   - Retrait du groupe `'Éclairage'` de l'étape `'render'` (`Rendu` conserve `['Graphismes', 'Zones', 'Pigments']` + vues techniques, atlas et mesures).
   - Intégration directe dans le panneau de l'étape `lighting` du composant paresseux `apps/web-studio/src/LightingPanel.tsx` (`React.lazy`) offrant un dôme interactif azimut / élévation (pointeur, tactile et clavier) + bouton de réinitialisation au préréglage courant, synchronisé avec `DirectLightPad` (raccourci `L` conservé partout).
   - Regroupement explicite des étapes en 3 familles contiguës (`group: 'avatar' | 'makeup' | 'studio'`) avec séparateurs et titres discrets dans le rail gauche (`StepRail.tsx`), la liste d'étapes de la capsule (`ImmersiveChrome.tsx`) et le sélecteur mobile (`MobileStudio.tsx`) :
     - **`avatar` (Personnage)** : `face`, `hair`, `lashes`, `brows`, `jewelry`
     - **`makeup` (Maquillage)** : `complexion`, `sculpt`, `brow-makeup`, `eyes`, `mascara`, `lips` (+ `makeup` masquée)
     - **`studio` (Ambiance & Rendu)** : `styles`, `lighting`, `render`

2. **Outil et produit par défaut automatique à chaque changement de catégorie**
   - Création de `apps/web-studio/src/step-defaults.ts` définissant l'outil par défaut (`'deposit'` en maquillage, `'orbit'` hors maquillage) et le produit catalogue par défaut par catégorie, adapté à la carnation du visage ouvert (`complexion` : `fond-teint-clair` / `fond-teint-dore` / `fond-teint-cacao` / `fond-teint-espresso` ; `sculpt` : `blush-rose` / `blush-prune` ; `brow-makeup` : `crayon-sourcils-brun-fonce` ; `eyes` : `fard-chocolat` ; `mascara` : `mascara-noir` ; `lips` : `lipstick-carmin`).
   - Dans `App.tsx` (`chooseStep` et `equipStepDefault`) :
     - Hors maquillage (`!paintsAt(next)`) → passe automatiquement en `tool: 'orbit'`.
     - En maquillage (`paintsAt(next)`) → équipe le produit mémorisé ou existant de l'étape ; si aucun produit de l'étape n'est encore dans la trousse et que l'étude est modifiable, ajoute automatiquement le produit par défaut (`skinApplicationProduct`) avec garde anti-concurrence (`stepRequest`) en cas de clics rapides.
     - Force systématiquement un outil de peinture actif (`defaultToolForStep`, jamais `'orbit'`) dès qu'un produit de l'étape est équipé.

3. **Dégradés continus sur les teintes nécessaires (physique Kubelka-Munk & compatibilité `.makeup`)**
   - Création de `apps/web-studio/src/shade-gradient.ts` et `apps/web-studio/src/ShadeGradientPicker.tsx` (chargé en `React.lazy` depuis `ProductCollections.tsx`, pistes CSS en dégradé continu, cibles tactiles ≥ 44 px, accessible au clavier, zéro nouvelle texture GPU) pour :
     - **Teint (`complexion`)** : carnation Porcelaine → Ébène + curseur continu **Sous-ton** (Froid rosé ↔ Neutre ↔ Chaud doré).
     - **Blush (`blush`)** et **Poudres (`powders`)** : dégradés continus + curseur **Clarté / Intensité**.
     - **Yeux (`eyes`)** : spectre continu Nude chaud → Cuivre → Or → Émeraude → Cyan → Cobalt → Lilas → Violet → Fuchsia → Fumé + curseur **Clarté / Profondeur**.
     - **Lèvres (`lipstick`, `gloss`)** : Nude rosé → Cacao + curseur **Intensité / Profondeur** (bascule automatique sur un gabarit crème teinté si le produit courant est un gloss incolore pour rester 100 % conforme à `surface-film-v1`).
     - **Sourcils (`brows`)** : Blond cendré → Noir doux.
   - Les produits générés (`custom-shade-<collection>-<hex>`) conservent la physique du gabarit, calculent `opticalTintLinear` et les coefficients Kubelka-Munk `K/S` via `kmCoefficients`, routent proprement vers leur collection/étape (`shelfCellOf`, `makeupStepOf`, `productGroup` / `defaultRadius`), passent `checkCatalogProduct`, `validateSkinApplication` et `parseLook`, et réutilisent le slot custom non peint de la collection via `swapShade` afin de ne pas saturer la limite des 32 produits.

## 2. Contraintes respectées

- **Zéro modification** dans `crates/`, `packages/domain/src/creative-validators*`, `data/look-templates.json`, `apps/web-studio/src/look-styles.ts` et `apps/web-studio/src/studio.ts`.
- Aucune régression fonctionnelle : raccourci `L` (`DirectLightPad`), `GUIDED_STEPS`, tutoriels, aides, étagère 3D (`ShelfPanel`), modes classique / immersif / mobile et format `.makeup` intégralement préservés.

## 3. Vérifications & Budget JS gzip

| Vérification | Résultat |
| --- | --- |
| `npx oxfmt --check` (fichiers modifiés & créés) | ✅ 0 écart |
| `npx oxlint` (fichiers modifiés & créés) | ✅ 0 erreur |
| `npm run typecheck` (`tsc --noEmit`) | ✅ 0 erreur |
| `npx vitest run tests/lot41c-gradients-categories-lighting.test.ts` + 9 suites impactées (`step-tutorials`, `novice-help`, `render-detail`, `lot40-immersive-layout`, `lot34-ergonomics-salon`, `shelf-categories`, `storage-keys`, `coach-goals`, `coach-steps`) | ✅ 10/10 fichiers · 53/53 tests passés |
| `npm run build` | ✅ Réussi (`ShadeGradientPicker` séparé en chunk paresseux de `3,56 Ko` gzip) |

### Mesure exacte du budget `check:performance` (`scripts/perf-qualification.vite.config.mjs`)

| Métrique | Mesuré | Plafond | Marge restante |
| --- | --- | --- | --- |
| **JS initial minifié** | `2 561 004 o` | `2 700 000 o` | `+138 996 o` |
| **JS initial gzip** | **`761 844 o`** | `800 000 o` | **`+38 156 o`** |
| **JS total gzip** | **`1 932 041 o`** | `1 940 000 o` | **`+7 959 o`** |
