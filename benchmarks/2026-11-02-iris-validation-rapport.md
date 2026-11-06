# Relance du build et des tests des iris — 2 novembre 2026

Demande de vérification après les blocages dus au schéma de look et aux tests des cheveux. Aucun code applicatif, test, seuil ou délai modifié pendant cette relance. Le dossier contient des travaux parallèles ; les résultats ci-dessous sont ceux des exécutions indiquées.

## Résultat des corrections des iris

**14/14 tests ciblés réussis dans la suite complète** :

- `tests/eye-color.test.ts` : 5/5, palette `eye-color-v3`, palettes historiques, bleu v2 conservé, gris/vert/noisette assombris, limites de recoloration et mesure de luminance ;
- `tests/eye-shading.test.ts` : 4/4 ;
- `tests/lighting.test.ts` : 5/5.

`tests/eye-surround.test.ts` passe également (2/2). Les fichiers de couleur et de tests des iris sont restés identiques pendant cette relance. Les contrôles visuels WebGPU/WebGL2 du rapport de palette restent les preuves de rendu ; ils n’ont pas été répétés ici.

## Blocages précédents

- **Schéma v0.10 : résolu.** `packages/domain/schemas/makeup-look.v0.10.schema.json` existe et les suites chargent le domaine sans l’erreur d’import précédente.
- **Erreurs TypeScript des cheveux : résolues.** La comparaison redondante avec `none` et la variable `p` inutilisée ont disparu de `tests/hair-fibres.test.ts`.
- Fibres de cheveux : **15/16 réussis** dans la suite complète. Le cas `waves` dépasse le délai existant de 5 s (6,41 s observées). Relancé seul, il **réussit en 1,08 s**, avec le même délai de 5 s et les mêmes assertions du cas. Aucun timeout augmenté. Cette relance isolée n’efface pas l’échec du passage complet ; sa cause temporelle n’est pas établie. Le test de raycast du même fichier a évolué en parallèle, mais n’a pas été exécuté dans cette relance filtrée.

## Build

`npm run build`, via Portly `tmp_f0e18c91`, échoue à l’étape `tsc --noEmit` avec **quatre erreurs dans deux fichiers de sourcils**. Vite n’est donc pas exécuté par cette commande.

| Fichier | Erreur |
|---|---|
| `scripts/brow-cosmetics-proof.ts:174` | TS2339 : accès à `contact` sur un type de stroke historique qui ne le garantit pas |
| `scripts/brow-cosmetics-proof.ts:176` | Même accès à `contact`, contrôle du crayon |
| `scripts/brow-cosmetics-proof.ts:177` | Même accès à `contact`, contrôle du goupillon |
| `tests/brow-cosmetics-domain.test.ts:54` | TS7053 : `FaceRegion` inclut les cils, absents de la table de densité V2 indexée |

Ces deux fichiers sont restés identiques entre ce build et la fin de la vérification. Aucun changement effectué dans les sourcils pour masquer ces erreurs.

## Suite complète

Commande :

```sh
npm test -- --maxWorkers=1 --reporter=default --reporter=json --outputFile=output/iris-validation-2026-11-02/vitest.json
```

Portly `tmp_e58a0132`, démarrage à **21:16:56 Europe/Paris**, durée Vitest **219,74 s**. **332/347 tests réussis, 15 échecs dans 9 fichiers** ; 32 fichiers de tests passent.

| Fichier | Échecs | Constat |
|---|---:|---|
| `anatomy.test.ts` | 6 | Cinq assertions géométriques Aoi/Lani/Zuri déjà observées ; un timeout du trait franchissant une frontière |
| `brow-cosmetics-domain.test.ts` | 1 | Attend trois étapes à venir, en trouve deux |
| `brush-palette.test.ts` | 1 | Assertion de compatibilité d’applicateur devenue fausse |
| `catalog.test.ts` | 1 | Région `rightEyelashes` absente lors de la construction d’une grille du masque `p1-regions-v4` |
| `hair-fibres.test.ts` | 1 | Timeout `waves` ; réussite isolée décrite plus haut |
| `pigments.test.ts` | 1 | Région `rightEyebrow` absente du masque historique `p1-regions-v2` |
| `project.test.ts` | 1 | Timeout de l’archive/reprise de réserve v0.5 |
| `routine.test.ts` | 2 | Attentes d’étapes et d’erreur incohérentes avec le catalogue courant |
| `zz-probe-lips.test.ts` | 1 | Timeout de la planche de lèvres |

Quatre des quinze échecs sont des dépassements du délai de 5 s. Aucun n’est attribué à la charge de la machine sans preuve ; aucun seuil modifié. Les cinq échecs géométriques avaient déjà été documentés avant les changements de palette. Les autres résultats ne sont pas présentés comme des régressions causées par les iris.

Relance isolée : `npm test -- tests/hair-fibres.test.ts -t waves --maxWorkers=1` (avec les mêmes reporters), Portly `tmp_042a4f5f`, à 21:21:22 : 1 réussite, 15 tests non sélectionnés.

Synthèse exploitable : `benchmarks/2026-11-02-iris-validation-tests.json`. Logs et rapports bruts dans `output/iris-validation-2026-11-02/` (`build.log`, `vitest.json`, `hair-waves.json`, ignorés par git). Aucun serveur persistant modifié, aucune étude sauvegardée, aucun commit ni push.

**Conclusion : les tests des corrections des iris passent ; la validation globale du projet et le build restent en échec.**
