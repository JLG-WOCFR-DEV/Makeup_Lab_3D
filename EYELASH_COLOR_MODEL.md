# Couleur des cils — 4 novembre 2026

`eyelash-color-v1` ajoute une couleur de base par rangée, indépendante du style et des quatre proportions. Dans **Le rendu → Cils → Cils du haut / Cils du bas**, « Couleur » propose Couleur native, Noir, Brun, Châtain, Roux, Blond, Bleu, Prune et Autre couleur. « Nuance » permet d’ajuster toute teinte choisie avec le sélecteur DialKit ou sa valeur hexadécimale.

## État et matériau

- `upper.color` et `lower.color` valent `native` ou un hex sRGB opaque `#rrggbb`. Leur absence et une valeur invalide retrouvent `native`. Les couleurs sont mémorisées sous la clé existante `makeup-lab.eyelashes.v1`, hors MakeupLook et `.makeup`. La lecture des anciennes préférences n’écrit rien.
- Les couleurs sRGB sont converties en linéaire par `THREE.Color`. Le matériau lit une seule étiquette `lashRow` constante dans chaque tube, dérivée des guides anatomiques existants. Cet attribut est ajouté seulement aux cils, jamais à la peau qui occupe déjà ses huit tampons WebGPU.
- Un uniforme vec4 par rangée contient RGB linéaire et le choix natif/teinté. Les uniformes appartiennent au maillage via WeakMap ; aucune couleur globale n’est partagée entre studios. En mode teinté, l’albédo vaut couleur × `(0,8 + 0,2 × luminance_native)`. Ce détail reste issu de la texture Epic ; aucun lobe lumineux ou émission n’est ajouté. Le mode natif restitue directement cette texture par un mélange de poids nul.
- Le mélange est fait **sous le mascara**, avant la composition GPU ou les textures de composition CPU. La couverture, la couleur et la matière réellement déposées continuent de masquer ou mélanger cette base. Le choix de rendu ne recolore pas le produit enregistré.
- Une modification de couleur actualise seulement les uniformes : `eyelashGeometryKey()` exclut les couleurs, alors que la clé des options complètes les conserve. Ni tube, ni morphologie, ni coiffage ne sont reconstruits. Les reconstructions de style conservent les couleurs.

Le picker DialKit peut émettre Hex, OKLCH ou Display P3. La nuance est convertie localement dans un canvas 1 × 1 vers sRGB opaque avant mémorisation. Son contrôle d’opacité est masqué ; une saisie transparente est refusée. Le retour « Couleur native » et les resets de proportions ont des rôles distincts : les resets conservent les deux couleurs.

Les teintes sont des choix artistiques, sans calibration de pigment ou de teinture. La classification haut/bas conserve celle des guides existants. Les comparaisons historiques en cartes restent natives.

Qualification : `tests/eyelash-color.test.ts`, `scripts/eyelash-curl-proof.tsx?colors`, pilotes `eyelash-color-drive.mjs` / `eyelash-color-ui-drive.mjs` et `benchmarks/2026-11-04-couleurs-cils-rapport.md`.

## Intensité indépendante — version 2, 5 novembre 2026

`eyelash-color-v2` ajoute `upper.colorIntensity` et `lower.colorIntensity`. Chaque groupe DialKit propose « Intensité de la couleur · % », de 0 à 100 %, par pas de 5 %. Zéro retrouve l’albédo natif, 100 % retrouve exactement la couleur v1 ; les valeurs intermédiaires mélangent les deux albédos dans l’espace linéaire. Ce réglage agit sur la couleur de base, avant le mascara, et ne change pas la transparence des cils.

L’intensité est conservée même quand Couleur native est sélectionnée ; le choix natif force alors un poids nul. La nuance choisie reste mémorisée quand l’intensité vaut zéro. Les anciennes préférences sans intensité se lisent à 100 % sans réécriture ; les valeurs non finies retrouvent 100 %, les autres sont bornées à [0, 1]. Même clé de préférence et mêmes séparations rendu/look/projet.

Le quatrième canal de chaque uniforme contient désormais ce poids continu. Les RGB, les coefficients de détail v1, les UV, les attributs et la géométrie ne changent pas. `eyelashGeometryKey()` exclut aussi les intensités. Le changement de style ou de couleur et les resets de proportions les conservent. `EYELASH_COLOR_V1` garde les constantes historiques. Qualification : `benchmarks/2026-11-05-intensite-cils-rapport.md`, pilotes avec l’option `--intensity`.
