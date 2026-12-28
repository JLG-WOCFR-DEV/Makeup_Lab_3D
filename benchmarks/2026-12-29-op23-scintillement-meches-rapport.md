# OP-23 : anti-scintillement directionnel des mèches fines (`hair-strand-coverage-v1`, 29 décembre 2026)

## Objet

1. Remesurer le scintillement des vraies mèches (6 coupes Epic contre cartes + 6 coupes dessinées `atelier-*`) sur la version actuelle du studio.
2. Corriger la largeur des mèches plus fines qu'un pixel en caméra perspective (**hors passe d'ombre**), sans dégrader la couverture du cuir chevelu ni ajouter de texture, de passe ou de pipeline au démarrage.

## Ce qui a été essayé et ce qui a été retenu

Trois pistes ont été mesurées dans le même banc (`scripts/hair-strands-proof.html`, WebGPU MSAA 4× + `alphaToCoverage`) :

| Piste | Constat mesuré | Décision |
|---|---|---|
| Couverture analytique `kaplama` brute ou non biaisée sur rubans fins (`EddizEge/nobody` `src/kil/kapsama.ts`, MIT) | Sous MSAA 4× `alphaToCoverage`, la quantification sur 4 échantillons augmente le scintillement (`ponytail` trois quarts `14,51 → 16,87`, `long-straight` `9,97 → 13,14`) et ouvre le cuir chevelu (`0,0848 → 0,1016` / `0,4336` en brut) | **Écartée** sous MSAA 4× (utile dans un rastériseur OIT logiciel comme `nobody`, pas avec `alphaToCoverage`) |
| Filtrage du grain aléatoire par mèche (`uv.y`) selon la largeur en pixels | Effet nul sur le brun par défaut (`14,51 → 14,58`, `9,97 → 9,96`, `30,19 → 30,23`) | **Écartée** (`hair-shading.ts` intact) |
| **Emprise directionnelle exacte du pixel `|cx| + |cy|` (`1` à `√2`, `kapsama.ts`, MIT) × `1,7` + rampe stochastique non biaisée (`0,30`)**, hors passe d'ombre (`hair-strand-coverage-v1`) | Réduit le scintillement sur **12 coupes sur 12** en trois quarts (−7 à −21 %) et en gros plan (jusqu'à −13,9 %), bat aussi un plancher isotrope à 2 px sur tous les critères, couverture du cuir chevelu quasi inchangée (+0,001 à +0,006, toujours meilleure que les cartes) | **Retenue** (`apps/web-studio/src/hair-strand-coverage.ts`, `hair-strands.ts`) |

- **Passe d'ombre orthographique intacte** : le plancher reste à `0` lorsque la caméra est orthographique (`perspective = false`), les rubans gardent leur largeur physique exacte dans la carte d'opacité profonde.
- **Modèle versionné** : `HAIR_STRANDS` (`hair-strands-v1`, `minPixels: 1.5`) reste inchangé ; le nouveau modèle `HAIR_STRAND_COVERAGE` (`hair-strand-coverage-v1`) peut être basculé à `0` (`strandCoverageMode.value = 0`) pour retrouver exactement `hair-strands-v1`.

## Mesures de scintillement (différence seconde de luminance, rotation 0,15°/image, 18 images, 900×900)

### 6 coupes Epic (cartes contre `hair-strands-v1` contre `hair-strand-coverage-v1`)

| Coupe | Trois quarts : cartes | Trois quarts : avant (`v1`) | Trois quarts : après (`cov`) | Gros plan : cartes | Gros plan : avant (`v1`) | Gros plan : après (`cov`) |
|---|---:|---:|---:|---:|---:|---:|
| `long-straight` | 12,98 | 10,17 | **8,68** (−14,7 %) | 20,86 | 21,23 | **20,70** (−2,5 %) |
| `bob` | 10,42 | 9,44 | **7,65** (−19,0 %) | 17,77 | 13,81 | **13,74** (−0,5 %) |
| `pixie` | 8,11 | 7,29 | **6,32** (−13,3 %) | 16,39 | 18,00 | **16,80** (−6,7 %) |
| `ponytail` | 14,02 | 14,47 | **12,42** (−14,2 %) | 19,04 | 15,76 | **15,67** (−0,6 %) |
| `waves` | 16,28 | 8,91 | **7,34** (−17,6 %) | 26,17 | 19,02 | **18,93** (−0,5 %) |
| `bun` | 19,38 | 14,88 | **11,75** (−21,0 %) | 27,47 | 25,68 | **25,11** (−2,2 %) |

- En **trois quarts** : **6 coupes sur 6** strictement sous les cartes (`ponytail` passe de 14,47 > 14,02 à 12,42 < 14,02).
- En **gros plan** : **5 coupes sur 6** strictement sous les cartes (`long-straight` passe de 21,23 > 20,86 à 20,70 < 20,86) ; seul `pixie` reste à `16,80` contre `16,39` cartes (+0,41, réduit de 1,20 par rapport à 18,00).

### 6 coupes dessinées `atelier-*` (`hair-strands-v1` contre `hair-strand-coverage-v1`)

| Coupe | Trois quarts : avant → après | Gros plan : avant → après |
|---|---:|---:|
| `atelier-bob-micro` | 8,99 → **7,78** (−13,5 %) | 21,22 → **21,19** (−0,1 %) |
| `atelier-pixie` | 9,74 → **8,57** (−12,0 %) | 25,98 → **24,16** (−7,0 %) |
| `atelier-bixie` | 10,23 → **8,87** (−13,3 %) | 30,26 → **29,16** (−3,6 %) |
| `atelier-ponytail` | 11,66 → **10,06** (−13,7 %) | 10,48 → **9,02** (−13,9 %) |
| `atelier-low-bun` | 5,87 → **5,37** (−8,5 %) | 10,26 → **8,87** (−13,5 %) |
| `atelier-long-layers` | 7,46 → **6,93** (−7,1 %) | 16,06 → **16,01** (−0,3 %) |

## Couverture du cuir chevelu (`PART=coverage`, 700×700, 4× MSAA)

| Coupe / vue | Cartes | Avant (`v1`) | Après (`hair-strand-coverage-v1`) | Recouvrement silhouette |
|---|---:|---:|---:|---:|
| `long-straight` · face | 9,87 % | 8,48 % | **9,11 %** (< cartes) | 0,8288 → 0,8207 |
| `long-straight` · dessus 75° | 8,49 % | 3,18 % | **3,46 %** (< cartes) | 0,8927 → 0,8919 |
| `long-straight` · gros plan | 7,26 % | 4,18 % | **4,20 %** (< cartes) | 0,8417 → 0,8413 |
| `ponytail` · face | 33,32 % | 23,96 % | **24,53 %** (< cartes) | 0,7978 → 0,8010 |
| `ponytail` · dessus 75° | 18,37 % | 5,52 % | **5,82 %** (< cartes) | 0,8805 → 0,8807 |
| `ponytail` · gros plan | 60,60 % | 34,47 % | **34,62 %** (< cartes) | 0,6476 → 0,6489 |

## Coût GPU et budget

- **Budget (`npm run check:performance`)** : **validé** — JS initial `680 618 o` gzip (plafond `800 000 o`), total `1 803 283 o` gzip (plafond `1 940 000 o`), `29` pipelines au démarrage (plafond `42`). `hair-strand-coverage.ts` est dans le chunk différé `hair-strands` (`22,68 Ko` / `9,77 Ko` gzip).
- **Coût GPU 1080p** (blocs alternés `v1` contre `hair-strand-coverage-v1`, mêmes 19/15/22 appels de dessin et même nombre de triangles) : **indicatif** (charge Mac `6,67 → 7,61` pendant le relevé) :
  - `long-straight` trois quarts : `20,6 → 21,4 ms` (+0,8 ms) ; gros plan : `18,6 → 17,8 ms` (−0,8 ms)
  - `atelier-bixie` trois quarts : `16,0 → 15,7 ms` (−0,3 ms) ; gros plan : `17,3 → 18,0 ms` (+0,7 ms)
  - ombre refaite : `17,0 → 17,3 ms` (+0,3 ms)
  - écart moyen sur les 5 séries : `+0,14 ms` (dans le bruit de mesure).

## Contrôles

- **Validé** :
  - `tests/hair-strand-coverage.test.ts` (3/3), `tests/hair-strands.test.ts` (14/14), `tests/hair-antialias.test.ts`, `tests/hair-groom.test.ts` — 115/115 tests verts.
  - `npm run typecheck`, `npm run lint` (0 erreur), `npm run format:check`.
  - `npm run check:performance` (budget JS et pipelines).
  - `PART=page node scripts/hair-strands-drive.mjs` (0 erreur).
  - `PART=drawn node scripts/hair-strands-studio-drive.mjs` (0 erreur, carré court identique `0` après aller-retour).
  - Scintillement sur 12 coupes et couverture sur `long-straight` / `ponytail` (0 erreur).
- **Non exécuté** :
  - Recette complète (`node scripts/recette.mjs --complete`), mobile / téléphone physique, jugement visuel humain, et les trois autres points d'OP-23 (reflets des cartes en mouvement, recul du dos des coupes Epic au salon, export/import de coiffures).
- **Indicatif** :
  - Coût GPU 1080p mesuré sous charge > 4 (à requalifier sous charge < 4 si besoin).

## Retour arrière

1. Supprimer `apps/web-studio/src/hair-strand-coverage.ts` et `tests/hair-strand-coverage.test.ts`.
2. Revenir à la version précédente de `apps/web-studio/src/hair-strands.ts` et `scripts/hair-strands-proof.ts` (ou poser `strandCoverageMode.value = 0` à l'exécution).
