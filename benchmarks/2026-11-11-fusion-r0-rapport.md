# Fusion R0 des deux lignes — 11 novembre 2026

Lot R0 de `PLAN_AMELIORATION_2026-11-10.md`. La décision de l’utilisateur
(11 novembre) est que les **reflets continus de la ligne principale gardent
`hair-shading-v13`**.

- **Branche** : `claude/integration-r0`, dans le worktree
  `.claude/worktrees/integration-r0`. Elle part de `e820e72` (tête commitée de
  `codex/trousse-pinceaux-3d`) et fusionne `claude/three-r188` (`1e1a7f6`).
- **Branches d’origine** : aucune n’a été réécrite.
- **Travail non commité du checkout principal** : il n’est **pas** inclus
  (étagère, pinceau illimité, largeurs de panneau, survol, qualification de
  performance, plan). Il devra être commité par ses auteurs, puis fusionné à
  son tour.

## Ce que la fusion réunit

| Ligne principale (`e820e72`) | Ligne portrait / r188 (`1e1a7f6`) |
| --- | --- |
| `hair-shading-v13` : reflets continus (`hair-flow-v1`) et couleur réglable (`hair-color-v1`) | `face-motion-v2` et `face-smile-v1` (sourire à la demande) |
| `hair-shading-v14` : ombres lisses, frisottis éclaircis | `render-quality-v1` : niveaux Haut, Moyen et Bas, et définition |
| `hair-shading-v15` : lisière naturelle (`hair-baby-hairs-v1`) | `guided-cards-v1` : Longues ondulations glamour et Longues boucles |
| Ambiance Contre-jour | Teintes Blond ombré et Roux cuivré (`hair-tint-gradient-v1`) |
| | three r188dev `8389fc1`, `pipeline-warmup-v1`, correctif de dispatch |

Douze fichiers étaient modifiés des deux côtés, dont dix en conflit. Ils sont
résolus à la main.

## Renumérotation : le dégradé devient `hair-shading-v16`

- **Pourquoi un nouveau numéro** : sur la branche portrait, le dégradé formait
  un premier « v13 » égal à v12 plus `hair-tint-gradient-v1`. La couleur
  `hair-color-v1` de la ligne principale remplace l’absorption sur laquelle ce
  dégradé agissait. Renommer simplement ce v13 en « v16 = v12 + dégradé » aurait
  aussi activé v13 à v15 à travers `from()`, sans leur couleur. Il fallait donc
  un nouveau modèle.
- **Définition** : **`hair-shading-v16` = v15 + `hair-tint-gradient-v1`**.
  - Les constantes du dégradé (pointe, variation par carte, absorption
    complémentaire) sont reprises **à l’identique**, en unités pbrt.
  - La racine suit la couleur `hair-color-v1`, curseurs compris. La pointe suit
    la concentration du dégradé, le long du canal A de l’atlas Tangent.
- **Préréglages Blender** des deux teintes : conversion exacte de leurs
  `HAIR_TINTS_V10`, avec les rapports Blender/pbrt de 1,207 pour l’eumélanine et
  1,833 pour la phéomélanine. Ce sont les mêmes rapports que pour blond et noir.
  - Blond ombré : mélanine 0,191, rousseur 0,413.
  - Roux cuivré : mélanine 0,41, rousseur 0,981.

  Un test vérifie l’écart d’absorption, inférieur à 3 % par canal.
- **Sélection** : `gradientOn` choisit l’absorption par `select`, sans nouveau
  matériau. Toute autre teinte garde exactement l’expression de v15. En v13–v15,
  les deux nouvelles teintes rendent la couleur de leurs racines.
- **Préférence** : `makeup-lab.hair-shading.v12`. Un v15 mémorisé sous v11, un
  v14 sous v10, un v13 sous v9 et un v12 sous v8 adoptent v16. Les choix
  explicites et les anciennes clés sont conservés.
- **Autres effets de la fusion** :
  - `render-quality-v1`, qui n’avait jamais été publié sur la ligne principale,
    vise v16 à ses trois niveaux, au lieu du « v13 » de la branche.
  - Les replis sans option (`studio.ts`, `avatar-surface.ts`, `RenderDials`,
    instantané initial) restent à v12, comme sur la ligne principale, pour les
    anciens bancs.
  - Les sourcils gardent les six teintes historiques (`HAIR_TINTS_V1`).
  - `AvatarHair` reçoit l’atlas de direction (`tangentAtlas`) puis le rendu
    guidé (`rendering`).
  - L’ombre profonde combine le retrait des frisottis (v14) et le poids des
    exemplaires de cartes (`guided-cards-v1`).

## Preuves (three r188dev, Chrome for Testing 156 sans écran, GPU Apple)

| Contrôle | Résultat |
| --- | --- |
| `tsc --noEmit` | Réussi |
| Banc `hair-realism-proof?probe=v15,v16`, Longues lisses, vue ¾, WebGPU compute, **Brun** | **0 pixel différent** entre v15 et v16 |
| Même banc, **Blond ombré** / **Roux cuivré** | 208 553 / 207 458 pixels différents : le dégradé agit |
| Même banc, v16 contre v16, Blond ombré | 0 pixel différent (déterministe) |
| WebGL2 : Brun / Blond ombré | 0 / 208 671 pixels différents |
| CPU sur WebGPU : Brun | 0 pixel différent |
| Champs de peinture pendant ces bancs | Inchangés à chaque passage (`fieldsUnchanged`) |
| `gpu-field-fingerprint` (six cas) | Hashes identiques à r186 et à r188dev |
| Suite complète | Voir § Tests |

## Tests

- **Suite complète** : `npx vitest run --maxWorkers=1`, sous une charge de 37 à
  46, en 909 s. Résultat : **1 699 tests réussis et 26 en échec** sur 1 725, dans
  106 fichiers.
- **Les 26 échecs** se répartissent ainsi :
  - **Un vrai défaut de fusion**, corrigé :
    - `render-quality.test` : « sans préférence = Haut ».
    - Le repli de `renderQualityOf()` doit valoir le modèle du niveau Haut (v16),
      pas le repli v12 du studio.
  - **Un fichier local manquant** :
    - `output/playwright/avatar-painted.look.json` est un artefact ignoré par git.
    - Il a été cloné depuis le checkout principal.
  - **Les autres**, dans les fichiers bijoux, fibres et sourcils :
    - ce sont des dépassements de délai de 5 s ;
    - les relances ci-dessous n’ont échoué sur aucune assertion.
- **Relance des 8 fichiers concernés**, un par un, avec
  `--testTimeout=180000 --hookTimeout=240000` en ligne de commande, sans changer
  la configuration :
  - **351 tests sur 351** réussis, sur `brush-transfer`, `fiber-interactions-brows`,
    `hair-fibres-dense`, `jewelry-hair-response`, `jewelry-root-contact`,
    `jewelry-visible-contact`, `jewelry` (291) et `render-quality`.
  - Ce n’est pas une suite complète au vert en un seul passage.
- **Après la correction** : `npm run build`, qui enchaîne `tsc --noEmit` et
  `vite build`, réussit.

## Limites et suites

- **Couverture des bancs cheveux** : ils ne contrôlent qu’une coupe (Longues
  lisses), une vue et l’ambiance Softbox. Le dégradé n’a pas été jugé à l’œil
  sur les seize coupes ni sous Contre-jour.
- **Coût** : v16 coûte comme v15 plus deux `mix`, et le niveau Bas de
  `render-quality-v1` montre désormais les cheveux de lisière de v15. Aucune
  mesure de performance n’a été faite, la charge du Mac allant de 37 à 46.
- **Assets** : les assets ignorés de ce worktree sont des clones de ceux de
  `three-r188`, qui en forment un sur-ensemble strict (deux coupes guidées,
  `face-motion-v2`). Le checkout principal ne les a pas encore : il faudra les y
  copier, de façon additive, avant d’y servir cette branche.
- **three** : la version reste r188dev, construite localement. Il faudra passer
  à la version npm 0.188.0 dès sa publication (lot T1).
- **Commit** : rien n’est commité.
