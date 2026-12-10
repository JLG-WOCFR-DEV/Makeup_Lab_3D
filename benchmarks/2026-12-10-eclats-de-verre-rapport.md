# Look « Éclats de verre » (10 décembre 2026)

Étape 5, la dernière, de la reproduction de la vidéo de paillettes Three.js WebGPU. Les étapes précédentes ont livré les paillettes éclairées par la pièce (`glitter-brdf-v3`), le reflet mouillé irisé (`duochrome-gloss-v1`), le halo des éclats (`makeup-fx-halo-v1`) et l'ambiance argent → rose → ambre (`fx-mood-v1`). Ce lot ajoute un look qui les réunit sur le visage, sous forme d'exemple rejouable.

## Contenu

- **Recette** `eclats-de-verre` dans `apps/web-studio/src/data/look-templates.json`. La base vient du seul catalogue principal, comme les looks Euphoria : anticernes clair, blush crème rose posé puis estompé, highlighter champagne, fard beige rosé sur la paupière mobile, mascara noir, baume teinté rose et gloss transparent. Les remplacements par carnation passent par la table `carnations` existante, sans nouvelle entrée.
  - La seule nouvelle zone, `eclats_pochoir`, est un point en miroir au-dessus de la queue du sourcil (u 0,205, v 0,74, rayon 0,028).
  - `templatesVersion` reste `draft-17` : aucune recette existante ne change.
- **Finis de l'Atelier FX**, ajoutés par `scripts/generate-euphoria-examples.ts` :
  - paillettes argent-violet (`paillettes-galaxie`) sur la paupière mobile, le voile de paupière et le coin interne, 2 couches ;
  - `highlighter-glass-irise` sous l'œil et en haut de la pommette, 2 couches. C'est lui qui porte le reflet mouillé ;
  - une constellation dorée au pochoir (`paillettes-festival-or`, `brush-contact-v3` / `brush-stencil-v1`), retournée sur le côté gauche ;
  - 12 strass cristal en paires symétriques : coin interne, sous le centre de l'œil, et un arc du coin externe vers la tempe.
- **Journal** `apps/web-studio/src/assets/style-examples/eclats-de-verre.look.json`, MakeupLook v0.25 : 71 gestes, 1 111 échantillons, 12 produits, 16 calques, 1 758 618 cellules sur 4 000 000, 6 chapitres. Il pèse 146 427 o et n'est téléchargé qu'à l'ouverture de l'exemple.
- **Générateur** : il accepte maintenant les pochoirs (`stencil` dans une étape, retourné sur les chemins miroirs) et `STYLES=id1,id2` pour ne produire que certains exemples. Après régénération complète, les quatre journaux Euphoria restent identiques à l'octet près.
- **Interface** : entrée dans `LOOK_STYLES`, avec le tag « Atelier FX · paillettes et glass irisé », dans `STYLE_EXAMPLES` et dans `STYLE_REFERENCES`.
  - La référence est une **carte d'ambiance sans visage**, `apps/web-studio/src/assets/styles/eclats-de-verre.webp` (864 × 648, 36 158 o). Elle montre le dégradé des trois arrêts de `fx-mood-v1`, du bokeh, un reflet irisé, des paillettes, un arc de strass et la constellation.
  - Elle est dessinée en Canvas 2D dans un Chrome sans écran par `scripts/generate-eclats-card.mjs`, avec une graine fixe. Son alt et son crédit précisent qu'elle n'est ni une photo ni une capture du visage.

## Vérifications

- `tests/eclats-de-verre-style.test.ts` vérifie :
  - les déclarations et les produits de chaque carnation ;
  - les finis attendus : duochrome et paillettes, sans fluorescence ;
  - les quatre gestes au pochoir (deux retournés), dont l'empreinte reste sur la peau sans toucher le sourcil ;
  - les 12 strass hors sourcils et les chapitres ;
  - le dépôt réel dans l'atlas 1024² : constellation des deux côtés (plus de 200 cellules pailletées chacune), glass sous chaque œil (plus de 300 cellules) et paillettes de paupière (plus de 1 000).
- Les comptes de styles passent de 10 à 11 dans `tests/lot41b-euphoria-styles.test.ts` et `tests/novice-help.test.ts`.
- 86 tests passent sur 9 fichiers (styles, Euphoria, aides, parité look-styles / recettes, règles de maquillage, carnations, capacité, défi, clés de stockage). `tsc` : 0 erreur. oxlint et oxfmt passent.
- **Budget** (`check:performance` sur une copie propre, HEAD + ce lot) : JS initial 768 417 / 800 000 o ; JS total 1 939 329 / 1 940 000 o, soit +228 o pour le style et 671 o de marge ; 39 pipelines.
- **Panneau Styles** (navigateur sans écran, canevas masqué, DOM seul) : 11 cartes. La nouvelle affiche son libellé, sa carte 864 × 648 décodée et ses produits.

## Mesure dans le studio

Mode `EXAMPLE=eclats-de-verre` de `scripts/lot30-fx-drive.mjs`. Le pilote ouvre l'exemple par `?example=` et attend le journal complet. Il fige la pose, sans coiffure, et fait un gros plan sur chaque zone du côté droit, la paupière yeux fermés. Il compte ensuite les pixels où la surimpression FX ajoute plus de 24 de luminance (éclats), et la luminance moyenne ajoutée dans une boîte de 160 px.

Sur les trois moteurs, le journal est complet (71 gestes), les 12 strass sont sur la peau affichée, et la surimpression et le halo sont actifs.

| Zone | WebGPU compute | CPU sur WebGPU | WebGL2 |
|---|---|---|---|
| Paupière (yeux fermés) | 237 éclats, +0,61 | 35, +0,20 | 33, +0,20 |
| Sous l'œil (glass) | 1 139, +3,70 | 1 130, +3,68 | 1 119, +3,66 |
| Pommette, face / −30° / +30° | 0 éclat ; +0,90 / +0,55 / +1,68 | identique | identique |
| Constellation au pochoir | 29, +0,04 | 27, +0,11 | 26, +0,11 |

- Avec l'ambiance Ambre, les comptes restent du même ordre (par exemple 224 et 1 127 éclats sur WebGPU) : l'ambiance teinte les éclats sans les éteindre.
- Ajouter le voile de paupière aux paillettes a fait passer la paupière de 41 à 237 éclats sur WebGPU.

## Limites

- **Pommette** : le glass n'y produit aucun éclat sous Ring light, seulement un voile (+0,5 à +1,7 de luminance). Sous l'œil, le même produit renvoie la boîte de lumière (plus de 1 100 éclats). Le reflet dépend de l'angle et de l'ambiance ; la vidéo montre des traînées aussi sur les pommettes.
- **Paillettes de paupière sur les chemins CPU et WebGL2** : environ 7 fois moins d'éclats que sur WebGPU compute. L'écart existe déjà sur « Euphoria · Larmes pailletées » (132 éclats contre 9) : il ne vient pas de ce lot. Cause et correction : `2026-12-10-paillettes-repli-cpu-rapport.md`.
- **Constellation** : ses huit points sont petits (moins d'1 mm sur le visage) et brillent peu en vue de face.
- **Non vérifié** :
  - les règles de couleur sur Neutre, Asha et Zuri, faute de passage de la recette au pilote `look-templates-drive.mjs` ;
  - la ressemblance avec la vidéo ;
  - les téléphones ;
  - le visage rendu : aucune capture du visage n'a été regardée.
- La carte d'ambiance n'a pas été regardée non plus. Seuls sa taille, son décodage (864 × 648) et sa luminance moyenne (56) ont été mesurés.
