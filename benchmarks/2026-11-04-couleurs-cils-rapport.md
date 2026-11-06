# Couleur indépendante des cils du haut et du bas — 4 novembre 2026

## Résultat

Chaque groupe de cils possède « Couleur » (natif, sept teintes et Autre couleur), puis « Nuance » quand une couleur est choisie. Les couleurs se règlent séparément, se mémorisent et sont conservées lors d’un changement de style ou d’une réinitialisation des proportions. Le mascara continue d’être composé au-dessus de cette couleur de base.

`eyelash-color-v1` et son matériau sont décrits dans `EYELASH_COLOR_MODEL.md`. La couleur seule change deux uniformes et conserve les mêmes tubes et le même coiffage. Le projet, les champs de peinture et les sources Epic sont préservés. La lecture des anciennes préférences retrouve le natif sans les réécrire.

## Qualification

- 63 tests ciblés réussis, dont trois nouveaux : migration/persistance/validation, uniformes indépendants et conversion sRGB, conservation de l’objet géométrique pendant la couleur puis maintien des teintes après reconstruction de style. Les 60 tests précédents passent, dont les 54 signatures géométriques v3 sur neuf visages.
- TypeScript et build de production réussis via Portly. React Doctor local : zéro erreur, 14 avertissements globaux, aucune nouvelle alerte sur le code de couleur. Pas d’appel à son API de score.
- Preuve figée `eyelash-curl-proof.tsx?colors`, exécutée avec Chrome for Testing sans écran via `eyelash-color-drive.mjs`. Les trois parcours passent : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2. Aucun message d’erreur GPU, de contacts ou JavaScript.
- Cinq états comparés avant peinture : natif, bleu seulement en haut, roux seulement en bas, bicolore, retour natif. Les cinq états gardent exactement les mêmes objets géométriques. Le retour natif retrouve la même image PNG à l’octet près, sur chacun des trois parcours.
- Une étude synthétique avec mascara est peinte au pointeur. Les retours de style et de morphologie, l’annulation/rétablissement et l’archive retrouvent les champs et positions exacts. Le banc n’accède pas à IndexedDB et ne visite pas le studio principal.
- Le pilote `eyelash-color-ui-drive.mjs` manipule les vrais contrôles DialKit : Bleu en haut puis Roux en bas, édition hex, roue de couleur au clavier en OKLCH, conversion vers sRGB, reset de proportions, rechargement et retour du haut au natif en gardant le bas roux. Tous passent, sans ajout de geste. Inputs et boutons de nuance mesurés à au moins 44 px de haut ; boutons de couleur de 44 × 44 px. Le contrôle d’opacité du picker est masqué, car le réglage décrit un albédo opaque.

Captures et journaux : `output/eyelash-color/`. Mesures consolidées : `2026-11-04-couleurs-cils-mesures.json`. Les couleurs restent artistiques ; cette qualification n’établit pas une calibration de teinture ou de mascara réel.
