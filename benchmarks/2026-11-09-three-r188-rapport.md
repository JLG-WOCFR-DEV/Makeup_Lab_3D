# three r188dev et fluidité — 9 novembre 2026

Demande : « mets à jour à la dernière version beta de three.js et trouve un moyen d'améliorer qualité et fluidité »,
avec le lien du jalon r188. Travail sur la branche `claude/three-r188` (worktree `.claude/worktrees/three-r188`), créée
depuis `claude/integration-portrait`. Le checkout principal et ses `node_modules` restent en three 0.186.1.

## Version installée

- **Ce qui existe** : r188 n'est pas publié. Le jalon est prévu le 25 novembre, et npm s'arrête à 0.187.0 (30 octobre),
  sans étiquette beta. La « beta » est donc la branche `dev` de three.js, en `REVISION = '188dev'`.
- **Commit retenu** : `8389fc19` (9 novembre, « WebGPUBackend: Fix nested timestamps »).
  - Le dossier `build/` publié sur `dev` datait du 6 novembre. Les fichiers sont donc reconstruits depuis `src/`, avec
    la configuration rollup du dépôt.
  - Ils sont emballés en `three-0.188.0-dev.20261109.8389fc1.tgz` (sha256 `192c326e…58bc5`), dans
    `/Volumes/Dev/Caches/three-dev/`.
  - `scripts/build-three-dev.sh [sha]` refait toute la chaîne.
- **Dépendances** :
  - `apps/web-studio/package.json` pointe vers ce paquet local (`file:`). Pour revenir en arrière, il suffit de
    remettre `"three": "0.186.1"`.
  - Les types viennent de `@types/three` 0.187.0, la dernière publiée. Il n'en existe pas pour 188dev.
  - Ce worktree a ses propres `node_modules`, copiés puis mis à jour. Le lien symbolique vers ceux du checkout
    principal aurait changé three pour toutes les sessions.
- **Compatibilité** :
  - `tsc` passe sans modification de code.
  - Seule dépréciation rencontrée : `TempNode` (« Extend Node instead »). `HairTemporalNode` étend désormais `Node`,
    dont r188 gère lui-même la mise en cache (#34607).
  - Aucune autre erreur ni avertissement de console, sur WebGPU comme sur WebGL2.

## Tests

- **Suite complète sur r188dev** : 102 fichiers et 1 685 tests réussis (`--maxWorkers=2`, charge moyenne autour de 3).
- **Premier passage sous forte charge** : la charge moyenne était de 50 à 60, à cause d'autres sessions. 46 échecs
  sont apparus, tous des dépassements de délai ou des assets ignorés absents du worktree.
  - Une fois `assets-source` relié, et avec `--testTimeout=120000 --hookTimeout=180000` en ligne de commande, toutes
    les assertions passent.
  - Cela vaut aussi pour les 291 tests de bijoux.
  - La configuration n'a pas été modifiée.

## Qualité

- **Méthode** : studio réel sans écran, poses figées (cheveux, bijoux, visage), même cadrage. Pilote :
  `scripts/three-ab-drive.mjs`.
- **Bruit de référence** : deux chargements de r186 diffèrent déjà de 1/255 en moyenne (33 dB). Le tramage et les
  historiques temporels des cheveux ne sont pas déterministes d'un chargement à l'autre.
- **r186 → r188** :
  - Aucun décalage de couleur ni de luminosité : biais moyen de 0,3/255 au plus.
  - Écart local moyen de 3 à 4/255 en WebGPU et de 2,6/255 en WebGL2, surtout sur le modelé de la peau.
  - À l'œil, au grossissement, les rendus sont équivalents.
  - L'occlusion explique une partie de l'écart : sans elle, il tombe à 3/255. C'est cohérent avec la correction
    des silhouettes sombres du GTAO à résolution réduite (#35361), que le studio utilise à 0,5.
- **Conclusion** : aucune dégradation, et aucun gain de qualité visible mesuré. Le gain est le budget d'image libéré,
  voir ci-dessous.

## Fluidité

Trois variantes ont été alternées à chaque passe, une seule page WebGPU ouverte à la fois : r186, r188 sans
préchauffage (`?precompile=0`) et r188 avec préchauffage. Charge moyenne de 4 à 8, médiane des passes mesurées.
`output/three-ab/final.json` contient tous les résultats.

**Temps moyen par image au repos (ms)**

| Fenêtre | Coupe | Niveau | r186 | r188 | Écart |
|---|---|---|---:|---:|---:|
| 1920 × 1080 | Carré | Haut | 7,3 | 6,1 | −16 % |
| 1920 × 1080 | Carré | Bas | 3,4 | 2,9 | −15 % |
| 1920 × 1080 | Ondulations glamour | Haut | 17,2 | 14,2 | −17 % |
| 1920 × 1080 | Ondulations glamour | Bas | 11,1 | 9,1 | −18 % |
| 1440 × 900 Retina | Carré | Haut | 8,9 | 7,6 | −15 % |
| 1440 × 900 Retina | Carré | Bas | 2,6 | 2,3 | −12 % |
| 1440 × 900 Retina | Ondulations glamour | Haut | 22,5 | 18,6 | −17 % |
| 1440 × 900 Retina | Ondulations glamour | Bas | 12,6 | 8,9 | −29 % |

- **Moyenne** : la coupe longue en Haut passe sous 16,7 ms en Full HD (60 images/s), ce qui n'était pas le cas avec r186.
- **p95** : sur la coupe longue en Retina, le p95 n'est pas meilleur (Haut : 27 → 36 ms). Les pics restent rares,
  mais ils ne diminuent pas.
- **Démarrage jusqu'à l'interactivité** (`scripts/three-init-drive.mjs`, profils vierges) :
  - 7,1 s en r186 et 5,2 s en r188, en Full HD, sur quatre essais par version.
  - Avec les options sans vsync du pilote A/B, r186 met 27 à 40 s, contre environ 5 s pour r188. Cette différence de
    conditions n'est pas expliquée.

**À-coups au changement de réglage**

Pour chaque changement : plus longue image en ms, puis total des tâches longues en ms, sur deux passes.

| Changement | r186 | r188 | r188 + préchauffage |
|---|---|---|---|
| Cheveux v13 → v4 | 202–242 / 293–323 | 41–77 / 0–87 | 40–44 / 0 |
| Cheveux v4 → v13 | 76–96 / 79–88 | 41–49 / 0 | 26–47 / 0 |
| Niveau Haut → Bas | 109–114 / 186–196 | 36–53 / 0 | 41–43 / 0 |
| Coupe jamais chargée | 949–1 289 / 1 874–2 143 | 617–777 / 1 327–1 385 | 777–795 / 1 402–1 776 |

- **Gain principal** : il vient de r188 lui-même. Les builds de nœuds sont partagés et les pipelines sont compilés
  en parallèle et de façon asynchrone (#34815, #34816, #35014, #35359).
- **Changements de modèle ou de niveau** : ils ne produisent plus de tâche longue.
- **Première apparition d'une coupe** : elle reste l'à-coup le plus long, entre 0,6 et 0,8 s. La cause est le
  chargement et la préparation de la géométrie (fibres, cuir chevelu, volume), et non les shaders. Le préchauffage
  n'y change rien.

### `pipeline-warmup-v1`

- **Fonctionnement** : `StudioLighting.warmup()` appelle `PassNode.compileAsync()` sur les sept passes de scène.
  - Ces passes sont la pré-passe d'occlusion, la scène, l'occlusion et les quatre historiques des cheveux.
  - Elles sont préparées une demi-seconde après le dernier changement de scène : prêt, coupe, réglage.
  - L'appel attend la fin d'un geste et des aperçus d'éclairage.
  - Un appel pendant une préparation la relance une fois.
- **Effet mesuré** : il supprime les dernières tâches longues des changements de modèle et de niveau (v4 : 87 → 0 ms).
  L'effet reste modeste, puisque r188 seul fait l'essentiel.
- **Rendu** : aucun pixel ne change. L'écart avec la variante sans préchauffage (0,7/255) est inférieur au bruit
  entre deux chargements.
- **Comparaison** : `?precompile=0` désactive le préchauffage.

## Pièges relevés

- **Deux pages WebGPU** : dans Chrome for Testing sans écran, une seconde page WebGPU ouverte en même temps reste
  bloquée au démarrage (`gpu: false`). Le cas a été reproduit avec r186 comme avec r188 : ce n'est pas une régression
  de three. Les pilotes ouvrent désormais une seule page à la fois.
- **Rechargement à chaud** : modifier `studio.ts` pendant une mesure recharge le serveur de dev de la branche et
  fausse les résultats. Une mesure a été jetée pour cette raison.

## Limites et suites

- **Version en développement** : r188dev peut encore changer d'ici sa publication. Il faudra repasser à la version
  npm `0.188.0` publiée, puis relancer la suite et `three-ab-drive`.
- **Qualité** : le gain de budget pourrait servir à monter la qualité, par exemple l'occlusion à pleine résolution en
  Haut. Il faudrait alors un `render-quality-v2` et des comparaisons d'images. Rien de tel n'est fait ici.
- **Autres modèles de cheveux** : un autre travail sur `hair-shading-v13` existe dans le checkout principal (reflets
  continus), distinct du v13 à dégradés de cette branche. Les deux devront être réconciliés avant toute fusion.
