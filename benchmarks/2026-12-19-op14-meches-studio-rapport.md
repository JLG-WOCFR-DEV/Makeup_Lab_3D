# OP-14 — vraies mèches dans le studio (19 décembre 2026)

Demande : « oui, le rendu est bon mais certaines coiffures sont moches (notamment haut du crane) ». Les vraies mèches des coiffures Epic déjà installées sont maintenant une option du studio : « Cheveux · Rendu · Vraies mèches (essai) ». Les cartes restent le réglage par défaut. Rien n'est commité ni mis en ligne.

## D'où venait le haut du crâne

Les racines Epic se trouvent entre 5 mm sous la peau et 8 mm au-dessus du crâne de MakeupNeutral. L'ajustement des cartes ramène tout à 1,5 mm : les couches du dessus s'écrasent les unes sur les autres et laissent des vides. Les mèches reçoivent un décalage de racine par direction, sans écraser les couches.

## Ce qui est livré

- **Export** : petit outil C++ pour l'éditeur Unreal (`pipeline/metahuman/GroomStrandExport/`, `scripts/run-groom-strand-export.py`), car l'éditeur n'a pas d'export automatique des mèches.
- **`epic-strands-v1`** (`scripts/prepare-epic-strands.mjs`, manifeste `pipeline/metahuman/hair-strands.json`) : 15 coupes, 20 000 mèches au plus, 0,8 à 3,5 Mo par coupe. Les mèches sont rangées pour que n'importe quel début de liste couvre toute la tête.
- **`hair-strands-v1`** (`apps/web-studio/src/hair-strands.ts`, chargé à la demande) : rubans face caméra, même matière que les cartes (couleur, racines foncées, reflets), vent et physique, suivi du crâne, du visage et de la morphologie.
- **Réglage** : préférence `makeup-lab.hair-render.v1`, hors look et projet. « Quantité de fibres » règle le nombre de mèches, « Densité » leur épaisseur.
- Les cartes restent en mémoire, invisibles : pinceau, bijoux et volume de lumière les lisent encore.

## Résultat sur le dessus du crâne

Cuir chevelu visible vu de dessus à 75°, visage Neutre, 20 000 mèches.

| Coupe | Cartes | Mèches |
|---|---|---|
| `waves` | 43,4 % | 10,7 % |
| `cornrows` | 44,2 % | 22,3 % |
| `long-messy` | 26,0 % | 0,1 % |
| `bun` | 21,5 % | 1,9 % |
| `long-bangs` | 20,6 % | 4,4 % |
| `ponytail` | 16,1 % | 2,5 % |
| `bob-bangs` | 15,8 % | 5,2 % |
| `side-fringe` | 13,2 % | 3,2 % |
| `updo-braids` | 11,3 % | 4,4 % |
| `long-straight` | 10,2 % | 3,8 % |
| `bob-curly` | 7,3 % | 2,0 % |
| `coils` | 5,3 % | 4,7 % |
| `bob` | 5,2 % | 3,0 % |
| `pixie` | 3,4 % | 0,3 % |
| `long-afro` | 0,5 % | 1,4 % |

Une coupe recule : `long-afro`. `coils` est à égalité (une série précédente donnait 3,9 → 5,1 %). Les raies de `cornrows` sont voulues : le reste du cuir chevelu visible y est normal. Vu de dos, trois coupes montrent un peu plus de cuir chevelu, toujours à 1,2 % ou moins (`bob`, `bob-bangs`, `side-fringe`).

## Vérifications

| Contrôle | État |
|---|---|
| Cartes → mèches → cartes : image identique au bit près (`bob`, `long-straight`) | validé |
| Flexions, puis retour exact au repos | validé |
| Morphologie suivie (5,2 mm), puis retour exact | validé |
| Neuf visages × `long-straight` et `waves` : aucun point sous la peau, racines de −0,4 à 1,6 mm (5e au 95e centile) | validé |
| Pinceau arrêté par la coupe comme avec les cartes (grille de 40 × 40) | validé |
| Application réelle : démarrage en mèches et en cartes, réglage de l'interface, avec et sans `?paint=cpu` | validé |
| Suite de tests : 2 600 réussis, 1 ignoré, 0 échec | validé |
| `check:performance`, option désactivée : 795 486 / 800 000 o au démarrage, 1 935 337 / 1 940 000 o au total, 42 / 42 pipelines, 3 / 4 inutilisés | validé |

## Coût

Image 1080p, `long-straight`, une série, charge du Mac 3,4 à 4,1 : indicatif.

| | Cartes | 5 000 | 10 000 | 20 000 |
|---|---|---|---|---|
| Trois quarts, médiane | 16,9 ms | 10,7 | 13,8 | 22,1 |
| Gros plan, médiane | 19,2 ms | 9,7 | 12,5 | 18,8 |
| Ombre refaite, médiane | 22,2 ms | 9,7 | 12,8 | 17,0 |

Autour de 20 000, les mèches coûtent de 0,8 à 1,3 fois les cartes selon la vue. Scintillement en rotation : 11,9 → 6,6 de trois quarts, 20,0 → 9,9 en gros plan. Construction : 85 à 235 ms, 30 à 45 Mo de géométrie par coupe, en plus des cartes.

## Limites

- « Longues ondulations · raie de côté » (sculptée pour Sydney) et les coupes IA n'ont pas de mèches Epic : elles restent en cartes, et l'interface le dit.
- Les bijoux et la sphère de test n'écartent pas les mèches.
- Les baby hairs et les fibres de lisière disparaissent avec les mèches.

## Non exécuté ou bloqué

- **Non exécuté** : jugement visuel (aucune image lue ni enregistrée), mobile, téléphone physique, animation du visage longue durée avec mèches.
- **Bloqué** : conditions de licence Epic pour distribuer les mèches en ligne. Les pages officielles ne se lisent pas automatiquement ; à vérifier avant toute mise en ligne. Les fichiers restent locaux et ignorés par git, comme les cartes.

## Rejouer et revenir en arrière

- `node scripts/hair-strands-studio-drive.mjs` (`PART=round,motion,picking,shape,fallback,app,setting,faces`, `STYLES=`, `FACES=`) et `node scripts/hair-strands-drive.mjs` (`PART=crown|timing|page|…`), via Portly, serveur du studio démarré.
- Retour immédiat : choisir « Cartes », ou effacer `makeup-lab.hair-render.v1`.
- Retour complet : annuler les modifications de `apps/web-studio/src/` et supprimer `hair-strands.ts`, ses tests et ses fichiers préparés. Aucun look, projet ni fichier de cartes n'a changé.
