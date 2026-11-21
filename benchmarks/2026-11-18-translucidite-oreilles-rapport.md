# Translucidité des oreilles sans facettes — 18 novembre 2026

## Défaut et cause

La capture utilisateur montre des triangles orange/noirs derrière l’oreille en
contre-jour. Le banc isolé reproduit ce défaut sans carte d’ombre : les mêmes
triangles apparaissent dans le masque de translucidité seul.

Le quotient `fwidth(normalWorldGeometry) / fwidth(positionWorld)` calcule une
courbure en espace écran. Ses dérivées changent aux arêtes des triangles et avec
la projection. Le seuil de translucidité amplifie ces discontinuités.

## Correction

`skin-translucency-v2` prépare la courbure sur le maillage neutre, en unités du
monde. Les sommets dupliqués par les coutures UV partagent leurs voisins. Deux
passes de lissage atténuent le bruit de tessellation. La texture Float32 est lue
par indice de sommet dans le vertex shader ; la courbure est interpolée avant
le seuil de translucidité dans le fragment shader.

Aucun attribut de sommet supplémentaire : la peau conserve son budget WebGPU.
La texture appartient au `SkinNodeMaterial`, est préparée une fois avant les
éditions de morphologie et libérée avec le matériau. Les UV, normales, tangentes,
indices et morphs restent intacts. Les coefficients `SKIN_SHADING` v1, pores,
double reflet et duvet restent inchangés. Le même masque est atténué par la
couverture de maquillage et par l’option Peau vivante.

Le look, les champs peints, le format de projet et les préférences restent
inchangés. Aucune écriture dans l’étude de l’utilisateur.

## Vérification

Banc : `scripts/skin-translucency-proof.html`, pilote
`scripts/skin-translucency-drive.mjs`, via le serveur Vite du projet sur 5194.
Les captures sont dans `output/skin-translucency/` (ignoré par git).

Sur l’arrière de l’oreille de MakeupNeutral, même caméra, même lumière et même
zone intérieure de 40 × 210 pixels, hors silhouette :

| Masque | Plus grand saut entre pixels voisins, sur 255 | Sauts supérieurs à 20 |
| --- | ---: | ---: |
| Avant, WebGPU | 80 | 435 |
| Après, WebGPU | 6 | 0 |
| Après, WebGL2 | 6 | 0 |

Les captures couleur confirment la disparition des facettes avec maintien de
la transmission sur les plis fins. Le rendu de l’oreille opposée de Vivian est
également inspecté ; sa silhouette traverse la zone de mesure du témoin Neutre,
donc le seuil numérique de cette zone n’y est pas appliqué.

Reproduction via Portly :

```sh
node scripts/skin-translucency-drive.mjs legacy legacy
# Doit échouer : témoin de l’ancien calcul.
node scripts/skin-translucency-drive.mjs current
node scripts/skin-translucency-drive.mjs webgl webgl
node scripts/skin-translucency-drive.mjs vivian-right 'face=vivian&right'
```

Tests ciblés : `tests/skin-translucency.test.ts` et `tests/skin-detail.test.ts` :
six tests, plan sans transmission, sphère à courbure constante, coutures UV,
échelle monde, indépendance de tessellation, attributs inchangés et libération
de texture. Les textures Epic et le signe de normale natif restent vérifiés.

## Limites

Ce masque reste une approximation de finesse par courbure, pas une mesure
d’épaisseur ni un solveur volumique. Il est attaché au neutre et suit les sommets
sans recalcul pendant les morphs. Les déformations extrêmes ne recalibrent donc
pas l’épaisseur. Aucune performance de rendu à 60 FPS n’est revendiquée.

## Résultat final et limites de recette

- Six tests ciblés réussis après le dernier correctif ; TypeScript et build de
  production réussis (`tmp_0793726a`, sortie 0). Avertissement Vite sur la taille
  des chunks, sans erreur de compilation.
- Le témoin `legacy` a reproduit 435 ruptures et échoué comme attendu ; le
  correctif final (`current`, après conversion explicite des indices TSL en
  entiers signés) passe avec zéro rupture et aucune erreur de shader.
- La première passe WebGL2 a produit ses captures et son rapport sans erreur ;
  le processus pilote a ensuite atteint sa limite Portly pendant la fermeture.
  La répétition supplémentaire a été arrêtée pour réduire la charge après les
  résultats legacy/current. Le rapport WebGL2 correspond à la même formule,
  avant la seule correction de typage explicite de l’indice de texture.
- Le parcours du studio complet a expiré pendant la navigation, sans parvenir
  au contrôle de l’interface. Il n’est pas compté comme réussi. La charge
  système mesurée dépassait 200 ; aucun serveur d’un autre travail n’a été
  arrêté. Les preuves graphiques viennent du banc isolé avec le vrai matériau,
  les vrais GLB et textures Epic.
