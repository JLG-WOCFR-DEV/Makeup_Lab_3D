# Intégration de l'étude de portrait — 8 novembre 2026

Portage dans le studio des apports génériques du worktree `portrait-etude`, sur la branche `claude/integration-portrait` (depuis `codex/trousse-pinceaux-3d`, `6b2d403`). Les deux bases d'étude recalées sur des photos restent locales, à la demande de l'utilisateur. Le plan et l'inventaire sont dans `portrait-etude/benchmarks/2026-11-08-portrait-etude-integration.md`.

## Ce qui est intégré

| Commit | Modèle | Contenu |
|---|---|---|
| `31f4dc6` | — | `tests/hair-motion.test.ts` : minimum sans étalement d'arguments (dépassement de pile au-delà de 170 000 triangles). |
| `9b1d2dd` | `face-motion-v2` | Canal `broadSmile` (grand sourire dents visibles) après les seize canaux v1 ; bake additif `face-motion-v2.json` sur les neuf visages ; chargeur v2 puis v1, contrôle strict. Voir la fin de `FACE_MOTION_MODEL.md`. |
| `6ede6c4` | `hair-shading-v13`, `hair-tint-gradient-v1` | Teintes Blond ombré et Roux cuivré, dégradé racines-pointes le long de la mèche, variation par carte, absorption complémentaire. Préférence `makeup-lab.hair-shading.v9`. |
| `a3a4f04` | `guided-cards-v1` | Coupes Longues ondulations glamour et Longues boucles, rendu déclaré par le manifeste (`rendering.cardCopies`, `fibreScale`), vignettes. |

## Contrôles

- **Suite complète** : 1 675 tests, 3 échecs au premier passage. Deux venaient de `tests/hair-antialias.test.ts`, qui lisait `<id>.glb` au lieu du nom du manifeste (corrigé, comme `hair-fibres.test.ts`). Le troisième (`brush-transfer`) dépend d'un fichier de `output/` absent d'un nouveau worktree : il passe avec la copie locale du fichier. Typage `tsc --noEmit` sans erreur.
- **face-motion-v2** : les seize premiers canaux de v2 sont identiques au bit près à ceux de v1 sur les neuf visages (test). Banc `face-motion-proof?smiles` : neuf visages chargés en v2, sans erreur, sourire de face et en gros plan (`output/integration/sourires-neuf-visages.png`).
- **hair-shading-v13** : banc `hair-realism-proof` sur WebGPU et WebGL2. La teinte brune est identique au pixel près entre v12 et v13 sur cinq vues (différence maximale 0). Champs du look inchangés, aucune erreur de console.
- **Coupes guidées** : géométrie identique au binaire près à celle de l'étude (seul le nom du nœud change). 121 tests de coiffure ciblés passent, dont adaptation au crâne, fibres, volume, contacts des bijoux et surface sur les neuf visages.

## Limites

- **Sourire** : réglé sur des bases dérivées de Vivian. Sur certains visages, les dents du bas restent un peu visibles, et la texture des dents garde ses interstices (le nettoyage `teeth.py` n'est pas intégré). Le réalisateur ne pilote pas encore ce canal : il sert aux poses épinglées. Aucune commande de l'interface ne le déclenche.
- **Dégradé** : il suit la coordonnée racine-pointe de chaque carte, et non la hauteur dans le monde comme dans l'étude. Le roux est net ; l'éclaircissement du blond ombré vers les pointes reste discret, surtout de dos. Non calibré.
- **Coupes guidées** : 171 790 triangles chacune (cinq exemplaires des 729 cartes Long Straight). Des rubans plats restent visibles au sommet du crâne, plus marqués sur WebGL2. L'ombre profonde ne se recalcule qu'une image sur deux pendant le mouvement des cheveux. Le coût en 1080p n'est pas mesuré.
- **Assets** : les GLB, vignettes, bakes et entrées de manifeste sont dans les assets ignorés de ce worktree (clones APFS). Pour les avoir dans le checkout principal, relancer `node scripts/prepare-face-motion.mjs --model face-motion-v2`, `scripts/hair/guided-cards.py long-glam-waves` puis `long-curls` (Python de Blender), et `render-hair-thumbnails.py -- <racine> long-glam-waves long-curls`.

## Non intégré

Bases `etude-sydney` / `etude-scarlett`, gris des yeux assombri, épinglage du sourire dans `App.tsx`, nettoyage des dents, outils de recalage photo. Le look d'étude et la mesure du bord des lèvres restent dans `portrait-etude`.
