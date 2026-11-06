# Iris bleus plus naturels — 2 novembre 2026

Suite au retour visuel de l’utilisateur : malgré la correction spéculaire `eye-shading-v2`, le bleu paraissait encore trop clair, particulièrement sous une ambiance sombre.

## Modification

`eye-color-v2` change uniquement l’albédo moyen du préréglage Bleu : **`#6a8fb3` → `#4c6576`**, bleu plus profond et légèrement grisé. Sa luminance linéaire Rec. 709 passe de **0,259638 à 0,121519**, soit **46,8 %** de l’ancienne valeur. C’est un choix de rendu, pas une couleur mesurée sur un œil réel.

La texture Epic conserve ses fibres et sa pupille par la même normalisation de luminance. Les limites radiales et le limbe restent identiques, ainsi que Gris, Vert, Noisette, Marron et Texture Epic. `EYE_COLOR_V1` et `EYE_COLORS_V1` conservent les valeurs historiques ; le second argument facultatif de `setEyeColor()` permet la comparaison dans le harness, sans nouveau contrôle utilisateur.

La cornée `eye-shading-v2`, ses reflets, la ring light à +0,6 IL et les autres éclairages ne changent pas. Il n’y a aucun assombrissement conditionné par le nom de l’ambiance : le nouvel albédo est éclairé normalement par le moteur PBR. La préférence existante `makeup-lab.eye-color.v1` reste valide car elle ne stocke qu’un identifiant de couleur. Ni look, ni projet, ni solveur modifié.

## Comparaison visuelle

`scripts/iris-color-proof.html` charge une étude jetable, sans accéder à IndexedDB ni aux préférences enregistrées. Pour chaque paire, seul l’albédo bleu change ; caméra, visage, cornée, exposition et éclairage sont fixes. MakeupNeutral sans coiffure, vue rapprochée 800 × 800.

Quatre ambiances : Soirée tamisée, Rembrandt, Ring light et Studio doux. Les captures sont dans `output/iris-2026-11-02/` (ignoré par git), dont `webgpu-comparison.png` et `webgpu-evening-comparison.png`. Les captures montrent une réduction du bleu clair uniforme ; le détail de l’iris et les reflets localisés de la cornée restent visibles.

Mesure WebGPU : luminance après décodage sRGB des captures, moyenne d’une zone de 5 × 5 pixels projetée depuis UV (0,57 ; 0,5) sur chaque œil. Il s’agit de deux échantillons comparatifs, pas d’une moyenne de tout l’iris, ni d’une valeur IRE. Les rapports diffèrent de l’albédo brut à cause de l’éclairage, des reflets et du tone mapping.

| Ambiance | Iris 1 avant → après | Iris 2 avant → après |
|---|---:|---:|
| Soirée tamisée | 0,10615 → 0,04578 | 0,04093 → 0,01323 |
| Rembrandt | 0,10487 → 0,03709 | 0,08895 → 0,03173 |
| Ring light | 0,26130 → 0,10319 | 0,17513 → 0,06821 |
| Studio doux | 0,25218 → 0,11871 | 0,15918 → 0,06139 |

Les deux échantillons deviennent exactement noirs lorsque la clé et l’environnement sont éteints. Le look exporté est identique avant/après le parcours.

## Vérifications

- Build TypeScript + Vite réussi ; **13/13 tests ciblés** (`eye-color`, `eye-shading`, `lighting`). La suite complète n’a pas été relancée pour ce changement de teinte.
- WebGPU et WebGL2 réels (Chromium 156) : quatre paires par moteur, extinction complète, look inchangé, aucune erreur GPU/console capturée. Résultat visuel concordant ; les deux iris donnent zéro sans lumière dans les deux moteurs. Mesures brutes conservées dans `2026-11-02-iris-naturels-mesures.json`.
- Les premiers essais ont rencontré des erreurs transitoires liées aux modifications des cheveux menées dans le même dossier. Les contrôles ci-dessus ont été relancés après stabilisation de ces modules ; aucun changement apporté à leur implémentation par ce lot.
- Limites anatomiques inchangées : occlusion des paupières approchée, pas de pupille adaptative ni de calibration radiométrique. Le changement ne prétend pas reproduire le shader Epic.

Reproduction avec le serveur Portly du studio :

```text
http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/iris-color-proof.html
http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/iris-color-proof.html?backend=webgl
```

Pour conserver les captures : lancer `scripts/capture-sink.mjs` via Portly, puis ajouter `sink=<port>&tag=<nom>`. Aucune sauvegarde de l’étude courante, aucun commit ni push.
