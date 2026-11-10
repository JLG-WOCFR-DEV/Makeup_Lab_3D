# three r188dev : peinture WebGPU rétablie — 10 novembre 2026

Défaut trouvé par la qualification de performance du checkout principal
(`benchmarks/2026-11-10-qualification-performance-rapport.md`, § 4), corrigé sur
cette branche à la demande de l’utilisateur.

## Défaut

Depuis r187 (#34813), `renderer.compute(node, dispatchSize)` lève une erreur
quand `node` a été créé par `compute(count)` :

```
THREE.Renderer: A dispatch size cannot be passed to "renderer.compute()" for nodes created with "compute( count )". Use "computeKernel()" instead.
```

Deux appels du studio passaient encore une taille de dispatch :

- `gpu-paint.ts`, `applyStamp()`, sur chaque empreinte de dépôt ou
  d’estompage : `(x1 − x0 + 1) × (y1 − y0 + 1)` pour le dépôt, `1` pour
  l’estompage ;
- `gpu-pickup.ts`, `stamp()`, sur les cinq noyaux de transfert de
  l’estompeur : blocs, `1`, blocs, `1`, cellules.

**Effet en r188dev**, mesuré le 10 novembre : la peinture lève une erreur à
chaque échantillon sur WebGPU compute. Le geste entre dans le look, mais aucun
dépôt n’atteint les champs GPU, qui font autorité. Les bancs suivants ne l’ont
pas vu, car aucun ne peint sur WebGPU :

- la suite Vitest, qui ne lance pas de noyau WebGPU ;
- `three-ab-drive.mjs` ;
- `three-init-drive.mjs`.

CPU sur WebGPU et WebGL2 ne passent pas par ces noyaux.

## Correction

Les noyaux gardent `compute(count)`. Avant chaque appel, le studio règle
`kernel.count` sur la taille voulue au lieu de la passer à `renderer.compute()`.

- **WGSL** : la borne `if (instanceIndex >= count) return;` lit un uniforme
  (`countNode`, mis à jour depuis `count`). Le code généré ne change donc pas.
  C’est vrai par construction ; le WGSL n’a pas été relevé.
- **Dispatch** : le backend dimensionne le dispatch depuis `count`, ce qui
  donne la même taille qu’en r186.
- **Threads supplémentaires** : ceux au-delà de la taille demandée (arrondi à
  64) sortaient déjà sans effet observable.
  - Le dépôt borne ses threads à `cropWidth × cropHeight` et le retrait à
    l’empreinte (`withCell`).
  - Les blocs au-delà de `blockCount` n’écrivent que des poids et des requêtes
    que `reduceWeight` et `budget` ne relisent jamais (boucles jusqu’à
    `blockCount`).
  - Ils retournent maintenant plus tôt, mais les valeurs lues ne changent pas.

`computeKernel()` n’a pas été retenu. Il retire la borne du WGSL : le code
change, et sans aucun gain.

Fichiers modifiés : `apps/web-studio/src/gpu-paint.ts` et
`apps/web-studio/src/gpu-pickup.ts`. Aucun solveur, format, constante ou modèle
versionné n’est modifié.

## Preuves (r188dev `8389fc1`, Chrome for Testing 156 sans écran, WebGPU Apple)

| Contrôle | Sans correction | Avec correction |
| --- | --- | --- |
| `pickup-qualification.html` (dépôts, prélèvement et redépôt poudre / crème / gloss, GPU contre CPU) | **Échec** : l’erreur ci-dessus | Réussi. Champs à 2,4·10⁻⁷, réserves à 10⁻¹², couleur et surface à 0 |
| `density-qualification.html` (atlas adaptatif, 18 calques, 10 gestes) | — | Réussi. Champs à 1,2·10⁻⁶, composition alpha et KM à 0, peau à 0 |
| `history-proof.html` (40 gestes, 5 nettoyages, 1 860 ticks, annuler / rétablir) | — | Réussi, égalité au bit près exigée par le banc |
| `layer-allocation-drive.mjs` : WebGPU, CPU sur WebGPU, WebGL2 (studio réel, calques au premier contact, pointeur) | — | Réussi sur les trois moteurs : 4 calques au départ, champs et réserve intacts |
| Bundle de production figé, `perf-qualification-drive.mjs` 1280 × 800 | Erreur de page à chaque passage | Aucune erreur de page, 23 gestes, 476 échantillons de pinceau |
| `tsc --noEmit` | — | Réussi |

Le contrôle « sans correction » a été fait sur le même serveur : correction
retirée, banc relancé, correction réappliquée depuis le correctif enregistré.

## Limites

- **Charge du Mac** : de 58 à 380 pendant les preuves. Aucun chiffre de
  performance de peinture r188dev n’est donc publié. Les séries alternées
  r186 / r188dev de la qualification restent à refaire sur machine calme, avec
  ce correctif.
- **Comparaison r186 / r188dev** : les bancs comparent GPU et CPU dans une même
  version. L’égalité au bit près des champs GPU entre r186 et r188dev reste à
  prouver avant la fusion (lot R0 du plan).
- **Rien n’est commité** sur cette branche.
