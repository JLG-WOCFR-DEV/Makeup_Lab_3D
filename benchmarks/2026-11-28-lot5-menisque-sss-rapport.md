# Lot 5.2 — Ménisque lacrymal (`tear-meniscus-v1`) et diffusion selon la courbure (`skin-sss-v2`) — 28 novembre 2026

Demande : terminer le lot 5, sujet 3. Nouveaux modèles versionnés ; sans l'option, ancien rendu conservé.

## `tear-meniscus-v1`

- Le film lacrymal n'est pas uniforme : il forme un ménisque concave sur le bord de la paupière inférieure et un petit lac au coin interne, et il est très fin sous la paupière supérieure. La bande humide d'`eye-surround-v1` avait un reflet constant (0,45).
- Le nouveau modèle pondère ce reflet par sommet (`meniscusWeights`) : 1,55 en bas, 0,45 en haut, +50 % près du coin interne (22 % de la largeur de l'œil). Film plus lisse (rugosité 0,035, vernis 0,02). Le poids est calculé dans le repère de l'avatar, par œil, comme l'occlusion de la coque.
- **Matériau distinct**, construit au premier usage (`setTearModel`). Sans l'option, le matériau `eye-surround-v1` reste celui affiché, objet compris. L'attribut `tearMeniscus` n'appartient qu'à la bande humide, jamais à la peau (limite de 8 tampons de sommets intacte). Les deux matériaux sont libérés avec l'avatar (`disposeTearLine`).
- DialKit « Yeux · Ménisque lacrymal », préférence `makeup-lab.tear-meniscus.v1`, **désactivé par défaut**, hors look et projet.

## `skin-sss-v2`

- La diffusion de `skin-shading-v1` a une largeur fixe. La lumière diffusée sous la peau parcourt quelques millimètres : l'effet est plus visible là où la surface tourne vite (ailes du nez, lèvres, paupières, menton, oreilles) que sur une joue plate. C'est l'idée de la diffusion pré-intégrée de Penner, sans table.
- La courbure au repos de `skin-translucency-v2` (texture déjà présente, aucune texture ni attribut ajouté) donne un poids 0–1 (courbure 0,25 → 2,2). Il élargit l'enveloppe par canal (×0,8 sur peau plate, jusqu'à ×1,6 / 1,1 / 0,7 en R/G/B) et ajoute 0,35 / 0,25 / 0,12 d'adoucissement des normales vers la géométrie lisse.
- La lumière reste du côté éclairé du terminateur géométrique, comme en v1 : pas de ligne dure avec les ombres. Les constantes `SKIN_SHADING` sont inchangées.
- **Sans l'option, le code de v1 est construit tel quel** : `skinSubsurfaceNode` vaut `null` et le modèle d'éclairage suit l'ancienne branche.
- DialKit « Peau · Diffusion selon la courbure », préférence `makeup-lab.skin-sss.v1`, **désactivé par défaut**, hors look et projet.

## Vérifié

- `tests/eye-skin-models.test.ts` (3 cas) : poids du ménisque (bas, haut, coin interne, deux yeux), matériau distinct et retour à l'objet d'origine, nœud SSS créé à la demande et retiré au retour. `eye-surround`, `skin-translucency` et `storage-keys` au vert.
- `perf-made-up-pixels.mjs`, soft glam, bundle figé de référence `deb620d` contre ce lot (plancher 0) :
  - options absentes : **0/255** de face et sur les yeux ;
  - ménisque : de face 679 pixels changent (max 58/255), vue Yeux 3 752 pixels (max 64/255). Le bord de la paupière inférieure et le coin interne brillent davantage (`output/lot5-eyes-skin/menisque-yeux.png`) ;
  - SSS v2 : de face 88 740 pixels (max 6/255), vue Yeux 132 141 pixels (max 6/255). Changement doux et étendu, attendu pour une diffusion (`sss-v1-face.png` / `sss-v2-face.png`).
- Charge du Mac : 19 à 20.

## Laissé ouvert

- Qualifié sur WebGPU seulement (moteur par défaut du pilote de pixels) : ni CPU sur WebGPU, ni WebGL2 n'ont été rejoués avec les options actives. Le chemin sans option est inchangé sur tous les moteurs (même code construit).
- Constantes choisies à l'œil, sans mesure. La hauteur réelle du ménisque n'est pas modélisée en géométrie : seul le reflet de la bande Epic change.
- Le SSS reste une approximation locale : pas de diffusion en espace écran ni de transmission à travers les narines.
