# Qualification de performance — outillage et premières séries, 10 novembre 2026

Lot P0 de `PLAN_AMELIORATION_2026-11-10.md`. Ce rapport livre le **pilote de
qualification**. Il donne aussi une première série, **non qualifiante** : le Mac
était saturé pendant toutes les mesures (charge moyenne de 24 à 196 pour
10 cœurs, une quinzaine de sessions actives sur d’autres projets). Les objectifs
du cahier (60 img/s médiane, 1 % low ≥ 40, retour pinceau ≤ 50 ms P95) ne
peuvent être ni validés ni invalidés à partir de ces chiffres. Il faut relancer
la même série sur une machine calme, charge < 4.

Les mesures ont aussi révélé un **défaut bloquant sur la branche
`claude/three-r188`** (§ 4).

## 1. Outillage livré

| Fichier | Rôle |
| --- | --- |
| `scripts/perf-qualification.vite.config.mjs` | Bundle de **production** figé. Seule différence avec `npm run build` : `window.__makeupLab` reste exposé. `PERF_ROOT` fige une autre branche (un worktree) avec le même pilote. |
| `scripts/perf-static-serve.mjs` | Serveur statique 127.0.0.1 : le bundle, puis le dossier `public` du studio. Lancé via `portly temp`. |
| `scripts/perf-qualification-drive.mjs` | Pilote : chargement, 5 s de préchauffage, puis repos, rotation au clic droit et peinture continue sur la joue, 20 s chacun par défaut. |
| `scripts/perf-qualification-run.sh` | Série alternée : tours × {Full HD densité 1, 1440 × 900 Retina densité 2} × variantes, une seule page WebGPU à la fois. |
| `scripts/perf-qualification-summary.mjs` | Médiane des tours par variante, taille et phase, en tableaux Markdown. |

### Ce que mesure le pilote

- **Images** : intervalles `requestAnimationFrame` → médiane, moyenne,
  p95 / p99, **1 % low** (img/s moyennes du 1 % d’intervalles les plus longs),
  nombre d’images au-delà de 33 ms.
- **`Studio.frame()`** instrumenté par surcharge d’instance (aucun fichier du
  studio modifié), qui donne :
  - le temps CPU de l’image ;
  - les appels de dessin, passes et calculs de l’image (`info.autoReset = false`,
    `drawCalls` / `frameCalls`), et les triangles ;
  - la fin du travail GPU de l’image, par `device.queue.onSubmittedWorkDone()`.
- **Latence du pinceau** : chaque `pointermove` / `pointerdown` bouton enfoncé
  est daté (`event.timeStamp`), puis apparié à la première image commencée après
  sa réception. On en tire deux délais :
  - événement → début de l’image ;
  - événement → **GPU terminé**.

  La composition de Chrome et l’affichage, soit environ une image de plus, ne
  sont pas inclus. Les mouvements sont envoyés par CDP **sans attendre
  l’aller-retour**, toutes les 8 ms environ. Une première version attendait
  chaque mouvement et plafonnait à une dizaine d’échantillons par seconde sous
  charge.
- **Chargement** : temps jusqu’à l’interactivité (`snapshot.interactive` et un
  produit actif), octets par type, tâches longues.
- **Mémoire** :
  - `performance.memory`, qui inclut les tampons ;
  - `Runtime.getHeapUsage` (tas V8 seul) ;
  - échantillonnage des allocations vivantes par fichier source ;
  - `renderer.info.memory.total`, estimation des ressources GPU par three.

  L’échantillonnage ne voit pas les `ArrayBuffer` : il ne suffit pas pour
  répartir la mémoire entre champs, morphs et cheveux. Il faudra un instantané
  de tas sur machine calme.

### Mode d’emploi

```bash
# 1. Figer le bundle (checkout courant)
portly temp "PERF_OUT=output/perf-qualification/dist-<id> npx vite build --config scripts/perf-qualification.vite.config.mjs" --timeout 15m
# 2. Le servir
portly temp "node scripts/perf-static-serve.mjs 5250 output/perf-qualification/dist-<id> apps/web-studio/public" --port 5250 --timeout 3h
# 3. Série (ajouter d'autres variantes nom=url pour un A/B alterné)
portly temp "zsh scripts/perf-qualification-run.sh output/perf-qualification/<série> 20 2 r186=http://127.0.0.1:5250/" --timeout 90m
node scripts/perf-qualification-summary.mjs output/perf-qualification/<série>/r186
```

## 2. Conditions

- Ligne du checkout principal : `codex/trousse-pinceaux-3d` à `e820e72`, plus le
  travail non commité d’autres sessions. Empreinte du diff : `4ec6d94`, dans le
  nom du bundle. Three 0.186.1, build de production.
- Chrome for Testing 156 sans écran, profil vierge, WebGPU sur GPU Apple.
  Réglages par défaut du studio : MetaHuman Neutre, Ring light, cheveux par
  défaut.
- Aucun accès à l’étude IndexedDB de l’utilisateur : profil isolé et aucun
  Enregistrer.
- Charge moyenne au départ de chaque passage : de 24 à 196 (`loadAverageStart`
  dans chaque JSON).

## 3. Premiers chiffres, ligne principale en r186 (indicatifs)

Le passage le moins chargé (Full HD, charge 24) a été fait avec la première
version du pilote, qui envoyait 12 échantillons de pinceau par seconde.

| Phase | img/s moyennes | 1 % low | p99 | Tâches longues | CPU frame p95 | Pinceau → GPU terminé, p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Repos | 60,0 | 59,5 | 16,8 ms | 0 | 1,6 ms | — |
| Rotation | 59,6 | 37 | 16,8 ms | 163 ms | 2,0 ms | — |
| Peinture | 47,4 | 13,2 | 50 ms | 1 565 ms / 20 s | 2,6 ms | 59 / 89 ms |

Sur les autres passages, plus chargés (charge de 55 à 196), toutes les valeurs
se dégradent sans rapport avec le studio. Au-delà d’une charge de 100, la
latence du pinceau atteint 0,4 à 1,5 s.

Ce qui reste vrai d’un passage à l’autre :

- **Chargement en production** : 53 Mio transférés, contre 105 en dev le
  8 novembre, dont 35 Mio de PNG. 44 requêtes au lieu de 273. Interactif en 6 à
  8 s sous charge. De 2,5 à 4 s de tâches longues, la plus longue de 0,5 à
  1,1 s. Le JavaScript de production pèse 5,7 Mio.
- **Mémoire** : de 340 à 420 Mio selon `performance.memory` en production,
  contre 580 à 630 Mio de tas en dev le 8 novembre. Le tas V8 seul fait environ
  40 Mio : l’essentiel est dans les tampons typés. three estime ses ressources
  GPU à 442 Mio en Full HD et 455 Mio en Retina, avec 32 géométries et
  46 textures.
- **Tirages par image** : 29 appels de dessin et 7 passes au repos, 36 appels en
  peinture ; de 0,7 à 1,1 million de triangles.
- **CPU de `Studio.frame()`** : p95 inférieur à 3 ms dans toutes les phases.
  Hors événements, le fil principal n’est pas le goulot d’étranglement d’une
  image.
- **La peinture produit des tâches longues** : de 1,5 à 3,4 s par tranche de
  20 s, alors que le CPU de l’image reste bas. Le coût se trouve donc dans les
  gestionnaires d’événements (handler p95 de 16 à 28 ms) et dans les tâches
  hors image. Hypothèses à confirmer par un profil sur machine calme :
  - les lancers de rayon de la piste 2 ;
  - la réservation d’un calque au premier contact (remplacement du moteur, la
    pause de la piste 9).

  C’est ce qui fait tomber le 1 % low à environ 13 img/s.
- **Même au passage le moins chargé**, la peinture manque deux objectifs :
  1 % low de 13 au lieu de 40 minimum, et pinceau p95 de 89 ms au lieu de
  50 ms maximum.
- **Repos et rotation en Full HD** : le repos atteint les objectifs. La rotation
  les manque de peu (1 % low de 37).

## 4. Défaut trouvé sur la branche `claude/three-r188` (r188dev)

La même série a tourné en alternance sur un bundle figé de `claude/three-r188`
(`852b68b`, three `0.188.0-dev.20261109.8389fc1`). Chaque passage enregistre une
erreur de page pendant la peinture :

```
THREE.Renderer: A dispatch size cannot be passed to "renderer.compute()" for nodes created with "compute( count )". Use "computeKernel()" instead.
```

- **Cause** : depuis r187 (#34813), passer une taille de dispatch à
  `renderer.compute()` lève une erreur pour un nœud créé par `compute(count)`.
  Deux appels du studio le font encore :
  - `apps/web-studio/src/gpu-paint.ts:461`, dépôt et estompage :
    `renderer.compute(kernel, (x1 - x0 + 1) * (y1 - y0 + 1))` ;
  - `apps/web-studio/src/gpu-pickup.ts:127`, transferts du prélèvement par blocs.
- **Effet probable** : le geste est enregistré dans le look (25 à 41 gestes par
  passage), mais l’erreur survient au moment d’envoyer le calcul GPU. Le dépôt
  n’atteint donc vraisemblablement pas les champs GPU, qui font autorité. Les
  1 685 tests de cette branche ne l’ont pas vu, parce qu’ils ne lancent pas de
  noyau WebGPU. Le banc `three-ab-drive` de la branche ne peignait pas.
- **Conséquence pour ce rapport** : les chiffres de peinture de r188dev
  (moins de tâches longues, latence plus basse) **ne sont pas comparables**, car
  le travail de dépôt n’a pas lieu. Repos et rotation restent comparables, mais
  sous une charge de 87 à 196 ils ne départagent pas r186 et r188dev.
- **Corrigé le 10 novembre sur `claude/three-r188`** (non commité) : voir
  `benchmarks/2026-11-10-three-r188-dispatch-rapport.md` dans ce worktree.
  `kernel.count` est réglé avant `renderer.compute(kernel)`, ce qui garde le
  WGSL inchangé. Prélèvement, densité, historique et `layer-allocation-drive`
  passent sur les trois moteurs. Le passage sans correction échoue comme
  attendu.
- **Démarche initialement prévue** :
  - passer les noyaux à taille de dispatch variable par `computeKernel()` ;
  - prouver que le WGSL des noyaux et les champs restent identiques au bit près
    à r186 (`density-qualification`, `pigment-qualification`, `history-proof`,
    `layer-allocation-drive.mjs` sur les trois moteurs) ;
  - ajouter un passage de peinture WebGPU au banc A/B de la branche.

## 5. Suites

1. Relancer la série sur machine calme (charge < 4), trois tours, r186 et
   r188dev corrigé :

   ```bash
   zsh scripts/perf-qualification-run.sh <sortie> 20 3 …
   ```

2. Ajouter à ce pilote :
   - un profil CPU de la phase peinture (le pilote du 8 novembre le faisait) ;
   - un instantané de tas.
3. Mesurer dans le panneau réel sur Retina. Le pilote sans écran force la
   densité 2, que le studio plafonne à 1,5.
4. Ne pas déclarer le P0 qualifié avant ces trois points.

## 6. Tests de référence du checkout

Suite complète `npx vitest run --maxWorkers=1`, avec la sonde
`zz-probe-lips.test.ts` exclue, sous une charge de 60 à 150 : **1 654 réussis,
39 en échec** sur 1 693, dans 14 fichiers. Tous les échecs relevés sont des
dépassements de délai de 5 s (bijoux, fibres, cuir chevelu, calques). Le
résultat de leur relance avec `--testTimeout=180000 --hookTimeout=240000` en
ligne de commande est donné ci-dessous ; la configuration n’a pas été modifiée.

**Relance fichier par fichier** : les 14 fichiers en échec passent tous, soit
**133 tests sur 133**. Ces fichiers sont `avatar-surface`, `extended-mapping`,
`extended-surfaces`, `eyelash-curvature`, `fiber-interactions-brows`,
`hair-baby-hairs`, `hair-fibres-dense`, `hair-fibres`, `hair-skull-fit`,
`jewelry-hair-response`, `jewelry-root-contact`, `jewelry-visible-contact`,
`layer-allocation` et `skin-application`.

- **Bilan** : aucune assertion n’échoue. Les 39 échecs de la suite complète
  étaient des dépassements de délai dus à la charge.
- **Ce n’est pas une suite complète au vert en un seul passage.** Une première
  relance groupée des 14 fichiers a été interrompue sans code de sortie, et son
  job a disparu de Portly. La limite mémoire globale de 6 Go est probable, mais
  non vérifiée.
