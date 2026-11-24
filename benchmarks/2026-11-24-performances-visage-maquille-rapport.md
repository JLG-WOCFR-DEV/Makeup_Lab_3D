# Performances sur un visage maquillé — 24 novembre 2026

## Méthode

Les mesures précédentes portaient surtout sur un visage peu maquillé. Ici : exemple soft glam (156 gestes, 39 calques), bundles de production figés, Chrome sans écran, WebGPU, rendu de 1 314 × 1 168.

- `scripts/perf-made-up-drive.mjs` : boucle arrêtée, une image à la fois, attente de la fin du travail GPU. Répétable à moins de 1 ms malgré une charge du Mac de 10 à 50. `ABLATE=1` retire un poste à la fois.
- `scripts/perf-made-up-pixels.mjs` : écart d'image entre deux bundles, pose figée, sans cheveux ; la référence capturée deux fois donne 0.
- `scripts/perf-paint-trace.mjs` : date chaque image sautée en peinture et les appels WebGPU voisins.
- `scripts/perf-inspection-check.mjs` : règles de la relecture différée.

## Constats

1. Le lot non commité du 22 novembre (`layer-filter-v1`, `makeup-fuzz-tint-v1`, et le travail d'autres sessions) coûtait +1 ms de face et +2,5 ms sur les yeux par rapport à HEAD `7afd955`.
2. La boucle de calques du shader de peau tournait trois fois (couleur, surface, peau), plus une fois dans la pré-passe d'occlusion, pour les pores.
3. En peinture, tous les champs (76 Mo) étaient relus toutes les 250 ms : un trou de 50 à 65 ms à chaque fois. Le mode Auto y échappait déjà, pas le bureau.

## Corrections

- `gpu-paint.ts` : une seule boucle pour les trois sorties. **Identique au pixel** (0 sur 495 444, de face et sur les yeux).
- `ao-prepass-v1` (`skin-shading.ts`, `studio-lighting.ts`) : la pré-passe d'occlusion garde la normale Epic sans pores. Écart maximal 1/255, sur 717 pixels de 495 444.
- `studio.ts`, `inspectGPU()` : pendant un appui et 0,4 s après, seules la miniature et les réserves d'outil sont lues ; champs complets au calme (toutes les 2 s si le séchage tourne). Mascara ou gel agissant sur les fibres : lecture immédiate conservée.

## Mesures

| Coût d'une image (premier quartile) | HEAD | Avant | Après |
| --- | ---: | ---: | ---: |
| De face | 12,0–12,5 ms | 12,3–13,8 ms | 9,9–10,3 ms |
| Gros plan des yeux | 19,0–19,6 ms | 21,4–21,9 ms | 15,8–16,1 ms |

| Peinture, 1440 × 900 @2, 12 s, deux passages | Avant | Après |
| --- | ---: | ---: |
| Images/s moyennes | 48,5 / 53,7 | 60 / 60 |
| 1 % low | 12 / 15 | 59,5 / 59,5 |
| Images au-delà de 33 ms | 48 / 27 | 0 / 0 |
| Pinceau → GPU terminé, p95 | 177 / 135 ms | 39 / 39 ms |

Charge du Mac de 20 à 60 pendant cette seconde série. Deux passages « avant » moins chargés (charge 7 à 10) : 54 à 56 img/s, 18 à 19 images sautées, p95 de 78 à 130 ms.

## Vérifications

- `density-qualification` et `pigment-qualification` : GPU = CPU à 0/255, champs à 1,2e-6.
- Relecture : 0 pendant un appui de teint, 1 au changement de mascara, totaux à jour, sans erreur.
- Types sans erreur. Suite complète : 1 808 réussis, 9 échecs : `zz-probe-lips` et 8 dans `jewelry.test.ts`, dont les sources étaient modifiées par une autre session pendant l'essai.

## Limites

- Le bundle « après » de peinture contient aussi des modifications partielles d'une autre session (ombres, cheveux). Celui du coût d'une image n'en contient pas.
- Un seul style, un seul visage, sans écran. Pas de mesure en 1920 × 1080, sur écran réel, sur WebGL2 ni en mode Auto mobile.
- La relecture complète existe encore au calme : environ 60 ms, une fois, 0,4 s après le relâchement. La remplacer par une réduction sur GPU reste à faire.
- `strand-groom-proof` échoue (« Relecture matière trop longue ») à HEAD comme après : banc périmé, à adapter.
- Reste dans le gros plan avant correction : occlusion ambiante environ 6 ms, fibres de cheveux 3,6 ms. La décomposition n'a pas été refaite après.

## Suite du même jour

- **Totaux par tranches** (`TileSums` dans `film.ts`, `GPUPaintAtlas.readTotals()`) : au calme, les champs sont lus par tranches de 131 072 cellules, abandonnées si un geste reprend. Additions dans le même ordre, donc totaux identiques au bit près (`tests/tile-sums.test.ts`, contrôle dans le studio). Six gestes suivis de 1,8 s de calme, deux passages : 6 sauts de 48 à 111 ms avant, 0 et 0 après. Pendant le séchage et pour les fibres, la lecture reste entière.
- **Fibres hors de la pré-passe d'occlusion** (`userData.skipAOPrepass`, cartes conservées) : environ −0,8 ms de face et −1,2 ms sur les yeux. Même page, même temps : écart moyen 0,007 et 0,019 sur 255, maximum 11 et 18, 5 pixels au-delà de 16 sur 1,5 million. La comparaison entre pages avec cheveux n'est pas exploitable : le plancher (phase du mouvement) dépasse l'écart. La pré-passe a sa propre caméra : imbriquée dans la passe principale, elle partagerait sinon la liste de rendu et arrêterait le studio.
- **Décomposition refaite** : calques 0,2 ms (7 avant) ; occlusion environ 4,7 ms ; fibres environ 4,5 ms (ces deux postes se recoupent, mesure faite avant le retrait des fibres de la pré-passe).
- **1920 × 1080, densité 1** (charge 7) : repos, rotation et peinture à 60 img/s, 1 % low 59,5, 0 image au-delà de 33 ms, pinceau p95 de 35,7 ms. Le canevas réel y mesure 1 306 × 959 : les panneaux prennent le reste.
- Coût d'une image en 1920 × 1080, premier quartile, avant la pré-passe sans fibres : de face 10,5 à 12,8 → 8,1 ms ; yeux 16,4 à 21,0 → 12,2 ms. Le GPU est partagé avec d'autres sessions : seuls les écarts alternés comptent.
- Suite complète : 1 823 réussis, 1 échec (`zz-probe-lips`). Les 8 échecs de bijoux ont disparu avec le travail de l'autre session.
- Reste : chargement du soft glam (environ 14 à 16 s jusqu'à l'interactivité, dont 8 s de tâches longues ; 54 Mio), téléphone et WebGL2 non mesurés, fibres dans la passe principale.
