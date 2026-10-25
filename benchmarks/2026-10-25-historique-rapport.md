# Cache de checkpoints pour annuler et rétablir — 25 octobre 2026

Troisième étape de la vague 1 de `BILAN_PROPOSITIONS_2026-10-24.md`, réalisée
par Claude sur la branche `vague-1-eclairage`. Aucun modèle de matière, format de
look ou de projet ne change : `replay-cache-v1` accélère le rejeu, il ne le
remplace pas.

## Résultat

Avant ce travail, chaque annulation ou rétablissement d’une étude v0.4/v0.5
rejouait tout le journal depuis zéro. Le coût croissait avec le nombre de gestes
et la durée simulée : environ 0,55 s pour 40 gestes et 2,75 s pour 200 gestes
sur ce Mac (WebGPU).

Désormais :

- une annulation restaure le checkpoint exact le plus proche, puis rejoue
  seulement la suite : 75 à 135 ms quel que soit le nombre de gestes, le reste
  étant l’étalement du temps écoulé depuis la frontière restaurée ;
- les champs, les réserves de l’estompeur et le rapport de transfert sont
  **identiques bit pour bit** au rejeu complet, sur les trois moteurs ;
- la boucle de rendu reste fluide (écart maximal entre images de 17 à 19 ms en
  WebGPU).

La première annulation après une séance de peinture reste un rejeu complet :
elle amorce le cache. Ouvrir un journal JSON v0.4/v0.5 l’amorce aussi.

## Modèle `replay-cache-v1`

`packages/paint-engine/src/replay-cache.ts` (pur, testé sans GPU) et
`replaceFlowJournal()` dans `apps/web-studio/src/studio.ts`.

- **Frontières.** La frontière k suit le geste k et les nettoyages ancrés après
  lui. `replayFilmTimelineAsync()` peut reprendre à une frontière (`from`) et
  signale chaque frontière suivante (`onBoundary`). Le rejeu synchrone ignore ces
  marqueurs : son comportement est inchangé.
- **Captures pendant les rejeux seulement.** La peinture en direct sèche et étale
  par intervalles d’images ; seul un préfixe rejoué donne les mêmes bits qu’un
  rejeu complet. Le cache est donc rempli pendant les annulations, les
  rétablissements et les ouvertures de journaux, jamais pendant le geste.
- **Clé exacte.** Chaîne de hachage FNV-1a sur 64 bits couvrant le schéma, les
  produits et leurs paramètres, les tuiles de calques, puis pour chaque geste
  son identifiant, son nombre d’échantillons et son dernier temps, et les
  nettoyages ancrés. Visibilité et opacité des calques n’entrent pas : elles ne
  changent pas les champs. Une entrée n’est réutilisée que si les événements
  d’étalement **antérieurs** à son tick sont identiques. Une commutation au
  temps présent garde donc les entrées passées valides, alors qu’un passé
  réécrit les invalide.
- **Contenu.** Le checkpoint `paint-f32-v1/v2` existant, déjà qualifié pour
  `.makeup` : champs scalaire et matière, réserve de l’estompeur, tick, plus le
  rapport `finite-brush-v1` du dernier geste pour que Rétablir mette à jour la
  réserve du pinceau. La restauration GPU passe par le constructeur
  `GPUPaintAtlas(…, checkpoint)`, et la restauration CPU par
  `restoreCheckpoint()`.
- **Politique.** Une frontière sur 8, plus les 8 dernières, là où tombent les
  annulations successives. LRU borné à 64 Mio de mémoire centrale, pas de VRAM :
  à 1024², 87 296 cellules font 1,75 Mio par entrée, soit environ 36 entrées. Le
  cache est vidé par Effacer, ouvrir un look ou ouvrir un projet `.makeup`.
- **Sûreté.** Une capture ratée n’interrompt jamais le rejeu (compteur
  `captureErrors`). Si une reprise depuis le cache échoue, le cache est vidé et
  le rejeu complet est relancé une fois. Le moteur de remplacement est toujours
  construit à côté de l’ancien, qui reste affiché jusqu’à la fin.
- **Ordonnanceur.** `adaptive` par défaut : `setTimeout(0)` quand la page est
  visible, `MessageChannel` quand elle est masquée. Une tâche postée seule
  accélère le rejeu complet d’environ 20 % mais sature la file GPU : les écarts
  entre images passaient de 18 à 67–100 ms. En arrière-plan, il n’y a pas
  d’image à protéger et les minuteries sont bridées.
- `diagnostics().replay` expose le dernier rejeu (frontière de reprise, gestes et
  ticks recalculés, durée, captures) et l’état du cache. `configureReplay()` sert
  aux harness : budget (0 désactive le cache) et ordonnanceur.

## Vérifications

- `tests/replay-cache.test.ts` (CPU, 128²), 4 tests :
  - journal à 8 gestes : dépôts, effacement, deux estompages avec matière
    retenue, nettoyage, arrêt puis reprise de l’étalement ;
  - reprise à **chaque** frontière : mêmes bits que le rejeu complet, et l’état
    d’une frontière égale le rejeu de son look préfixe ;
  - 5 annulations dont celle du nettoyage, puis 3 rétablissements, chacun égal
    au rejeu complet ; les reprises tombent aux frontières 6, 5 et 4 ;
  - commutation postérieure tolérée ; passé réécrit, geste allongé ou produit
    modifié refusés ;
  - éviction LRU et budget nul.
- Build et suite complète via Portly `tmp_5b67aa91` : 16 fichiers, 116 tests,
  sortie 0.
- Harness `scripts/history-proof.html?avatar=metahuman` (`&gestures=200`,
  `&paint=cpu`, `?backend=webgl`), dans le vrai Studio et avec le panneau
  visible :
  - gestes synthétiques de 40 échantillons, étalement actif, estompages et
    nettoyages ;
  - 8 annulations puis 3 rétablissements par configuration ;
  - champs comparés bit pour bit au rejeu complet `setTimeout(0)` à chaque étape.

| Parcours (11 actions) | WebGPU 40 gestes | WebGPU 200 gestes | CPU sur WebGPU 40 | CPU sur WebGL2 40 |
|---|---|---|---|---|
| Avant : rejeu complet | 6 015 ms | 30 125 ms | 24 270 ms | 24 718 ms |
| Rejeu complet, tâche postée | 4 937 ms | 26 876 ms | 18 576 ms | 18 468 ms |
| Cache vide après peinture | 1 610 ms | 3 541 ms | 5 408 ms | 5 405 ms |
| Cache amorcé par l’ouverture | 1 069 ms | 1 048 ms | 3 193 ms | 3 194 ms |

  Par annulation avec le cache, en WebGPU : 72 à 136 ms, écart maximal entre
  images de 17 à 19 ms. À 200 gestes, le cache tient 32 entrées (53 Mio) sans
  éviction. Sur CPU, la durée suit les ticks à étaler (130 à 400 ms) ; la copie
  synchrone de la restauration porte l’écart entre images à environ 33 ms.
- Studio réel `?avatar=metahuman`, WebGPU : 12 gestes peints au pointeur
  (blush, rouge, gloss), étalement actif, puis 4 annulations et 2 rétablissements
  aux boutons de l’interface. La première annulation fait un rejeu complet en
  238 ms et capture 8 frontières. Les suivantes reprennent à la frontière juste
  avant, sans geste rejoué (150 à 430 ms selon les ticks à étaler). Aucune
  erreur ni échec de capture. La page a ensuite été rechargée sans enregistrer.

L’étude courante n’a pas été touchée : aucun Enregistrer, aucune écriture
IndexedDB.

## Limites

- La première annulation après une séance de peinture paie encore le rejeu
  complet. Piste : amorcer le cache pendant l’inactivité, avec un moteur
  fantôme qui rejoue les frontières en arrière-plan.
- Chaque annulation re-simule le temps écoulé depuis la frontière restaurée :
  avec l’étalement actif, c’est un pas de 1/30 s par tick. C’est inhérent au
  modèle `surface-flow-v1`, pas au cache.
- Les anciens looks v0.1–v0.3 gardent leur rejeu synchrone sans cache.
- Le budget est fixe (64 Mio). Il ne s’adapte ni à la mémoire de l’appareil ni
  à un futur catalogue plus grand ; les entrées sont simplement moins nombreuses.
- Durées murales sur ce Mac et ce parcours, pas une mesure GPU pure.
