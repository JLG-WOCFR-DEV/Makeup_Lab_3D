# Mise à jour des dépendances — 21 novembre 2026

Point de départ `ca7f9d2`. Le dépôt contient deux manifestes npm, à la racine et dans `apps/web-studio`. Les modules de `packages/` n’ont pas de manifeste npm.

Les dates UTC proviennent du registre npm (`npm view <paquet> time --json`). La sélection utilise les versions stables de la ligne de publication courante, jusqu’au 7 novembre inclus, et les inscrit en versions exactes.

| Paquet | Version précédente | Version retenue | Publication UTC |
| --- | --- | --- | --- |
| `@mediapipe/tasks-vision` | 1.1.1 | 1.2.2 | 3 novembre |
| `@types/node` | 26.6.5 | 26.6.6 | 28 octobre |
| `@types/three` | 0.186.0 | 0.187.0 | 30 octobre |
| `@vitejs/plugin-react` | 6.1.2 | 6.2.1 | 2 novembre |
| `vite` | 8.3.5 | 8.3.6 | 5 novembre |
| `vitest` | 5.0.5 | 5.1.0 | 2 novembre |
| `dialkit` | 2.0.2 | 2.2.0 | 7 novembre, 22 h 05 |
| `lucide-react` | 1.61.0 | 1.70.0 | 6 novembre |
| `motion` | 14.1.0 | 14.10.1 | 6 novembre |
| `three` | 0.186.1 | 0.187.0 | 30 octobre |

| Paquets conservés | Version | Publication UTC | Motif |
| --- | --- | --- | --- |
| `@types/react`, `@types/react-dom` | 19.3.0 | 9 septembre | Dernières stables admissibles |
| `ajv` | 8.20.0 | 24 avril | Dernière stable admissible |
| `fflate` | 0.8.3 | 16 mai | Dernière stable admissible |
| `typescript` | 7.0.2 | 8 juillet | Dernière stable admissible |
| `react`, `react-dom` | 19.3.1 | 14 octobre | Dernières stables admissibles |
| `@ui-sdk/core`, `@ui-sdk/react` | 0.1.0-beta.10 | 18 novembre | Versions en place conservées comme demandé, en attendant une décision sur l’application de la règle à ces deux bêtas |

Le verrou a été régénéré avec npm 11.20.0 à partir du verrou de base, avec `npm install --package-lock-only --before=2026-11-07T23:59:59.999Z --no-audit --no-fund`. npm applique aussi la date aux dépendances transitives qu’il résout à nouveau. Vite 8.3.6 résout ainsi Rolldown 1.2.16 et PostCSS 8.5.32. Les deux bêtas déjà verrouillées ont été conservées.

## Three.js et peinture WebGPU

Le correctif de `1e1a7f6` est repris sur le dépôt, l’estompe et le prélèvement historique, puis étendu au prélèvement sur plusieurs calques. Les appels calculent la même taille et la renseignent sur `ComputeNode.count` avant `renderer.compute()`. Les noyaux conservent leur borne d’invocations et les étapes de réduction gardent leur ordre.

## Empreintes des champs GPU

`scripts/gpu-field-fingerprint.html` a tourné via `scripts/hair-realism-drive.mjs` dans Chrome for Testing 156.0.8078.4 sans écran, sur WebGPU Apple/Metal. Les mêmes gestes synthétiques ont été rejoués sur `ca7f9d2` avec Three 0.186.1, puis sur ce lot avec Three 0.187.0.

| Cas | Scalaire | Matière | Réserves |
| --- | --- | --- | --- |
| Prélèvement 128², état initial | = | = | = |
| Prélèvement et redépôt des trois produits | = | = | = |
| Cent transferts supplémentaires | = | = | = |
| Atlas adaptatif, séchage jusqu’au tick 160 | = | = | = |
| Atlas adaptatif, étalement actif | = | = | = |
| Prélèvement 1024² à trois rayons | = | = | = |
| Dépôt continu sur deux calques, joue et teint | = | = | = |
| Estompe continue sur ces mêmes calques | = | = | = |

Les 24 paires d’empreintes SHA-256 concordent. Le cas continu utilise un atlas de base 256², un aller-retour synthétique sur 15 points, le kabuki au dépôt et l’estompeur au retour. Il confirme que les deux calques reçoivent du film et que la réserve d’estompe se remplit. Les deux exécutions des bancs sont sans erreur WebGPU. Les 39 empreintes du WGSL généré diffèrent entre les révisions. Ces mesures couvrent les tampons sur cette machine et ces gestes.

Preuves locales sous `output/gpu-field-fingerprint/`. Les fichiers `fp-r186.json` et `fp-r187.json` contiennent les six cas historiques. `continuous-r186.json` et `continuous-r187.json` décrivent le dépôt et l’estompe sur deux calques.

## Vérifications Portly

| Contrôle | Job Portly | Résultat |
| --- | --- | --- |
| Régénération du verrou avec date limite | `tmp_b99a05e5` | Réussie |
| `npm ci --no-audit --no-fund` | `tmp_d33e6c30` | Réussie |
| `npm run typecheck` | `tmp_3bc86571` | Réussi |
| `npm run build` | `tmp_6822f272` | Réussi, avertissement Vite sur la taille du chunk principal |
| Fixture `studio-render-frame.test.ts` sur `ca7f9d2` | `tmp_d32fa657` | Échec reproduit, la fixture fournit `pipeline` et `StudioLighting.render()` lit `pipelines[0]` |
| Première suite complète `npm test -- --maxWorkers=1` | `tmp_3c527d9d` | 1 766 réussis sur 1 785. 17 échecs de fichiers locaux manquants, un dépassement de délai sur Asha et la fixture de rendu déjà en échec |
| Tests des fixtures locales rétablies | `tmp_0dc66156` | 48 réussis dans les trois fichiers qui lisent les masques de coiffure, le GLB de bijou et le look historique v0.1 |
| Diagnostic du dépassement de délai des bijoux sur Asha | `tmp_525376ac` | 1 réussi avec `--testTimeout=15000` sur ce cas uniquement |
| Suite complète avec les fixtures locales, `npm test -- --maxWorkers=1 --reporter=dot` | `tmp_bf7ec9b4` | 1 784 réussis sur 1 785, 119 fichiers sur 120. Seul échec, la fixture de rendu déjà en échec sur la base. Durée 369 s |
| Empreintes GPU historiques r186 / r187 | `tmp_bffb32a0` / `tmp_b26b6b83` | 6 cas identiques |
| Empreintes GPU du parcours multi-calques r186 / r187 | `tmp_b8131396` / `tmp_d62d2e23` | 2 étapes identiques |
| Studio de production et DialKit, Chrome sans écran | `tmp_ab6c1187` | Studio rendu, « Ombres de contact » désactivable et mémorisé, cibles ≥ 44 px, aucune requête Google Fonts ni erreur de page |

Les serveurs temporaires des preuves (`tmp_aebcbd0e`, `tmp_a1583f9b`, `tmp_5cb9536e`) ont été arrêtés après usage. Les avatars et les fixtures de test sont accessibles par des liens locaux dans les répertoires ignorés `public/assets/avatars/`, `assets-source/` et `output/`.

Le passage de diagnostic sur la base (`tmp_67a14921`) a aussi rencontré le dépassement du délai de cinq secondes sur Asha avant d’être arrêté. Ce test passe dans la seconde suite avec le délai standard. La sonde `tests/zz-probe-lips.test.ts` était absente du worktree.
