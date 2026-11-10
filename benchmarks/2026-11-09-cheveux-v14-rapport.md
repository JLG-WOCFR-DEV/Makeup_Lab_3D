# Cheveux : grain, halo et racines — 9 novembre 2026

Deuxième lot issu de `2026-11-09-cheveux-references-pistes.md`, après `hair-shading-v13`. Il traite **R5** (grain sombre dans la masse) et une partie de **R4** (halo gris, lisière foncée). Il s’agit d’un réglage de rendu, hors MakeupLook, hors projet et sans effet sur l’étude ; aucun asset n’a été réécrit et la géométrie des fibres est inchangée.

## Diagnostic

Banc `hair-realism-proof` avec le nouveau mode `?probe=` : une même pose, rendue à pleine résolution pour chaque variante. Variantes testées sur long lisse, vue ¾, Studio doux, brun : v3, v4, v5, v9, v13, ombre profonde coupée (`bypass`), densité 200 % (`dense`), fibres à 0 % (`nofibre`).

- **Points noirs** : présents en v13, `dense` et `nofibre`, absents en v3–v9 et en `bypass`. Ils viennent donc des cartes et de l’**auto-ombrage par la carte d’opacité profonde**, pas des fibres ni de la couverture.
  - Le défaut se voit depuis v10 : la lumière volumique applique `exp(−extinction · opacité)` sans le remplissage de diffusion avant de v9.
  - La carte (512² depuis v6) est lue une seule fois, au plus proche, avec une marge de 0,18 unité. Le front d’une mèche voisine plus proche de la lumière assombrit des fragments isolés : c’est une acné d’ombre classique.
- **Halo gris** : absent en `nofibre`. Il vient des fibres géométriques `hair-fibres-v2`, décollées de 0,15 à 1,2 mm des cartes. Sur la silhouette, ces tubes sous le pixel se mélangent au fond clair et forment une coque régulière.

## `hair-shading-v14`, « Fibres · ombres lisses »

v14 reprend v13 et partage ses matériaux. Ses nœuds sont choisis par `select` : le retour à v13 ne change aucun octet.

- **Auto-ombrage filtré** : 4 lectures sur un disque de Vogel fixe de rayon 1,5 texel, sans rotation par pixel pour ne pas recréer de grain, avec une marge de 0,45. Seuls les matériaux volumétriques sont touchés ; la peau et les modèles antérieurs gardent leur lecture.
- **Frisottis moins nombreux** : parmi les fibres dont la graine vaut au moins 0,55 (les plus décollées, le décollement étant proportionnel à la graine), deux sur trois sont retirées.
  - Règle entière sur la graine quantifiée en Uint16 : `k ≥ 36 044` et `k mod 3 ≠ 0`.
  - La même règle s’applique au rendu (`Discard`), à la couverture de l’ombre profonde et au picking CPU des fibres (`thinnedFlyaway`). Une fibre invisible ne protège plus le visage du pinceau et ne projette pas d’ombre.
  - Aucune géométrie n’est reconstruite.
- **Racines moins sombres** : surcroît de mélanine aux racines ramené de 25 à 12 %. La lisière n’est plus soulignée d’un trait foncé.
- Les curseurs de couleur v13 (`hair-color-v1`) restent disponibles en v14.

Préférence `makeup-lab.hair-shading.v10` : un v13 mémorisé sous v9 et un v12 sous v8 adoptent v14, et une comparaison explicite reste respectée. Le repli du studio sans option reste v12 pour les anciens bancs. Un changement entre v13 et v14 invalide l’ombre profonde par le chemin existant des modèles « gros plans ».

## Contrôles

Mesures dans `2026-11-09-cheveux-v14-mesures.json` ; planches dans `output/hair-v14-proof/` (non versionné).

| Moteur | Peinture | Pause | Retour v13 | Retour v14 | v13 ≠ v14 | Champs |
| --- | --- | --- | --- | --- | --- | --- |
| WebGPU | WebGPU compute | 0 octet | 0 | 0 | 199 946 octets | inchangés |
| WebGPU | CPU | 0 | 0 | 0 | 199 946 | inchangés |
| WebGL2 | CPU | 0 | 0 | 0 | 202 005 | inchangés |

Planches long lisse et carré bouclé, Studio doux et contre-jour, brun et blond, plus le diagnostic ci-dessus et une vue de face de la lisière. Appréciation visuelle :

- les points noirs de la masse disparaissent ;
- le halo de la silhouette s’allège ;
- le blond s’éclaircit légèrement à l’intérieur de la masse ;
- moins de traits foncés parasites sur le front.

Coût en 1080p (long lisse, Studio doux, quatre blocs alternés, 16 images mesurées après 8 de chauffe) : médiane des médianes **22,2 ms en v13 et 22,4 ms en v14**, 33 appels de dessin. L’écart reste dans le bruit d’un Mac partagé avec d’autres projets.

Tests : `hair-flyaways.test.ts` (3) est nouveau ; la liste des modèles et les migrations sont mises à jour.

- Suite complète sur un Mac chargé : 1 597 réussis, 47 échecs, tous des dépassements de délai de 5 s ou de 10 s sans aucune erreur d’assertion, plus la sonde `zz-probe-lips.test.ts` d’une autre session.
- Les huit fichiers concernés (bijoux, sourcils, crâne, calques, fibres denses), relancés seuls avec `--maxWorkers=1 --testTimeout=120000 --hookTimeout=120000` en ligne de commande, sans changer la configuration : **353 réussis sur 353**.
- `npm run build` réussit.

## Ce qui reste de R4

- **Baby hairs et densité progressive à l’implantation** : pas encore faits. Ils demandent une nouvelle répartition des fibres (par exemple `hair-fibres-v3`), avec des cheveux courts prioritaires au front et aux tempes, et la requalification des hashes de géométrie. Le mode « Lisière · précédent » en possède déjà une forme simple.
- **Frisottis plus longs et courbés** : même chantier de géométrie.
- Une marche de carte reste visible à la tempe de certaines coupes : c’est une limite d’asset.
- La marge d’auto-ombrage plus large peut alléger un peu les ombres internes très fines ; aucune perte de volume n’a été vue sur les planches.
