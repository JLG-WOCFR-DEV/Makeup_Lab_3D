# Reflet mouillé « glass » (18 décembre 2026)

Point 3 de la comparaison avec la vidéo de cl0ne2k, après les paillettes v4 et l'ambiance v2
(`2026-12-18-paillettes-v4-ambiance-v2-rapport.md`). Sur la vidéo, les pommettes pailletées sont couvertes d'un gel
mouillé. Ce gel renvoie des sources hautes et fines en traînées blanches nettes, avec un liseré lilas. Dans le studio,
le reflet existait déjà (`duochrome-gloss-v1`, sur normale lisse), mais il restait invisible pour trois raisons :

1. Dans l'éclairage de soirée v2, la direction miroir des pommettes ne voyait qu'une salle presque noire. Les
   contre-jours sont derrière la tête, la boîte à lumière est de trois quarts.
2. Le gel pailleté (`paillettes-holo-argent`) n'avait pas de film duochrome, donc pas de reflet de surimpression. Seul
   le reflet de la peau, brisé par les pores, le rendait brillant.
3. Le reflet v1 était coloré par la teinte décalée et une irisation « violet de face ». Sous une ambiance teintée, il
   aurait viré au rose ou au magenta.

## Contenu

- **`fx-mood-v3`** (`apps/web-studio/src/fx-mood.ts`) : mêmes arrêts et même éclairage que v2, plus deux tubes LED
  blancs à 45° de part et d'autre de la caméra (`MOOD_RIG.tubes`, 0,6 × 10 à l'intensité 12, soit environ 2,5° sur 40°).
  La normale d'une pommette regarde à environ 45° de côté : le film mouillé les renvoie vers la caméra en traînées. Ils
  éclairent peu le visage. Identifiant de cache `fx-mood-v3:t`.
- **`duochrome-gloss-v2`** (`packages/paint-engine/src/makeup-fx.ts`, `DUOCHROME_GLOSS_V2`), par défaut dans
  `MakeupFxOverlay`. C'est le même reflet que v1, avec le même poids (Schlick × intensité × gain) :
  - part de la teinte décalée : 0,35 au lieu de 0,6 ;
  - irisation : 0,2 au lieu de 0,35 ;
  - lecture de l'environnement plus nette : rugosité 0,06 au lieu de 0,1.

  `setDuochromeGloss(true | false | 'duochrome-gloss-v1' | 'duochrome-gloss-v2')` reste compatible avec les bancs
  existants (`lot30-fx-drive.mjs`). Les références CPU (`duochromeGlossWeight`, `duochromeGlossColour`) prennent le
  modèle en paramètre, v1 par défaut.
- **« Gel de verre · paillettes holographiques »** (`paillettes-holo-argent`, catalogue FX) : le gel reçoit un film
  duochrome presque incolore (`shiftHue` −25, intensité 0,4, Fresnel 3). La surimpression lui donne donc le reflet net
  en plus des paillettes. Aucun canal ni format ne change : un produit peut déjà porter duochrome et paillettes.
- **Look « Larmes de verre »** : journal régénéré avec le nouveau produit, et image de référence recapturée (ambiance
  Rose).

## Mesures

Le pilote `output/glass/gloss-diff.mjs` (hors dépôt) capture la même image reflet actif puis coupé
(`setDuochromeGloss(false)`). Il compte les pixels éclaircis de plus de 24 en luminance. Avant = `main` (fx-mood-v2,
duochrome-gloss-v1, gel sans film). Après = cette branche. Pose figée, yeux ouverts, 1 200 × 1 200.

| Look · cadrage · ambiance | Avant | Après |
| --- | ---: | ---: |
| Larmes de verre · visage · Ring light | 221 | 852 |
| Larmes de verre · visage · Rose | 7 | 970 |
| Larmes de verre · visage · Bleu nuit | 6 | 943 |
| Larmes de verre · gros plan · Ring light | 2 212 | 9 994 |
| Larmes de verre · gros plan · Rose | 2 028 | 25 826 |
| Larmes de verre · gros plan · Bleu nuit | 2 034 | 25 706 |
| Éclats de verre · visage · Rose | 81 | 151 |
| Éclats de verre · gros plan · Rose | 988 | 1 682 |
| Éclats de verre · gros plan · Ring light | 2 171 | 2 198 |

Sous Ring light, sans ambiance, « Éclats de verre » ne change presque pas. Ses traînées de glass irisé sont fines, et
l'anneau se reflétait déjà.

Planche avant/après : `output/glass/planche-glass.jpg` (non versionnée).

Pièges de banc :
- Forcer les yeux ouverts :
  `setOptions({ ...lab.options, faceMotion: { intensity: 1, eyeSteps: true, lipFinish: true, enabled: false, eyes: 'open' } })`.
  Avec `faceMotion: undefined`, certaines séries se capturent paupières closes, et les paupières pailletées
  s'illuminent.
- Toujours étaler `lab.options`.

## Vérifications

- `tests/duochrome-gloss.test.ts` : v2 garde le poids de v1, avec un reflet plus proche du blanc pour toutes les teintes
  et tous les angles, et une rugosité plus faible. Le gel porte à la fois les paillettes et un film presque incolore.
- `tests/fx-mood.test.ts` passe à v3 : deux tubes blancs, hauts et fins, à 45° de chaque côté.
- `tests/larmes-de-verre-style.test.ts` : le gel porte un duochrome.

## Reste à faire

- Les sources rondes de l'ambiance (`sparks`), une fois reflétées dans le gel et élargies par le halo, donnent parfois
  des taches roses douces sur la pommette gauche.
- Les traînées suivent le relief du creux de l'œil : elles sont plus courbes que sur la vidéo, où la pommette est plus
  pleine.
- Point 4 : cheveux à mèches.
