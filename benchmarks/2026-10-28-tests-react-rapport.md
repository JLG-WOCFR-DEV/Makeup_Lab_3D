# Tests rapides et rendu React pur

Date : 28 octobre 2026. Branche `fiabilite-b1-b3`, après `08a24b5`. Ce lot donne suite au [bilan du 28 octobre](../BILAN_CLAUDE_2026-10-28.md) : délais dépassés en morphologie et erreur React Doctor dans `App.tsx`.

## Délais dépassés dans les tests

**Cause mesurée.** Une sonde temporaire a mesuré les coûts sur MakeupNeutral (25 095 sommets), sous une charge machine d’environ 140 :

| Opération | Durée |
| --- | ---: |
| `toEqual` sur les 5 attributs (`position`, `normal`, `tangent`, `uv`, `uv1`) | 2 283 ms |
| Égalité binaire `Buffer.equals` sur les mêmes attributs | 0,9 ms |
| Premier profil non neutre (construction paresseuse de `FaceShape`) | 1 545 ms |
| Retour au neutre | 0,8 ms |

Chaque cas de morphologie comparait six fois de grands `Float32Array` avec `toEqual`. Le premier cas payait en plus la construction de `FaceShape`. Les dépassements venaient donc de l’outil de comparaison et de cette construction, pas de la déformation.

**Correction, sans toucher aux délais ni assouplir les comparaisons :**
- `tests/same-bits.ts` : `sameBits(a, b)` vérifie le même type de tableau et l’égalité octet par octet. C’est plus strict que `toEqual`, qui ne distingue pas −0 de 0. Utilisé dans `face-shape`, `avatar-surface`, `skin-detail` et `regions` ;
- `face-shape` : la construction de `FaceShape` se fait dans `beforeAll`, une fois l’état de repos capturé. Les cas comparent ensuite au bit près le retour au neutre ;
- `face-shape` (globes et base tangentielle) et `layout` : les écarts sont calculés sur toute la boucle puis vérifiés une fois, au lieu de 25 000 à 100 000 appels à `expect`. Les bornes ne changent pas : `toBeCloseTo(1, 5)` équivaut à un écart inférieur à 5e-6, et le signe W est comparé par `Object.is`.

**Durées par test** (`--maxWorkers=1`, mesures de cette session) :

| Test | Avant | Après |
| --- | ---: | ---: |
| Morphologie, « Largeur du visage » | > 5 000 ms (échec) | 45 ms |
| Morphologie, cas le plus lent des 11 réglages | > 5 000 ms | 508 ms |
| Morphologie, globes et base tangentielle | 2 940 ms | 383 ms |
| `regions`, versions d’étude et archive | 4 045 ms | 89 ms |
| `layout`, texels sans collision | 3 016 ms | 9 ms |

La charge machine a varié entre 30 et 280 pendant ces mesures. Les trois dernières lignes ont été mesurées à charge comparable (60 puis 33), et leur gain dépasse largement cet effet. Suite complète : **188/188**, 26 fichiers ; aucun test au-dessus de 251 ms au dernier passage. Voir [les durées](2026-10-28-tests-durees.json).

Les tests de coiffure d’`avatar-surface` prennent de 0,7 à 3 s sous forte charge ; « bun » a dépassé 5 s une fois, à une charge de 76. Leur coût vient du chargement des cartes de cheveux, pas des comparaisons. Ce point n’est pas traité ici.

## Rendu React pur

React Doctor signalait une erreur `no-ref-current-in-render` : `latest.current` était modifié pendant le rendu d’`App`. Un rendu rejoué ou abandonné pouvait ainsi y laisser des valeurs jamais affichées. La synchronisation passe maintenant dans un `useLayoutEffect`, exécuté à chaque commit qui change `options`, `products`, `ready` ou `viewAngle`. Les raccourcis Diamètre et Vue avancent toujours eux-mêmes la copie, quand la répétition de touche va plus vite que React.

Vérifié dans le studio (instance locale à 127.0.0.1:5194, sans étude enregistrée) :
- six `keydown` « + » envoyés à la suite sans rendu intermédiaire font passer le diamètre de 0,046 à 0,070, soit six pas ;
- six « − » le ramènent exactement à 0,046.

React Doctor 0.9.18 local (`--no-score --json --no-parallel`) : **0 erreur et 8 avertissements**, contre 1 erreur et 9 avertissements dans le bilan. Les deux `async-await-in-loop` des cheveux restent intentionnels. Voir [le diagnostic](2026-10-28-tests-react-doctor.json).

## Vérifications

`tsc --noEmit`, suite complète 188/188 et `npm run build` (chunk 1 956,71 kB, même avertissement de taille) réussissent via Portly. Aucun code de production n’est modifié en dehors d’`App.tsx`.
