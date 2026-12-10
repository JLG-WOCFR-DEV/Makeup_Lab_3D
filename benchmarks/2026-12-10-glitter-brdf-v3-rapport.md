# glitter-brdf-v3 — paillettes éclairées par l'environnement (10 décembre 2026)

Demande de l'utilisateur : reproduire le rendu d'une vidéo de maquillage pailleté en Three.js WebGPU (semis dense de
paillettes allumées sous tous les angles, quelques reflets irisés). Étape 1 du plan proposé : l'éclairage des
paillettes. Le gloss irisé, le halo (bloom) et le curseur d'ambiance restent à faire.

## Diagnostic

`glitter-brdf-v2` (lot 30) n'éclaire chaque paillette que par la lumière clé, avec un lobe GGX très serré
(α 0,025, gain 0,03) réglé pour le scintillement. Deux conséquences mesurées :

- en gros plan, 6 paillettes allumées dans la joue pailletée du pilote ;
- en vue de face, la paillette (0,35 mm) couvre à peu près un pixel et v2 fond vers un lobe moyen dès
  0,7 cellule par pixel : 1 pixel de reflet sur 13 158 dans la boîte de la joue, autrement dit plus aucun éclat.

## Modèle

`GLITTER_BRDF_V3` (`packages/paint-engine/src/makeup-fx.ts`), shader `glitterV3()` (`makeup-fx-overlay.ts`).

- Mêmes paillettes que v2 : cellules de Voronoï, hachages, présence, micro-normales, rayon, et le même lobe de la
  lumière clé pour une paillette résolue (référence CPU `glitterResponseV3().key` = `glitterResponse()` au bit près).
- Reflet miroir de l'environnement : radiance de `scene.environment` (PMREM, rugosité 0,06, comme les cheveux v10)
  dans la direction miroir du regard sur la facette, × réflectance 0,7, éteint quand cette direction passe sous la
  peau. Sans environnement, seul le lobe de la clé reste.
- Irisation : couleur `1 + a·cos(2π(teinte + décalages))`, teinte tirée par paillette qui tourne avec l'angle de vue
  (2,5 tours par unité de cos), amplitude `a` tirée entre 0 et 0,45 ; moyenne 1 sur les trois canaux.
- Niveaux de détail au lieu du lobe moyen : quand une cellule devient plus petite qu'un pixel, les cellules sont
  regroupées par 2^niveau (environ une cellule par pixel, `lodTarget`) ; chaque paillette représente alors celles de
  sa cellule avec la même énergie moyenne (même densité, même rayon relatif). Fondu linéaire entre deux niveaux.

Rendu seulement : les produits déclarent toujours leurs paillettes en `glitter-brdf-v2` (répartition, densité,
taille) ; ni format de look, ni catalogue, ni champs, ni composition CPU/GPU ne changent. La surimpression FX
n'existe toujours que si l'étude porte un fini FX : les autres looks restent identiques. v3 est le modèle par défaut
de `MakeupFxOverlay` ; `setGlitterModel('glitter-brdf-v2')` rétablit v2 pour les bancs.

## Mesures

Pilote `scripts/lot30-fx-drive.mjs` (serveur de développement Portly sur 5194, Chrome sans écran), joue gauche
couverte de « Paillettes · galaxie », même session pour v2 et v3. Paillettes comptées par cellule de Voronoï,
reflets = pixels où la surimpression ajoute plus de 24 (francs) ou 8 (légers) en luminance.

Gros plan (≈ 0,04 mm par pixel), ambiance Ring light :

| Moteur | v2 allumées 0° / 5° | v2 changées | v3 allumées 0° / 5° | v3 changées | v3 variation d'éclat |
|---|---|---|---|---|---|
| WebGPU | 6 / 7 | 56 % | 210 / 187 | 37 % | 0,53 |
| CPU sur WebGPU | 11 / 16 | 71 % | 245 / 210 | 64 % | 0,82 |
| WebGL2 | 11 / 17 | 73 % | 243 / 210 | 64 % | 0,81 |

Même caméra : 0 paillette changée, 0 variation (rendu déterministe), sur les trois moteurs.

Vue de face (cadrage de la vidéo), pixels de reflet francs / légers dans la boîte de la joue (13 158 pixels), WebGPU :

| Ambiance | v2 | v3 |
|---|---|---|
| Ring light | 1 / 4 | 24 / 118 |
| Studio doux | 0 / 0 | 80 / 182 |
| Neutre | 0 / 0 | 216 / 384 |
| Papillon | 0 / 0 | 8 / 11 |

CPU sur WebGPU et WebGL2, Ring light : 0 / 0 en v2, 11 / 93 et 11 / 89 en v3.

Le nombre de paillettes allumées dépend de la part claire de l'environnement : sous Papillon, peu de directions
miroir tombent sur une source. Un premier essai sans niveaux de détail (fondu vers le lobe moyen entre 2 et 4
cellules par pixel) ne donnait que 10 pixels francs de face sous Ring light.

Référence CPU (`tests/glitter-brdf-v3.test.ts`, studio synthétique de trois boîtes à lumière de 25°, 160 000
cellules) : 163 paillettes allumées en v2, 28 769 en v3 ; 20 % des paillettes allumées en v3 changent d'état pour 5°
de rotation (96 % en v2). Les grandes sources donnent un semis plus stable que le lobe étroit de la clé.

Pilote complet sur les trois moteurs (Club UV, strass, annuler compris) : réussi, aucune erreur de page.
`check:performance` sur HEAD + v3 : JS initial gzip 767 913 / 800 000 o (+56), total 1 935 646 / 1 940 000 o
(+631), 39 pipelines utiles. Aucun essai sur téléphone ; aucune capture du visage regardée, mesures chiffrées seulement.

## Limites

- Les paillettes ne reçoivent ni ombre portée ni occlusion : une paillette dans l'ombre du nez reflète encore
  l'environnement.
- Au-delà d'une cellule par pixel, une paillette affichée représente plusieurs paillettes réelles : le semis est plus
  contrasté qu'une somme physique de petites paillettes, choix voulu pour garder des éclats.
- Le fondu entre deux niveaux de détail mêle deux semis pendant un zoom.
- Modifier une constante de `GLITTER_BRDF_V3` exige un nouveau modèle versionné.
