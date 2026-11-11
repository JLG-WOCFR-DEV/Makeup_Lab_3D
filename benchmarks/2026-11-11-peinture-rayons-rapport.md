# Peinture : lancer de rayon exact et rapide — 11 novembre 2026

Piste 2 de `benchmarks/2026-11-08-performances-pistes.md` (lot P2 du plan du
10 novembre), sur la branche `claude/integration-r0`. Aucun rendu, solveur,
format ni modèle versionné de look ne change. Le pinceau vise le même triangle,
avec les mêmes UV, au bit près.

## Diagnostic

Un profil CPU de la peinture (bundle non minifié du checkout principal, three
r186, Full HD) place en tête `Vector3.add`, `fromBufferAttribute`,
`getVertexPosition`, `addScaledVector` et `intersectTriangle` : environ 5 s sur
11 s de peinture. C’est le lancer de rayon de chaque échantillon du pinceau.

Mesuré par maillage, sur un rayon visant la joue, coupe Carré :

| Maillage | Triangles | Testés par rayon | Coût par rayon |
| --- | ---: | ---: | ---: |
| Fibres de cheveux v2 | 460 800 | 62 544 | 25 ms |
| Cartes de cheveux | 38 413 | 26 818 | 11 ms |
| Peau | 48 004 | 48 004 | 9 ms |

Ces temps ont été pris sous une charge de 20 à 30 : ils valent par leurs
rapports, pas en absolu.

- **Cheveux** : la hiérarchie existante écartait des fibres entières (96
  triangles), dont la boîte est longue. Un rayon en traversait 650.
- **Peau** : aucun élagage. Chaque rayon relisait les trois sommets posés de
  chacun des 48 004 triangles (morphologie, puis canaux du visage vivant).
- **Derrière la tête** : toutes les mèches situées derrière la peau étaient
  testées, alors qu’elles ne peuvent pas précéder la peau.

## Ce qui change

1. **`hair-picking-v2`** (`hair-picking.ts`) :
   - chaque plage de 96 triangles garde les boîtes de ses seize sous-plages de
     6 triangles (un segment de fibre), avec les mêmes bornes et la même marge ;
   - le rayon ne confie au raycast natif que les sous-plages qu’il traverse,
     dans l’ordre des index. Les intersections sont donc les mêmes, dans le
     même ordre ;
   - une boîte que le rayon n’atteint qu’au-delà de `raycaster.far` est écartée.
2. **`posed-picking-v1`** (`posed-picking.ts`, nouveau), installé sur la peau
   par `AvatarSurface` :
   - les sommets posés sont lus une fois par pose, par la fonction
     `getVertexPosition` du maillage elle-même, et gardés en double précision ;
   - une hiérarchie de plages de 6 triangles est réajustée à chaque pose ;
   - les plages retenues sont confiées au raycast natif, dans l’ordre des index ;
   - une pose est périmée quand l’attribut de position, sa version, les poids de
     morph ou la fonction de lecture changent. `invalidate()` couvre tout autre
     cas ;
   - un maillage non indexé ou à plusieurs matériaux garde le raycast natif.
3. **`AvatarSurface.firstHit()`**, appelé par `Studio.hit()` :
   - le rayon est d’abord borné à la distance de la peau, puis l’avatar est
     parcouru comme avant ;
   - rien de plus lointain que la peau ne peut être la première intersection.
     Le résultat de `intersectObject(root, true)[0]` est donc inchangé, y
     compris l’ordre de parcours à distance égale ;
   - `raycaster.far` est rétabli dans un `finally`.

## Preuves

| Contrôle | Résultat |
| --- | --- |
| `tests/posed-picking.test.ts`, version lourde (neuf visages × 243 rayons × 8 poses : neutre, trois poses du rig, morphologie extrême, retour, plage partielle) | 0 écart sur le tableau complet des intersections (triangle, distance, point, UV0, UV1, normale, barycentriques), comparé par `Object.is` ; moins de 2 % des triangles testés |
| Même fichier, version livrée (grille complète sur le visage neutre, réduite sur les huit autres) | Réussi dans la suite, sans délai allongé |
| Sans rig : poids de morph natifs, lecture native rétablie | Réussi |
| `firstHit()` contre le parcours complet, écran devant le visage et panneau derrière la tête | Même première intersection ; le panneau arrière n’est plus testé du tout |
| `tests/hair-fibres-dense.test.ts` (hiérarchie des cheveux, deux signes de flexion, plage partielle) | Réussi |
| Studio réel, `scripts/picking-ab-drive.mjs`, 96 rayons × 5 coupes (Carré, Longues lisses, Afro, Pixie, Sans cheveux) | 0 écart sur la première intersection |
| `tsc --noEmit` | Réussi |
| Suite complète, `--maxWorkers=1`, charge de 30 à 60 | 1 702 réussis, 34 en échec sur 1 736 : tous des dépassements du délai de 5 s, dans cinq fichiers (bijoux, sourcils) |
| Relance de ces cinq fichiers avec `--testTimeout=180000` en ligne de commande | 312 sur 312 |

Ce n’est pas une suite complète au vert en un seul passage. Les fichiers `avatar-surface` et `hair-fibres-dense`,
qui avaient aussi dépassé leur délai lors d’un passage ciblé, passent à la relance (44 sur 44).

La version lourde a tourné une fois, en 15 minutes sous charge. Elle n’est pas
livrée telle quelle : la référence native coûte une dizaine de millisecondes par
rayon.

## Mesures

**Coût d’un rayon dans le studio réel** (ancien et nouveau chemin alternés dans
la même page, serveur de dev, charge de 33) :

| Coupe | Avant | Après | Rapport |
| --- | ---: | ---: | ---: |
| Carré | 20,6 ms | 3,1 ms | × 7 |
| Longues lisses | 34,0 ms | 3,7 ms | × 9 |
| Afro | 20,5 ms | 4,5 ms | × 5 |
| Pixie | 19,9 ms | 2,8 ms | × 7 |
| Sans cheveux | 6,0 ms | 0,08 ms | × 78 |

La grille comprend un tiers de rayons qui passent à côté de la tête. Ceux-là ne
peuvent pas être bornés par la peau et gardent le coût des cheveux.

**Peinture complète** : deux bundles de production figés de cette branche, au
commit `b2937ac` puis avec ce lot, alternés par `perf-qualification-run.sh`.
Deux tours, 15 s par phase, charge de 23 à 43, médiane des deux tours.

| Peinture | Avant | Après |
| --- | ---: | ---: |
| Full HD : images/s moyennes | 20,2 | 57,0 |
| Full HD : 1 % low | 1,8 | 20,0 |
| Full HD : pinceau → GPU terminé, médiane / p95 | 174 / 476 ms | 33 / 93 ms |
| 1440 × 900 Retina : images/s moyennes | 27,9 | 51,7 |
| 1440 × 900 Retina : 1 % low | 3,3 | 17,4 |
| 1440 × 900 Retina : pinceau → GPU terminé, médiane / p95 | 152 / 367 ms | 34 / 51 ms |
| Échantillons de pinceau traités en 15 s | 531 à 582 | 912 à 964 |

Aucune erreur de page, et 15 à 22 gestes enregistrés par passage dans les deux
variantes.

## Limites

- **Charge du Mac** : de 23 à 43 pendant les mesures. Les écarts entre variantes
  d’un même tour sont fiables, pas les valeurs absolues. Les objectifs du cahier
  (1 % low ≥ 40, pinceau ≤ 50 ms p95) ne sont ni validés ni invalidés ; la
  qualification sur machine calme reste à faire.
- **Tâches longues** : il en reste 150 à 265 ms par tranche de 15 s en peinture.
  Elles ne viennent plus du lancer de rayon. La réservation d’un calque au
  premier contact (piste 9) reste l’hypothèse à vérifier.
- **Cheveux animés** : leurs boîtes couvrent toujours toutes les flexions
  signées. Un rayon qui ne touche pas la peau teste encore toutes les mèches
  proches de sa trajectoire.
- **Autres appelants** : `firstHit()` ne sert qu’à `Studio.hit()`. Un code qui
  lit toutes les intersections doit continuer d’appeler `intersectObject`.
- **Checkout principal** : ce lot n’y est pas. Son `studio.ts` porte des
  modifications non commitées (piste 1, survol) qui touchent la même zone.
