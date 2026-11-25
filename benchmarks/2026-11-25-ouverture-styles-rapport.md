# Ouverture d'un style — 25 novembre 2026

Mesure : `scripts/perf-open-style-drive.mjs` (jalons, tâches longues, relectures GPU, empreinte SHA des champs, profil CPU avec `PROFILE=1`). Chrome sans écran, WebGPU, 1440 × 900 @1,5, bundles figés non minifiés en alternance, charge 3 à 4, réseau local.

## Causes

1. Le cache d'annulation relisait et validait tous les champs à 23–33 frontières pendant le rejeu (2,1 Go et 2,3 s de validation sur le soft glam). Une entrée pèse 73 Mio, le budget 64 : tout était jeté.
2. `captureNeutral()` des sourcils calculait aussitôt les champs de morphologie : un gel de 2,1 s après le rejeu.
3. Minuteurs : 4 ms d'attente imposée entre tranches de 3 ms (`FaceShape.warmup()`, 1,9 s) et entre tranches de rejeu.
4. `contactProfile` recréé à chaque cellule, aire d'empreinte recalculée pour chaque calque et chaque passe de l'estompeur.
5. DialKit 2.2 photographie toute la page (environ 0,5 s) pour la vignette de sa galerie de versions. (Correction : la barre « Save version » est visible, voir le rapport des bijoux du même jour.)

## Corrections

- `replaySuffix` ne lit que les dernières frontières que le budget gardera (`checkpointBytes`), état final du cache inchangé.
- `captureNeutral()` ne fige que le neutre ; les champs s'en déduisent plus tard à l'identique, dans les temps morts (`warmupIdle`).
- `warmup()` par tâches postées ; rejeu d'ouverture cadencé par l'achèvement GPU (`pacedReplayYield`, deux tranches en vol). Annuler et rétablir gardent le minuteur.
- Profil et aire d'empreinte calculés une fois (mêmes opérations, mêmes bits).
- `RenderDials` : élément masqué `.dialkit-appshot`, seul moyen offert pour retenir la photo. À revérifier à chaque mise à jour de DialKit.

## Résultats

| Navigation → interactif | Avant | Après |
| --- | ---: | ---: |
| Soft glam (deux passages) | 13,4 / 13,9 s | 6,0 / 6,0 s |
| Old Hollywood | 13,6 s | 6,2 s |
| Douyin | 11,4 s | 5,9 s |
| Smoky | 9,9 s | 5,4 s |
| Latte | 9,2 s | 4,7 s |
| Clean girl | 7,0 s | 4,8 s |

Soft glam : tâches longues 7,1–7,3 → 2,7 s, plus longue 2,1 → 0,38 s ; relectures 2,1 Go → 155 Mo ; pendant le rejeu, p95 entre images 83 → 17 ms. Quantité, matière et réserve d'outil identiques (SHA) sur les six styles.

## Limites

- Un passage par style hors soft glam, un seul visage, réseau local : les 54 Mio du premier téléchargement ne sont ni réduits ni mesurés sur le Site.
- WebGL2 et référence CPU : gains de morphologie et de calcul seulement, non mesurés ; leurs captures de cache restent entières.
- Une étude de plus de 64 Mio n'a toujours aucun point de reprise : annuler le soft glam rejoue tout, 2,3 s (rétablir 2,2 s ; avant non mesuré).
- Pire cas : modifier le visage dès l'ouverture fige environ 1,0 s (1,8 s avant).
- Une seconde préparation de rendu (environ 0,7 s) suit encore le changement de cils d'un style.
