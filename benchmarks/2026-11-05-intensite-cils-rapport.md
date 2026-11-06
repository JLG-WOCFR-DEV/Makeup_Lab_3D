# Intensité de la couleur des cils — 5 novembre 2026

## Réglage

Dans **Le rendu → Cils → Cils du haut / Cils du bas**, chaque groupe propose **Intensité de la couleur · %**, de 0 à 100 %, par pas de 5 %. Zéro retrouve le natif en gardant la nuance en mémoire ; 100 % retrouve la teinte choisie comme en version 1. Les deux rangées sont indépendantes.

`eyelash-color-v2` conserve les coefficients v1 et remplace le choix binaire natif/teinte par un poids continu, en espace linéaire. Le mélange reste sous le film de mascara et ne change pas l’opacité des cils. Les uniformes existants suffisent : aucun attribut de peau ni reconstruction de géométrie n’est ajouté.

Les préférences gardent leur clé historique et portent `upper.colorIntensity` / `lower.colorIntensity`. Une intensité absente ou non finie vaut 1 ; les valeurs finies sont bornées entre 0 et 1. La lecture ne réécrit pas les préférences anciennes. Style, nuance et resets de proportions conservent les deux intensités. Le look, ses champs et les projets restent indépendants de ce réglage de rendu.

## Vérifications

- 36 tests ciblés réussis dans quatre fichiers : bornage, migration, persistance, indépendance des uniformes, même clé géométrique et même objet géométrique après un changement d’intensité ; styles et proportions sur les neuf visages, dont 54 empreintes historiques identiques.
- TypeScript et build de production réussis. React Doctor local : zéro erreur, 14 avertissements sur l’ensemble du studio ; aucun envoi au service de score.
- La preuve `scripts/eyelash-curl-proof.tsx?intensity` compare 0 / 50 / 100 %, une combinaison 35 % en haut et 75 % en bas, puis un retour à zéro. Elle poursuit les contrôles de mascara, champs, historique, archive, changement de style et morphologie.
- Les pilotes headless existants sont réutilisés avec `--intensity`, sur une origine isolée et sans IndexedDB. Les artefacts se trouvent dans `output/eyelash-intensity/` ; les résultats définitifs sont consignés dans `2026-11-05-intensite-cils-mesures.json`.

Les trois parcours passent : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2. Le réglage conserve les mêmes objets géométriques ; à 0 %, le PNG retrouve exactement celui du natif sur les trois parcours. Dépôt de mascara, champs, historique, archive, retour des styles et de la morphologie sont validés sans erreur.

Dans l’interface, 25 % en haut et 75 % en bas sont conservés après choix d’une nuance libre, changement de style, reset des proportions et rechargement. Les deux sliders mesurent au moins 44 px de haut ; aucun geste de maquillage n’est ajouté par les réglages.

Le réglage est un mélange artistique d’albédos, sans calibration de concentration d’un pigment ou de teinture réelle.
