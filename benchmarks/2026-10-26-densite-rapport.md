# Atlas adaptatif (`atlas-density-v1`, MakeupLook v0.7) — 26 octobre 2026

Point 9b de la vague 2 de `BILAN_PROPOSITIONS_2026-10-24.md`, réalisé par Claude
sur la branche `vague-1-eclairage`.

## Résultat

- **Chaque région a sa propre résolution.** Par rapport à l’atlas canonique de
  1024² :

  | Région | Résolution |
  |---|---|
  | Lèvres, paupières | 2048 (densité 2) |
  | Joues | 1024 (densité 1) |
  | Teint | 512 (densité ½) |

  Les traits fins sont deux fois plus nets autour des yeux et des lèvres, et la
  grande zone du teint coûte quatre fois moins de cellules.
- **Limites levées** :
  - jusqu’à 3 produits pour la zone teint par trousse (`MAX_SKIN_PRODUCTS`) ;
  - le highlighter retrouve le teint (arête du nez, arc de Cupidon).

  Une trousse fond de teint + highlighter + deux fards + rouge + blush tient en
  1 327 596 cellules, soit environ 30 Mio sur le GPU. La même étude rejouée en
  v0.6 uniforme en compte 2 070 136, au-delà de la borne de 2 millions des
  checkpoints : elle ne pourrait pas être enregistrée.
- **MakeupLook v0.7** = v0.6 + `atlasDensity: { model: 'atlas-density-v1' }`
  (schéma `makeup-look.v0.7.schema.json`, généré par
  `scripts/generate-density-schema.py`).
  - Une trousse qui touche les paupières ou le teint crée désormais une étude
    v0.7.
  - La v0.6 reste lisible, mais n’est plus créée.
  - La trousse par défaut reste en v0.4, au masque historique.
  - `densityLook()` refuse de convertir une étude déjà peinte : la résolution des
    calques change.

## Principe

Tous les solveurs étaient déjà écrits en fonction de la résolution de l’atlas,
puisqu’ils sont testés à 128² et utilisés à 1024². Un calque d’une région dense
est donc simulé exactement comme sur un atlas uniforme de sa résolution :
dépôt, budget `finite-brush-v1`, estompe, prélèvement `brush-pickup-v1`,
étalement `surface-flow-v1`, séchage.

- **Quantités.** Elles restent des intégrales normalisées sur l’aire UV : les
  totaux divisent les sommes de chaque groupe de résolution par son nombre de
  cellules. L’estompeur, dont la réserve est déjà en aire UV, transporte de la
  matière d’une joue (1024) vers une paupière (2048) sans création ni perte.
- **Stockage.** Une **grille par calque** (`LayerGrid` : résolution, origine,
  étendue, masque local).
  - Look historique : la grille est l’atlas entier, mêmes indices et mêmes
    boucles qu’avant, donc mêmes bits.
  - Région dense : la grille est la tuile, à sa résolution.
- **Masques.** `regionGrid()` classe la région à n’importe quelle résolution en
  ne balayant que ses bornes. Côté GPU, un tampon « code de région par cellule »
  remplace la texture de masque dans les noyaux de dépôt, d’estompe,
  d’étalement et de prélèvement.
- **Composition.** Chaque calque est lu dans sa propre grille, décalée de
  10⁻³ cellule. Un centre de pixel d’affichage tombe pile sur une frontière de
  cellule à 2048 ; ce décalage lui fait choisir la même cellule sur CPU et sur
  GPU.
- **Archives `.makeup`.** Une tuile dense porte `resolution`, qui doit
  correspondre à la densité de sa région, et ses bornes sont vérifiées à cette
  résolution. Les tuiles historiques restent identiques.

### Classification par lignes

Le masque v2 à 1024² prenait **3,4 s** : il gelait le studio à la première
étude v0.6, défaut présent depuis le point 9a. La grille du teint à 2048 prenait
**4,8 s**.

Le classifieur calcule désormais une fois par ligne les croisements de chaque
polygone, avec l’expression exacte du test point par point : 73 ms et 0,28 s.
Un test vérifie l’égalité, cellule par cellule, avec l’ancien classifieur.

## Vérifications

- **Formats historiques.** Avant toute modification GPU, les 131 tests existants
  passaient inchangés après la refonte CPU, y compris toutes les comparaisons au
  bit près : rejeux, étalement, estompeur, checkpoints, projets, cache
  d’historique.
- `tests/density.test.ts`, 6 tests à 256² :
  - résolutions et masques des tuiles ; teint plus de 3,5 fois moins coûteux
    qu’en v0.6 ;
  - même budget de pinceau transféré à densité 2 et 1 (rapport ≈ 1) ;
  - conservation de l’estompeur entre joue (256) et paupière (512), à 10⁻⁹
    près ;
  - étalement d’un gloss sur la lèvre dense, bilan conservé à 10⁻¹⁰ ;
  - checkpoint restauré au bit près ; reprise du cache d’historique au bit près ;
  - composition des calques denses dans l’atlas d’affichage.
- `tests/regions.test.ts` : classification par lignes égale au test point par
  point, pour v1, v2 et une grille de paupière.
- `scripts/density-qualification.html` (WebGPU, étude v0.7 à 128², 18 calques
  de 64² à 256², 10 gestes : dépôts, estompages d’une région à l’autre,
  effacement, étalement) :
  - champs GPU = CPU à **1,2·10⁻⁶** près (crête 0,54) ;
  - estompeur à 2·10⁻¹³ ;
  - compositions alpha et Kubelka-Munk **0/255** ; influences sur la peau
    **0/255**.
- **Bancs historiques sur GPU** :
  - `pigment-qualification.html` : 0/255 ;
  - `history-proof.html` : annuler/rétablir identiques au bit près dans les
    quatre configurations.
- Studio réel `?avatar=metahuman`, WebGPU : étude v0.7 créée par la trousse,
  18 calques, 1 327 596 cellules, aucune erreur ; rouge et fards peints au
  pointeur.
  - En gros plan, le rouge à 2048 a un bord net.
  - La comparaison visuelle avec la v0.6 reste partielle : le fard de test était
    trop léger pour juger la paupière, et la capture v0.6 des lèvres n’a pas pris
    le cadrage.
  - Build et suite complète via Portly `tmp_9375e039` : 21 fichiers, 141 tests,
    sortie 0.

Aucune écriture IndexedDB, aucun Enregistrer.

## Limites

- **Étalement à densité 2.** Le coefficient par face croît comme le carré de la
  résolution. Pour le gloss, il atteint la borne de stabilité de 0,24 par face
  et par pas : sur les lèvres denses, le transport reste stable mais plus lent
  que le modèle continu. C’est accepté dans `atlas-density-v1`, sans sous-pas.
- **Grain des poudres.** Il est tiré par cellule : il est deux fois plus fin sur
  les paupières.
- **Joints entre régions.** Deux régions voisines de densités différentes
  peuvent se recouvrir ou laisser un interstice d’au plus une demi-cellule
  grossière.
- **Affichage CPU.** Le chemin CPU (WebGL2) affiche toujours un atlas 1024² : le
  gain de netteté y est perdu à l’affichage, mais pas dans les champs.
- **Coût.** Huit calques de paupière à 2048 pèsent environ 600 000 cellules.
  Avec les limites actuelles (6 produits, 3 sur le teint), une trousse reste
  sous 2 millions de cellules. Le coût par image n’a pas été mesuré.
- **Études existantes.** Elles ne sont pas converties : la densité ne
  s’applique qu’aux nouvelles études.
