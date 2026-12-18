# Paillettes v4, ambiance de soirée v2 et look « Larmes de verre » (18 décembre 2026)

Comparaison avec la vidéo de maquillage pailleté de cl0ne2k (paillettes irisées denses, larmes de paillettes, éclairage
de soirée avec contre-jour coloré). Avant ce lot, la peau et les yeux étaient proches de la vidéo. En revanche, les
paillettes restaient presque invisibles en plan visage, et l'ambiance (`fx-mood-v1`) ne faisait que teinter un
éclairage de préréglage souvent frontal. Ce lot traite les deux premiers écarts. Le reflet mouillé (glass) et les
cheveux restent à faire.

## Contenu

### Paillettes `glitter-brdf-v4`

Fichiers : `packages/paint-engine/src/makeup-fx.ts` et `apps/web-studio/src/makeup-fx-overlay.ts`. v4 devient le modèle
par défaut ; v3 et v2 restent disponibles pour les bancs.

- Mêmes cellules, hachages, présences et azimuts que v3, mais les paillettes sont posées plus à plat : `tilt` passe à
  0,45 rad au lieu de 0,7.
- Le lobe de la lumière clé est élargi (`keyAlpha` 0,15, gain 1,08) : le pic d'une paillette alignée ne change pas, mais
  plus de paillettes s'allument à la fois.
- L'environnement est lu plus flou (`envRoughness` 0,24, ×3) et l'irisation monte à 0,6.
- Référence CPU : `glitterResponseV4()`.
- Le shader v3/v4 est mis en commun (`litGlitter`). Le hook de banc `MakeupFxOverlay.setGlitterTuning()` permet
  d'essayer des réglages sans toucher au modèle.

### Ambiance `fx-mood-v2`

Fichiers : `apps/web-studio/src/fx-mood.ts` et `studio-lighting.ts`.

- **Cinq arrêts** : Argent, Rose, Or, Bleu nuit et Rubis. Chacun définit la teinte de la lumière, celle des éclats et
  celle du contre-jour (`rim`), plus un décor sombre et désaturé à bokeh.
- **Éclairage de portrait de soirée** (`MOOD_RIG` et `moodRig(t)`). Il remplace l'éclairage du préréglage tant qu'une
  ambiance est posée :
  - une boîte à lumière de trois quarts portée par la lumière clé (avec ombres) ;
  - deux bandes de contre-jour derrière la tête, teintées par l'ambiance ;
  - un débouchage très faible et une salle presque noire ;
  - quatre petites sources devant le visage (guirlande ou écrans), teintées comme les éclats. Elles sont nécessaires
    parce que les paillettes ne peuvent pas renvoyer vers la caméra les contre-jours, qui sont derrière.
- `StudioLighting.setMoodLight(light, rig)` gère l'environnement PMREM du rig. Le cache est indexé par `rig.id` (curseur
  au centième) et ne garde que les 4 derniers environnements. Il gère aussi la lumière clé et l'exposition.
  - `null` rend exactement le préréglage.
  - Une orientation directe de la lumière clé (`L`) garde la priorité.
  - `setFlashBoost`, `setDirectLight` et `getDirectLightAngles` lisent l'éclairage effectif (`lit()`).
- **Interface** : le composant partagé `FxMoodControls.tsx` (arrêts, curseur, retrait) est utilisé par l'Atelier FX et
  par une nouvelle carte « Ambiance de soirée » de l'étape **Éclairage** (`LightingPanel`, `React.lazy`). Les deux
  restent synchronisés grâce à `subscribeFxMood` / `useSyncExternalStore`.

### Gel pailleté et look « Larmes de verre »

- **Nouveau produit créatif** `paillettes-holo-argent` (« Gel pailleté · holographique argent ») dans
  `packages/domain/catalog/makeup-catalog-fx.v1.json` : base crème transparente (pigment 0,12, humide), paillettes de
  0,7 mm (contre 0,35 mm pour `paillettes-galaxie`).
  - À la taille de galaxie, une paillette ne fait qu'environ 1 px en plan visage.
  - Une base poudre laissait une plaque grise crayeuse.
- **Look** `larmes-de-verre` : un semis de gel pailleté sous les yeux (zone `verre_larmes`), des paillettes galaxie sur
  la paupière, des traînées de glass irisé (`verre_reflet`) et 7 perles.
  - Toutes les paillettes sont posées au pinceau rond `blending`. Le pinceau plat `shader` (aspect 0,37) laissait une
    rayure par passage horizontal.
  - Journal : `apps/web-studio/src/assets/style-examples/larmes-de-verre.look.json`, avec 95 gestes et 7 perles.
  - Référence : `apps/web-studio/src/assets/styles/larmes-de-verre.webp` (864 × 648, capture du Studio en ambiance Rose).

## Mesures

Le banc `scripts/glitter-v4-drive.mjs` compte les pixels où un modèle ajoute plus de 24 de luminance par rapport à v2
(look « Larmes de verre », Ring light, pose figée).

| Réglage | Plan visage | Gros plan |
| --- | ---: | ---: |
| v3 | 96 | 3 193 |
| v4 premier essai (α clé 0,09, env 0,16 ×2) | 523 | 9 348 |
| t0 (`tilt` 0,45) | 1 060 | 10 056 |
| t1 (+ `keyAlpha` 0,15) | 1 180 | 14 333 |
| **t2 retenu** (+ env 0,24 ×3, irisation 0,6) | **1 990** | **15 738** |

Seconde mesure, après le passage au gel 0,7 mm et à l'ambiance v2 (`output/mood-v2/glint-diff.mjs`) : on compare la
même image avec les éclats de v4 actifs puis coupés (`keyGain` et `reflectance` à 0), en comptant les pixels qui
changent de plus de 9 %.

| Cadrage | Ring light | Ambiance Rose |
| --- | ---: | ---: |
| Plan visage | 1 442 | 1 439 |
| Gros plan | 9 165 | 5 214 |

Planches avant/après : `output/mood-v2/planche-avant-apres.jpg` (main contre la branche, même cadrage) et
`planche-face.jpg` (les cinq ambiances). Ces fichiers ne sont pas versionnés.

Piège de banc : `__makeupLab.setOptions()` remplace **toutes** les options. Toujours écrire
`setOptions({ ...lab.options, … })`, sinon les finis FX et les sourcils disparaissent et la mesure tombe à 0.

## Vérifications

- Tests :
  - `tests/glitter-brdf-v4.test.ts` : v4 allume au moins 1,5 fois plus de paillettes que v3 sur 90 000 cellules (galaxie
    25 471 contre 16 233), et au moins 15 % changent d'état pour 5° de rotation ;
  - `tests/fx-mood.test.ts` passe à v2 (arrêts, `rim`, décor sombre, `moodRig`, abonnement) ;
  - `tests/larmes-de-verre-style.test.ts` vérifie les déclarations, les produits, le pinceau rond, les perles et un
    semis continu sous les deux yeux dans l'atlas 1024² ;
  - les comptes passent à 12 styles et 9 produits créatifs.
- `tsc` et `oxlint` : 0 erreur. `oxfmt --check` signale seulement `ViewAngles.tsx` et `flow-kernel.generated.ts`, déjà
  non conformes sur main.

## Reste à faire

- Reflet mouillé type « glass » plus marqué (traînées nettes) et cheveux à mèches : points 3 et 4 de la comparaison.
- En Ring light, les plus grosses paillettes alignées donnent de petits carrés lumineux : le halo met en valeur la forme
  de la cellule. À adoucir dans un futur `makeup-fx-halo-v2` si besoin.
