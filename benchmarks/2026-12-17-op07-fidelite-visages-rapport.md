# OP-07 · Fidélité d’un visage à l’autre — 17 décembre 2026

Lot de la feuille de route `ROADMAP_2026-12-12_OPUS.md` (L · G01–G05, G07, H01–H03). Aucun commit, push ni publication.

## Ce qui a été construit

Deux bancs, sans aucune capture d’image : tout se lit dans les champs exacts, le masque et la composition CPU.

**`tests/op07-face-fidelity.test.ts` (Node, moteur CPU `PaintAtlas`)**

- Vrai chemin du studio : ancre en coordonnées de look → point du visage déformé (`surfacePaintPoint`) → projection écran → lancer de rayon (BVH du studio) → UV de peinture (`surfacePaintUV`) → `Studio.paintPointer`.
- Études neuves v0.24, comme l’application : `paintMappingLook(wideBrowsLook(deferredLayersLook(createStudyLook)))`, masque `p1-regions-v9`, UV de peinture réparé.
- Relevés écrits dans `output/op07/cpu-node.json`.

**`scripts/op07-fidelity-drive.mjs` (vrai studio dans Chrome sans fenêtre, via Portly)**

- Glissers au pointeur réel (`page.mouse`) à partir des mêmes ancres, projetées par `screenPoint`.
- Champs relus par `captureProject`, puis recomposés dans la page par le moteur CPU.
- Profils `PROOF_PROFILE=gpu` (WebGPU compute) et `cpu` (`?paint=cpu`). Relevés dans `output/op07/<profil>[-surface][-diagnostic]-browser.json`.
- Options de diagnostic :
  - `TIMING=surface` : vitesse de 0,09 mm/ms sur la peau, comme le banc Node ;
  - `TRAJ=` : seulement certaines trajectoires ;
  - `PROBE=1|end` : état du studio pendant ou après le glisser.

### Les dix trajectoires (par visage, neuf visages)

| | Trajectoire | Produit | Pose |
| --- | --- | --- | --- |
| T01 / T02 | joue → tempe, droite / gauche | fond de teint doré | yeux ouverts |
| T03 / T04 | paupière fermée, droite / gauche | fard taupe | yeux fermés |
| T05 | arête du nez → aile droite | fond de teint doré | |
| T06 | menton → cou | teint cou doré | |
| T07 | lèvre supérieure, commissure à commissure | rouge framboise | |
| T08 | lèvre inférieure | gloss clair | |
| T09 | contour de bouche côté peau | fond de teint doré | |
| T10 | mâchoire droite → cou latéral | teint cou doré | |

Les estompes utilisent poudre libre, fond de teint crème et gloss : un dépôt, puis dix gestes `smudge` sans apport.

## Commandes (via Portly)

```sh
P=/Applications/Portly.app/Contents/Resources/portly-cli
$P temp "npx vitest run tests/op07-face-fidelity.test.ts" --path "$PWD" --timeout 30m
# Serveur Vite du studio déjà géré par Portly sur :5194
$P temp "PROBE=end node scripts/op07-fidelity-drive.mjs" --path "$PWD" --timeout 45m
$P temp "PROOF_PROFILE=cpu PROBE=end node scripts/op07-fidelity-drive.mjs" --path "$PWD" --timeout 45m
```

`FACES=`, `TRAJ=` et `TIMING=surface` restreignent ou modifient la campagne (diagnostic seulement).

## Tolérances (atlas 1024²)

| Contrôle | Règle | Statut |
| --- | --- | --- |
| Dépôt interdit | Aucun texel couvert (> 2/255, couverture = max(alpha couleur, 255 − B surface)) hors des régions permises du produit ; le cou admet la peau périphérique | exigé : 0 |
| Calque parasite | Aucun calque réservé hors des régions permises | exigé : 0 |
| Continuité | Un échantillon intérieur du tracé (hors deux premiers et deux derniers) sous 0,25 × la couverture médiane du tracé = un trou | exigé : 0 |
| Trajectoire vide | Trajectoire cadrée sans aucun échantillon | exigé : 0 (ajouté pendant le lot, voir plus bas) |
| Bilan des estompes | Masse conservée (matière libérée + champs + réserves) après dix estompes, écart relatif | **proposé : ≤ 2 %** |
| Symétrie | IoU des couvertures gauche/droite (miroir u → 1 − u, seuil 8/255) et rapport de masse | relevé, sans seuil |
| Projection | Ancres du look Neutre retrouvées sur chaque visage et sur le canonique | exigé : toutes |

Contrôles témoins (Node) : trois texels vidés le long d’un tracé produisent bien trois trous ; un dépôt forcé hors région est bien compté.

## Résultats

### CPU, Node (`cpu-node.json`, 14 pas par segment)

**9/9 visages conformes** : 0 ancre manquante, 0 dépôt interdit, 0 trou, 0 échantillon sans coordonnée dans une région permise.

- Estompes : dérive de masse maximale **7·10⁻⁸** (poudre, crème, gloss), donc très loin des 2 % proposés.
- Projection : les ancres du look Neutre retombent sur chacun des huit autres visages et sur le canonique, 132/132 sur chaque visage. Aller-retour ancre → point → UV : 0 mm.
- Symétrie :

| Paire | IoU | Rapport de masse | Écart miroir des ancres |
| --- | --- | --- | --- |
| T01/T02 (tempes) | 0,960 – 0,981 | 0,928 – 0,971 | jusqu’à 3,4 – 5,95 mm |
| T03/T04 (paupières) | 0,883 – 0,929 | 0,976 – 1,000 | 0,35 – 2,6 mm |

- Trous de picking : un seul échantillon, à la narine (« hors masque », T05), sur Lani, Zuri, Aera, Ada et Tuya. C’est une ouverture exclue, pas une région permise.
- Pire rapport couverture minimale / médiane : 0,36 à 0,44 (T10 ou T06), au-dessus du seuil de 0,25.

### WebGPU compute, navigateur (`gpu-diagnostic-browser.json`)

Délais d’écran (16 ms par pas), étude vérifiée, relevé au relâchement. Charge du Mac 13,6 à 16,7 : les chiffres valent pour la justesse, pas pour la performance.

- **9/9 visages conformes** : 0 dépôt interdit, 0 trou, 0 trajectoire vide, 0 erreur de page. Trois estompes mesurées par visage.
- Dérive maximale des estompes : 2,6·10⁻⁷.
- Pire rapport couverture minimale / médiane : 0,26 à 0,37, sur T06 (menton → cou) sauf Ada et Tuya (T10). Les deux plus bas (Lani, Aera, 0,26) sont tout près du seuil.
- Symétrie :

| Paire | IoU | Rapport de masse |
| --- | --- | --- |
| T01/T02 | 0,94 – 0,97 | 0,90 – 1,00 |
| T03/T04 | 0,88 – 0,93 | **0,77** – 1,00 |

Les paupières sont moins symétriques en masse qu’en Node (0,976 – 1,000), avec Tuya à 0,77 et Aoi à 0,78. La forme est la même (IoU 0,88 – 0,93) ; l’écart vient de la quantité déposée. Cause probable : la cadence réelle des événements, mais elle n’est pas établie.

### CPU sur WebGPU, navigateur (`cpu-diagnostic-browser.json`)

Délais d’écran, étude vérifiée, relevé au relâchement. Charge du Mac de 8 à 23.

- **8/9 visages conformes** : 0 dépôt interdit, 0 trou, 0 erreur de page sur les neuf.
- Dérive maximale des estompes : 8,0·10⁻⁸.
- Pire rapport couverture minimale / médiane : de **0,25** (Lani, T10) à 0,44, sur T06 ou T10. Lani est à la limite du seuil (0,25 × médiane), sans le franchir.
- Symétrie :

| Paire | IoU | Rapport de masse |
| --- | --- | --- |
| T01/T02 | 0,95 – 0,97 | 0,95 – 0,97 |
| T03/T04 | 0,88 – 0,94 | **0,74** (Neutre) – 1,00 |

- **Écart : Neutre T01 vide.**
  - Aucun geste, alors que les quatre ancres étaient cadrées et retrouvées par le picking (distance 0).
  - L’étude était correcte du premier coup (`studyAttempts` = 1), les calques réservés au survol, le studio libre (`canMutate`).
  - Le survol final indiquait « Hors des zones maquillables ».
  - C’est la première trajectoire de toute la campagne.

**Diagnostic de T01 vide**

- Hypothèse vérifiée : l’interface React renvoie ses options au studio à chaque changement de son état (`App.tsx:687`) et pourrait écraser l’outil ou le produit du banc. Le pilote relève désormais cet écart avant chaque glisser et réapplique les options voulues (`optionsDrift`).
- Neutre rejoué trois fois de suite en CPU (`cpu-neutre-relance-diagnostic-browser.json`) : 3/3 conformes, 0 trajectoire vide, **0 écrasement d’options** sur 30 trajectoires et 33 glissers d’estompe.
- **Cause non établie, non reproduite.** L’écrasement d’options n’a jamais été observé. Le relevé reste dans le pilote pour la prochaine occurrence. Ce cas reste compté **en échec** dans la série complète.

### Première série et diagnostic

La première série navigateur (étude non vérifiée) donnait :

| Série | Visages conformes | Écarts |
| --- | --- | --- |
| WebGPU compute | 7/9 | trous T10 sur Lani, T06 sur Aera |
| CPU sur WebGPU | 8/9 | trou T10 sur Lani |

Elle cachait aussi des trajectoires **vides** :

- T02 sans aucun geste sur Lani, Zuri et Tuya, alors que le calque de peau périphérique était réservé ;
- T02 à un seul échantillon sur Tuya en CPU.

L’ancien résumé ne comptait pas ce cas, car une trajectoire sans échantillon n’a pas de trou. Le critère « trajectoire vide » est maintenant exigé.

**Ce qui a été écarté**

- Rejouées seules, T01/T02 et T06 ne sont jamais vides.
- Un relâchement pendant une réservation de calque (`layerJob`) rejoue bien ses échantillons retenus.
- Le trou de T10 (Lani, Aera, vers uv ≈ 0,14 ; 0,21, au 16e échantillon) persiste à vitesse surfacique constante (`TIMING=surface`). Ce n’est donc pas un effet de vitesse.

**Cause probable** : la préparation de l’étude par le pilote, pas le studio.

- `Studio.setKit()` rend la main sans rien faire tant que `ioLocks` est pris, et `clear()` renvoie `false` sans message.
- Or le préchauffage des produits (`scheduleProductPrewarm`, 1,5 s après le démarrage, puis à chaque changement de produit ou d’outil) prend justement ce verrou.
- L’étude pouvait donc garder le produit ou les gestes précédents.

Le pilote vérifie maintenant l’étude obtenue après `clear()` et `setKit()` : aucun geste, un seul produit, le bon. Sinon il recommence au calme, jusqu’à cinq fois (`studyAttempts`).

Lors de la nouvelle série, aucune étude n’a eu besoin d’un second essai (`studyAttempts` = 1 partout). C’est l’attente du calme entre les étapes (`calm()` après `clear()` et après `setKit()`) qui a supprimé les trajectoires vides et les deux trous ; un refus silencieux n’a pas été observé directement. Le trou de T10 reste donc à surveiller : il n’apparaît plus dans les séries vérifiées, mais il a été reproduit plusieurs fois au même endroit avant (Lani et Aera, dont deux fois à vitesse surfacique).

## Constats ouverts

- **Refus silencieux** : `setKit()` et `clear()` ne signalent pas un refus sous verrou. Un appelant (pilote, interface) peut croire l’étude changée. Proposition : renvoyer un booléen ou un motif depuis `setKit()`, comme `canMutate()` / `refusal()`. Non fait dans ce lot.
- **Jonction mâchoire / cou** (T10, uv ≈ 0,14 ; 0,21) : couverture minimale la plus basse du banc. Le trou ne revient plus avec l’étude vérifiée, mais la marge reste faible (0,26 – 0,30 de la médiane).
- **Masse des paupières en navigateur** : rapport gauche/droite de 0,74 à 1,00 (0,77 en compute, 0,74 en CPU), contre 0,98 au moins en Node. La forme reste symétrique (IoU ≥ 0,88). À expliquer avant d’en faire un critère.
- **Trajectoire vide intermittente** (Neutre T01, CPU) : voir plus haut.

## Non exécuté

- **G02** : suivi d’un même point entre œil ouvert et fermé, sourire et repos.
- **G04** : largeur physique du pinceau sur les zones déformées.
- **G05** : vue arrière et UV1 inversé (le miroir et le changement de visage sont faits).
- **G07** : projection photo. La seconde topologie (canonique) est faite, sans repeindre.
- **H01** : séchage et réponse à la pression.
- **H02** : comparaison avec les noyaux Rust.
- **H03** : trois éclairages.

## Matrice de sortie (lignes OP-07)

| Exigence | Vérification | Résultat | Preuve | Écart restant |
| --- | --- | --- | --- | --- |
| F-002 à F-004 | placement, couture et exclusions | **validé** en Node (9/9) et navigateur compute (9/9) ; **en échec** en CPU navigateur (8/9 : une trajectoire vide non reproduite, aucun dépôt interdit ni trou) | `cpu-node.json`, `gpu-diagnostic-browser.json`, `cpu-diagnostic-browser.json` | trajectoire vide intermittente ; refus silencieux de `setKit`/`clear` ; marge mâchoire/cou |
| F-005 | conservation, crème, poudre, gloss | **validé** pour la conservation (≤ 2,6·10⁻⁷, objectif proposé 2 %) | mêmes fichiers | brillance, séchage et pression non mesurés |
| F-010 | même look sur une seconde topologie | **validé** pour le canonique (132/132 ancres) | `cpu-node.json` | projection photo non faite |
| F-001, F-008 | trois lumières, comparaison sans mutation | **non exécuté** | — | — |
| Perception | teintes sous trois éclairages, aspect des matières | **ouvert** : aucun jugement visuel sans capture, à la demande de l’utilisateur | — | à faire par une personne |

## Retour arrière

Ce lot n’ajoute que deux fichiers et ne touche pas le studio :

- `rm tests/op07-face-fidelity.test.ts scripts/op07-fidelity-drive.mjs`
- `rm -r output/op07` (ignoré par git).
