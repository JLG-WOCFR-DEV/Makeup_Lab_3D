# Intégration de l'étude de portrait — préparation du 8 novembre 2026

Inventaire de ce que le worktree `portrait-etude` change dans le studio. Pour chaque changement, ce document dit comment l'intégrer proprement selon les règles du projet. Rien n'est appliqué au checkout principal : une autre session y a du travail non commité sur `codex/trousse-pinceaux-3d`.

## Point de départ

- **Branche du worktree** : `claude/portrait-etude`, sur `d7b500e` (28 octobre). Le reste du studio y est une copie non suivie du checkout principal, prise le 4 novembre : on ne peut pas fusionner cette branche, il faut porter les changements.
- **Cible proposée** : une nouvelle branche créée depuis `codex/trousse-pinceaux-3d` (`6b2d403`), dans un worktree propre. Commits séparés, aucun push.
- **Apports au code du studio** : huit fichiers, 37 lignes ajoutées et 12 retirées, rassemblés dans `scripts/portrait-etude/integration-reference.patch`. Ces sept fichiers source et le test sont identiques à `HEAD` dans le checkout principal. Le correctif s'y applique tel quel (`git apply --check`, vérifié), mais il n'est pas destiné à être appliqué en l'état : voir ci-dessous.
- **Hors correctif** : un ajout dans `App.tsx` épingle le sourire au démarrage. C'est un raccourci de démonstration, à abandonner. Les autres écarts de `App.tsx`, `studio.ts`, `kit.ts`, etc. viennent de l'évolution du checkout principal, pas de l'étude.
- **Assets** : huit bases `etude-*`, environ 30 Mo chacune, et trois coupes `etude-*` (6 à 10 Mo) dans `public/assets/avatars/`. Elles sont ignorées par git et dérivées des assets Epic : elles ne seront jamais versionnées et doivent être régénérées par script.

## Classement

### 1. À intégrer, sous un nouveau modèle versionné

| Changement d'étude | Problème en l'état | Intégration proposée |
|---|---|---|
| Canal `broadSmile` ajouté à `FACE_MOTION_CHANNELS` (17 canaux), cuit par `bake-smile.mjs` sur les seules bases d'étude | Le contrôle d'incompatibilité du rig est assoupli (`slice`). Les neuf visages courants n'ont que 16 canaux, d'où 10 échecs de tests. | Nouveau modèle `face-motion-v2` : canal ajouté dans `scripts/face-motion/channels.mjs` avec les valeurs finales du rapport (passe Dents), nouveau bake des neuf visages depuis leur `head.dna`. Le rig reconnaît v1 (16) et v2 (17) par l'identifiant de modèle, sans troncature. Le réalisateur v1 ne pilote pas ce canal. |
| Teintes `etude-ombre` et `etude-roux` : dégradé racines-pointes, variation par carte, absorption supplémentaire `tintExtra` | Elles allongent `HAIR_TINTS`, donc changent les listes existantes (1 échec). Le dégradé dépend de la hauteur dans le monde (`smoothstep(4, -16, y)`), donc de la tête et de la coupe. | Nouveau modèle `hair-shading-v13` avec sa propre liste de teintes, noms neutres (« Blond ombré », « Roux cuivré »). Le dégradé lit la coordonnée racine-pointe de l'atlas Tangent (canal A) au lieu de la hauteur. Les listes v1–v12 ne changent pas. Nouvelle préférence DialKit dans `RenderDials.tsx`. |
| Coupes `etude-sydney-waves` et `etude-scarlett-curls` (206 148 triangles, six copies à demi-largeur) | Densité obtenue en recopiant les cartes. L'ombre et les fibres s'adaptent par des tests sur le nom (`startsWith('etude-')`, pas d'ombre de 5, fibres divisées par 2). Coupes ajustées seulement aux bases d'étude. | Lot d'export additif (`run-hair-export.py` / `prepare-hair-cards.py` avec un nouveau lot daté), noms neutres. Le pas d'ombre et le facteur de fibres deviennent des propriétés de la coupe dans le manifeste, lues par `avatar-hair.ts`. Ajustement aux neuf visages, vignettes, profil de mouvement, liaison au crâne, contacts des bijoux, coût en 1080p. Reprendre le dégagement des racines (`VERTEX_CLEARANCE` de `hair.py`). |
| Nettoyage des dents (`teeth.py` : interstices comblés, émail désaturé et éclairci) | Appliqué seulement aux textures des bases d'étude. | Si on le généralise : modèle `teeth-texture-v1`, appliqué par script aux neuf visages à partir des textures Epic, sans les réécrire. Contrôle sur rendu en gros plan. |

### 2. À intégrer tel quel

- `tests/hair-motion.test.ts` : `Math.min(...gaps)` faisait déborder la pile sur une coupe de 171 790 triangles. La réduction équivalente ne change pas ce que le test vérifie.

### 3. À ne pas intégrer

- **Gris des yeux assombri** (`#39403b` au lieu de `#60686d`) : c'est une modification directe de `eye-color-v3`, à l'origine d'un échec. Si cette teinte est voulue, il faut l'ajouter comme nouvelle entrée sous `eye-color-v4`, sans toucher au gris v3.
- **Épinglage du sourire dans `App.tsx`**.
- **Fibres et ombre adaptées par test sur le nom** : remplacées par les propriétés de manifeste ci-dessus.

### 4. À décider : les deux bases d'étude

`etude-sydney` et `etude-scarlett` (« Étude S », « Étude J » dans `metahuman-faces.ts`) sont des bases dérivées de Vivian. Leur géométrie a été recalée sur des photos publiques de deux personnes réelles, et leurs textures et dents sont retouchées.

- **Recommandation** : les garder locales, hors du sélecteur du studio, conformément aux conditions de l'étude (pas de diffusion, jamais présentées comme les personnes). Le studio a déjà les inspirations `FACE_INSPIRATIONS_V2`, qui ne sont que des réglages de forme.
- **On peut en revanche intégrer l'outillage générique** : recalage multi-vues (`fit-multi.py`, `refine.py`), boucle de comparaison au même cadrage (`compare.ts`), mesure du sourire (`smile-metric.py`), mesure du bord des lèvres (`lip-edge-measure.ts`). Ces outils sont rangés dans `scripts/`, travaillent sur `output/` et n'embarquent aucune photo.

### 5. Reste propre à l'étude

Le look d'étude (`study-look.ts`, disposition `crisp`) est un maquillage de comparaison fait de vrais gestes. Il reste dans les scripts d'étude. La technique de bordure à un rayon du contour pourrait plus tard inspirer un préréglage d'applicateur, mais ce serait un travail séparé.

## Ordre de portage proposé

1. Correctif de test `hair-motion` (sans risque).
2. `face-motion-v2` : canal, bake des neuf visages, compatibilité v1, tests `face-motion` et `avatar-surface`.
3. `hair-shading-v13` et ses deux teintes, avec dégradé sur la coordonnée racine-pointe ; preuves sur trois moteurs avec le banc `hair-realism-proof`.
4. Lot de deux coupes (export, manifeste additif, propriétés d'ombre et de fibres, ajustement aux neuf visages, vignettes).
5. Facultatif : `teeth-texture-v1`, `eye-color-v4`.
6. Suite complète (`--maxWorkers=1`), WebGL2, rapport et mise à jour d'`AGENTS.md`.

## Tests attendus

Sur le worktree, 1 826 réussites sur 1 840 au 7 novembre. Dix échecs de canal, un de liste de teintes et un de gris des yeux disparaissent avec ce plan. Les deux échecs d'environnement (fichier de sortie absent du worktree, sonde `zz-probe-lips` d'une autre session) ne concernent pas le portage.
