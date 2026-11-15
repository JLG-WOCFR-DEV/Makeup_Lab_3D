# Champs GPU identiques entre three r186 et r188dev — 10 novembre 2026

Préalable du lot R0 de `PLAN_AMELIORATION_2026-11-10.md`. Il fallait prouver que
le passage de three 0.186.1 à r188dev ne change aucun bit des champs de
peinture GPU, qui font autorité.

## Méthode

Banc `scripts/gpu-field-fingerprint.html` / `.ts`, copié à l’identique dans le
worktree `claude/three-r188`. Les deux copies sont servies via `@fs` par le
serveur Portly de chaque ligne : `studio` sur 5194, en r186, et
`studio-three-r188` sur 3021, en r188dev `8389fc1` avec le correctif
`1e1a7f6`. Le banc a tourné dans Chrome for Testing 156 sans écran, sur WebGPU
Apple, une page à la fois.

- **Code du solveur** : identique entre les deux lignes, sauf le correctif de
  dispatch. `git diff 6b2d403 claude/three-r188 -- packages` est vide, et
  `gpu-paint.ts` / `gpu-pickup.ts` ne diffèrent que par ce correctif.
- **Gestes** : synthétiques, repris des bancs de qualification existants.
  Aucune étude personnelle, aucun accès IndexedDB.
- **Empreintes** : SHA-256 des trois tampons relus par `GPUPaintAtlas.checkpoint()`
  (scalaire, matière et réserves de l’estompeur), ainsi que du WGSL de chaque
  noyau (`getForCompute().computeShader`).

## Résultat

| Cas | Cellules | Scalaire | Matière | Réserves |
| --- | ---: | :---: | :---: | :---: |
| Prélèvement 128², rejeu initial (dépôts historiques et matière) | 1 344 | = | = | = |
| + prélèvement et redépôt des trois produits | 1 344 | = | = | = |
| + cent transferts | 1 344 | = | = | = |
| Atlas adaptatif v0.7, 18 calques, séchage jusqu’au tick 160 | 19 032 | = | = | = |
| Même étude, étalement autonome actif | 19 032 | = | = | = |
| Prélèvement 1024², 27 empreintes de trois rayons | 87 296 | = | = | = |

« = » signifie que les hashes SHA-256 sont égaux, donc les tampons identiques
au bit près.

- **Le WGSL n’est pas identique.** Les 39 noyaux relevés (13 par atlas) diffèrent
  tous, sur 13 082 lignes en tout. Le noyau de dépôt passe par exemple de 233 à
  215 lignes. Ce sont des différences de génération de code, sans conséquence
  sur les résultats :
  - les tampons sont renommés (`NodeBuffer_1013` devient `nodeUniform1`) ;
  - les variables privées sont regroupées et retypées ;
  - la ligne d’en-tête donne la révision de three.
- **Conséquence** : le critère « WGSL identique » du lot T1 n’est pas tenable
  d’une révision de three à l’autre. Le critère retenu est l’égalité au bit
  près des champs sur ces gestes, qui tient.

Résultats bruts, avec le WGSL complet : `output/gpu-field-fingerprint/fp-r186.json`
et `fp-r188.json` (fichiers ignorés par git).

## Limites

- **Couverture** : seuls les noyaux de peinture, d’estompeur, de séchage et
  d’étalement sont couverts. Le rendu (composition sur la peau, cheveux,
  occlusion) peut différer de quelques /255. Le rapport r188 du 9 novembre le
  mesure : de 3 à 4/255 en moyenne, l’occlusion en partie.
- **Plateforme** : une seule machine (GPU Apple, Metal). L’égalité dépend aussi
  du compilateur de shaders du pilote ; elle n’est pas garantie sur une autre
  plateforme.
- **Gestes** : ce sont des gestes synthétiques en nombre fini, pas une preuve
  pour toute entrée. Les bancs GPU contre CPU (`pickup-qualification`,
  `density-qualification`, `history-proof`, `layer-allocation-drive`) passent
  aussi sur r188dev (voir `benchmarks/2026-11-10-three-r188-dispatch-rapport.md`
  dans le worktree).
- **Charge** : la machine était à une charge d’environ 10 pendant les mesures,
  ce qui n’influe pas sur des bits mais exclut toute mesure de temps.
