# OP-23 : reflets des cartes en mouvement et recul du dos des coupes Epic au salon (29 décembre 2026)

## Objet

Deux points d'OP-23 :

1. **Reflets des cartes en mouvement** (`hair-card-motion.ts`, `hair-strand-motion.ts`, `hair-shading.ts`, `avatar-hair.ts`) : `HairMotionBuffer` calculait déjà la pente `d(shift)/ds` des guides pour les vraies mèches, mais `displaceCard()` passait `null`. Les cartes et leurs fibres reçoivent maintenant cette pente sans dimension (`cardMotionSlope`, ramenée par l'échelle de `toCard` puis de `modelViewMatrix`), qui fait tourner `material.fibreNode` (lobes Marschner `R`/`TT`/`TRT` et cône spéculaire IBL). Nulle au repos (`swing = 0`).
2. **Recul du dos sur les coupes Epic retouchées au salon** (`hair-strands.ts`, `avatar-hair.ts`) : une coupe Epic intacte garde son placement d'origine (`back: false`) ; dès qu'elle est retouchée au salon (`tailor()` → `enableBackFit()`) ou rechargée comme coiffure sur mesure (`tailored: true`), `backWall` et `napeField` s'activent aussi bien sur une retouche partielle (`retouch`) que sur une refonte complète (`adopt`).

## Mesures

### Reflets des cartes en mouvement (`long-straight` et `bob`, 900×900, WebGPU)

- **Effet isolé de la rotation des reflets** (même géométrie déformée sur `long-straight` en cartes, pente active contre pente annulée dans `HairMotionBuffer`) : **52 908 pixels** modifiés, écart moyen **4,68 / 255**, écart maximal **19 / 255**, retour identique (**0** pixel > 2).
- **Repos et retour (`PART=motion`)** :
  - `long-straight (cards)` : `bentPixels = 74 289`, `peak = 20,85 mm`, `ready = 0`, `still = 0`, `back = 0`.
  - `long-straight (strands)` : `bentPixels = 59 847`, `peak = 26,76 mm`, `ready = 0`, `still = 0`, `back = 0`.
  - `bob (cards)` : `bentPixels = 6 748`, `peak = 8,98 mm`, `ready = 0`, `still = 0`, `back = 0`.
  - `bob (strands)` : `bentPixels = 8 067`, `peak = 5,15 mm`, `ready = 0`, `still = 0`, `back = 0`.

### Budget (`npm run check:performance`)

- **Validé** : JS initial `680 784 o` gzip (plafond `800 000 o`), total `1 803 462 o` gzip (plafond `1 940 000 o`), `29` pipelines au démarrage (plafond `42`, **0 pipeline ajouté**).

## Contrôles

- **Validé** :
  - `tests/hair-dynamics.test.ts` (9/9), `tests/hair-strands.test.ts` (15/15, dont le test `enableBackFit` sur coupe Epic retouchée et adoptée), `tests/hair-shading.test.ts` (8/8), `tests/hair-salon.test.ts` (7/7) — **39/39 verts**.
  - `npm run typecheck`, `npm run lint` (0 erreur), `npm run format:check`.
  - `PART=motion MODES=cards,strands STYLES=long-straight,bob node scripts/hair-strands-studio-drive.mjs` (0 erreur).
  - Mesure isolée du décalage des reflets sur `long-straight` en cartes (52 908 pixels, retour 0).
  - `npm run check:performance`.
- **Non exécuté** :
  - Recette complète, autres coupes en cartes en mouvement, retouche interactive complète d'une coupe Epic sur les neuf visages, téléphone physique, jugement visuel.

## Retour arrière

Revenir au commit `bfa99bb` sur `apps/web-studio/src/hair-shading.ts`, `hair-strand-motion.ts`, `hair-card-motion.ts`, `hair-strands.ts`, `avatar-hair.ts` et les deux fichiers de tests.
