# Cheveux sous l'ambiance de soirée (18 décembre 2026)

Point 4, le dernier, de la comparaison avec la vidéo de cl0ne2k. Il suit les paillettes v4 et l'ambiance v2
(`2026-12-18-paillettes-v4-ambiance-v2-rapport.md`) et le reflet glass (`2026-12-18-reflet-glass-rapport.md`). Sur la
vidéo, un carré platine brillant prend la couleur des contre-jours : rose, or ou bleu sur le dessus et les mèches. Dans
le studio, cela ne marchait pas pour deux raisons :

1. **Aucun préréglage platine.** Le blond le plus clair (`blond`, mélanine 0,081, rousseur 0,51) reste doré. Pour
   s'approcher du platine, il fallait régler à la main la mélanine, une teinture lilas et sa dose.
2. **Les contre-jours teintés ne touchaient pas les cheveux.** Dans `fx-mood-v3`, ils existent seulement comme panneaux
   de l'environnement PMREM, derrière la tête. Or le spéculaire d'environnement des cheveux (`hair-shading-v13`) lit
   l'environnement le long de la normale tournée vers la caméra. Il ne voit donc jamais ces panneaux. Seule la clé
   directionnelle, blanche, éclaire les mèches. Sous Rose, un blond restait doré, avec un fond rose autour.

## Contenu

- **`fx-mood-v4`** (`apps/web-studio/src/fx-mood.ts`) : mêmes arrêts et même environnement que v3, avec en plus un
  vrai contre-jour directionnel (`MOOD_RIG.back`). Sa direction est [−0,78 ; 0,45 ; −0,44] : derrière la tête, en
  hauteur, du côté opposé à la clé. Son intensité est 1, et il prend la teinte `rim` de l'arrêt courant
  (`moodRig(t).back`). Le modèle de fibre des cheveux (R, TT, TRT) le traite comme la clé : reflets colorés sur le
  dessus, liseré sur les mèches, léger liseré sur la joue. Identifiant de cache `fx-mood-v4:t`.
  - Intensité retenue : 1. Les essais à 4 puis 1,6 brûlaient le dessus d'un platine.
  - `StudioLighting.placeBackLight` (privé) crée la `DirectionalLight` « fx-mood-back-light » à côté de la clé (même
    parent, qui suit la tête). Elle n'est ajoutée qu'en présence d'une ambiance et retirée quand l'ambiance est coupée.
    Raison : une lumière présente mais éteinte coûte quand même (voir Mesures).
- **Préréglage « Platine »** (`platinum`) :
  - `HAIR_TINTS` (`hair-shading.ts`) : eumélanine 0,04, phéomélanine 0,06.
  - `HAIR_TINTS_V10` : 0,015 et 0,01.
  - `HAIR_TINTS_V13` (`hair-color.ts`) : mélanine 0,006, rousseur 0,05. C'est presque une fibre sans pigment : blanc
    froid sous Ring light, et il prend franchement la couleur des ambiances.

  Le menu des teintes (`RenderDials`) et celui des sourcils (`brows.ts`) parcourent `HAIR_TINTS`. Le platine y apparaît
  donc tout seul, aussi pour les sourcils.

Hors périmètre : mèches, coupes et physique des cheveux. Une autre session y travaille dans la copie principale (coupes
IA, déformation par sphère, `avatar-hair.ts`, `hair-physics.ts`). Cette branche ne touche aucun de ces fichiers.

## Mesures

Le pilote `output/hair/cap.mjs` (hors dépôt) charge « Larmes de verre », pose un carré à frange (`bob-bangs`), fige le
visage yeux ouverts et capture chaque ambiance en 1 200 × 1 200. Avant = `main` (fx-mood-v3, sans platine, donc le
blond). Après = cette branche (fx-mood-v4, platine). La couleur est la moyenne RGB du dessus de la tête (200 × 120 px
au-dessus de la frange).

| Teinte · ambiance | Avant | Après |
| --- | --- | --- |
| Blond → Platine · Ring light | 97 75 33 | 128 124 115 |
| Blond → Platine · Rose | 115 74 41 | 229 170 194 |
| Blond → Platine · Or | 118 81 23 | 226 183 124 |
| Blond → Platine · Bleu nuit | 87 76 60 | 146 173 238 |
| Brun · Rose | 28 4 6 | 60 13 22 |
| Brun · Bleu nuit | 10 5 18 | 15 21 48 |

Avant, sous Rose comme sous Bleu nuit, les cheveux restaient bruns-dorés (le rouge domine toujours le bleu). Après, le
platine prend la teinte de l'ambiance. Le brun garde sa couleur et gagne un liseré teinté : sous Rose, le rouge du
dessus est multiplié par 2,1.

Coût GPU (`output/hair/frame-bench.mjs`, hors dépôt) : 30 rendus directs `lighting.render()` suivis de
`onSubmittedWorkDone`, en 3 200 × 2 000 sur le Mac mini M4, avec cheveux et ambiance.

| Configuration (3 séries) | Temps par image |
| --- | ---: |
| Lumière retirée de la scène | 12,36 à 12,45 ms |
| Lumière dans la scène | 13,35 à 13,39 ms (+0,95 ms) |

Three.js n'ignore pas une lumière d'intensité 0 : elle reste dans les shaders et coûte autant qu'allumée.

Ajouter ou retirer la lumière recompile les matériaux éclairés. La première image prend alors 114 à 157 ms. Cela
n'arrive qu'en allumant ou en coupant l'ambiance, jamais pendant le glissement du curseur, qui ne change que la teinte.
Sans ambiance, le coût est nul : la lumière n'existe pas.

Vérification dans le navigateur (`output/hair/light-check.mjs`, hors dépôt) : pas de lumière avant l'ambiance. Sous
Rose puis sous Bleu nuit, la lumière a l'intensité 1 et sa couleur vaut exactement `fxMoodAt(t).rim`. Elle disparaît
quand l'ambiance est coupée. Aucune erreur de page.

Planche avant/après : `output/hair/avant-apres.jpg` (non versionnée). Ligne du haut : `main` ; ligne du bas : branche.
Colonnes : Ring light, Rose, Or et Bleu nuit en blond → platine, puis Rose et Bleu nuit en brun.

## Tests

- `tests/fx-mood.test.ts` : modèle v4. Le contre-jour est derrière (z < 0), en hauteur, d'intensité 1, teinté `rim`,
  et copié indépendamment des constantes.
- `tests/hair-shading.test.ts`, `tests/hair-dual-scattering.test.ts` : le platine est plus clair que le blond.
- `tests/hair-color.test.ts` : le platine absorbe moins d'un cinquième du blond sur chaque canal, et il est presque
  neutre.
- `tests/brows.test.ts` : 7 teintes.
