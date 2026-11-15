# Performances du studio — mesures et pistes, 8 novembre 2026

Réflexion demandée par l'utilisateur, appuyée sur des mesures du studio réel.
Les mesures et pistes ci-dessous précèdent toute modification ; la piste 1,
réalisée ensuite, est décrite dans la dernière section. Pilotes : `scripts/perf-studio-drive.mjs`
(chargement, repos, rotation, peinture, étagère, avec profil CPU) et
`scripts/perf-features-drive.mjs` (coût de chaque réglage de rendu).

## Conditions

Chrome for Testing sans écran, WebGPU sur GPU Apple, profil vierge, serveur Vite
de développement, densité de pixels 1, réglages par défaut (MetaHuman Neutre,
carré, cheveux v12 et fibres, visage vivant, peau vivante, occlusion ambiante).
Le Mac était chargé (charge moyenne 6 à 8) : les écarts de moins de 1 ms ne sont
pas significatifs. Pour les réglages, le premier passage sert de préchauffage et
seul le second est retenu.

## Ce qui a été mesuré

| Situation | 1440 × 900 | 1920 × 1080 | Processeur occupé |
| --- | --- | --- | --- |
| Visage au repos | 54 images/s | 33 images/s | 13–19 % |
| Rotation au clic droit | 29 images/s | 27 images/s | 90–91 % |
| Peinture | 43 images/s | 34 images/s | 78–85 % |
| Ouverture de l'étagère | 0,5 s de tâches longues | 0,4 s | 26 % |

- **Chargement :** 6,0 s jusqu'à l'interactivité en 1440 × 900, 8,7 s en Full HD.
  273 requêtes, environ 105 Mio, dont 35 Mio de textures PNG, 34,5 Mio de
  JavaScript non regroupé (mode développement) et 16 Mio de JSON. 2,5 s de tâches
  longues sur le fil principal.
- **Mémoire :** 580 à 630 Mio de tas JavaScript, environ un million de triangles
  par image.
- **Coût par réglage au repos, 1920 × 1080** (temps moyen par image : 18,0 ms
  avec tout activé) :

| Réglage retiré | Temps par image | Gain |
| --- | ---: | ---: |
| Cheveux | 12,9 ms | 5,1 ms |
| Occlusion ambiante | 13,8 ms | 4,2 ms |
| Fibres seules | 14,6 ms | 3,4 ms |
| Cartes Epic au lieu de v12 | 14,3 ms | 3,7 ms |
| Peau vivante, bijoux, visage vivant | 17,2–17,4 ms | moins de 1 ms chacun |
| Cils et sourcils 3D, yeux réfractifs | 17,9–19,2 ms | non mesurable |
| Tout retiré | 10,6 ms (médiane 4,9) | 7,4 ms |

## Diagnostic

1. **Le point visé coûte plus que le rendu.** Pendant une rotation, qui ne
   peint rien, le processeur est occupé à 91 %. Le profil place en tête
   `Vector3.add`, `getVertexPosition` de `face-motion-rig.ts`,
   `fromBufferAttribute` et `intersectTriangle` : chaque mouvement de souris
   lance un lancer de rayon sur la peau, et chaque triangle testé recalcule ses
   sommets animés. Le survol continue pendant la rotation.
2. **Le rendu est limité par le GPU en Full HD.** Au repos, le processeur est
   presque libre alors que l'image prend 18 ms. Les cheveux (dont les fibres) et
   l'occlusion ambiante font à eux deux l'essentiel de l'écart. L'occlusion est
   déjà calculée à demi-résolution : son coût vient sans doute de sa pré-passe,
   qui redessine toute la scène, cheveux compris. C'est une hypothèse à vérifier.
3. **Un écran Retina coûte plus que la Full HD.** Le studio rend à 1,5 fois la
   densité de pixels : une fenêtre de 1440 × 900 sur Retina donne environ
   2,9 millions de pixels, contre 2,1 en Full HD. Ce cas n'a pas été mesuré ici.
4. **React redessine pendant les gestes.** `jsxDEV` et `createElement` totalisent
   environ 0,6 s sur 11,6 s de peinture, en mode développement.
5. **Le chargement décode beaucoup sur le fil principal.** Textures PNG de
   9,5 Mio (SRMF) et 6,4 Mio (normales) pour un seul visage, plus le JavaScript
   de développement. Le même code en production pèse 4,85 Mio, 1,19 Mio
   compressé.

## Pistes, par ordre recommandé

| # | Piste | Gain attendu | Effort | Risque à surveiller |
| --- | --- | --- | --- | --- |
| 1 | Pas de lancer de rayon pendant une rotation ; au plus un par image pour le survol | Rotation fluide | Faible | Le contour du pinceau doit rester juste au relâchement |
| 2 | Positions animées calculées une fois par image, puis arbre de recherche (BVH) remis à jour | Peinture sans tâches longues | Moyen | Même triangle et même UV qu'aujourd'hui : à prouver sur un jeu de rayons fixe |
| 3 | Servir le build de production via Portly pour l'usage quotidien | Chargement et JavaScript plus légers | Faible | Garder le serveur de dev pour les preuves qui en dépendent |
| 4 | Pré-passe d'occlusion sans cheveux ni fibres, ou profondeur reprise de la passe principale | Jusqu'à 4 ms en Full HD | Moyen | L'ombrage autour des cheveux change : comparer les images, versionner si besoin |
| 5 | Résolution adaptative quand l'image dépasse son budget, surtout sur Retina | Fluidité garantie au repos | Moyen | Pas pendant la peinture si la netteté du contour en dépend |
| 6 | Nombre de fibres réglé sur le temps d'image mesuré, en plus du zoom | 1 à 3 ms | Moyen | Scintillement : réutiliser la stabilisation v7 |
| 7 | Moins de rendus React pendant les gestes (instantané limité à un par image, panneaux mémoïsés) | Quelques ms par image | Moyen | Aucune donnée affichée en retard au relâchement |
| 8 | Textures compressées pour le GPU (KTX2/Basis), décodées hors du fil principal | Chargement plus court, moins de VRAM | Moyen à fort | Peau et normales linéaires à préserver exactement ; requalifier `epic-skin-detail-v1` |
| 9 | Disposition des tuiles dans un tampon au lieu de constantes des noyaux GPU | Ajout de produit sans pause de 2 s | Fort | Égalité au bit près des champs |
| 10 | Un seul contexte WebGL partagé pour étagère, présentoirs et pinceaux, shaders préparés à l'avance | Ouverture de l'étagère instantanée | Faible | Libération correcte à la fermeture |

Les pistes 1 et 2 changent le ressenti le plus vite : ce sont les seules qui
touchent la rotation et la peinture, et elles ne modifient aucun rendu.

## À mesurer avant de choisir

- Retina en densité 1,5, dans le panneau réel, et pas seulement sans écran.
- Le détail du tas de 600 Mio : un instantané mémoire dira quelle part revient
  aux champs CPU, aux morphs, aux cheveux et au cache d'historique.
- Le coût réel de la pré-passe d'occlusion, isolé par une capture GPU.
- Le nombre d'appels de dessin par image : le compteur relu par le pilote se
  cumule d'une image à l'autre et n'est pas exploitable tel quel.

## Piste 1 réalisée — survol et rotation

Modifié dans `apps/web-studio/src/studio.ts`, zone du pointeur seulement ; aucun
rendu, solveur, format ni réglage ne change.

- **Pendant un glisser d'OrbitControls** (clic droit, Espace, outil Rotation,
  deux doigts, cran de molette), signalé par les événements `start` et `end` des
  contrôles (`setOrbiting`) : aucun lancer de rayon de survol. Le contour du
  pinceau est masqué ; seule l'activité du visage est rafraîchie, pour que la
  pose des yeux du produit tienne pendant qu'on tourne.
- **Au relâchement ou après un cran de molette**, un seul lancer de rayon à la
  frame suivante, à la dernière position du pointeur si elle est dans le
  canevas : le contour suit la nouvelle vue sans attendre un mouvement. L'ancien
  code laissait le contour à sa position d'avant la rotation ou le zoom.
- **Survol simple** : au plus un lancer de rayon par image pour les événements
  réels (`isTrusted`) ; les suivants sont différés dans `pendingHover` et traités
  dans `frame()`. Les événements synthétiques des harness restent traités
  immédiatement, car ils lisent `snapshot.hover` juste après.
- **Pendant un geste**, rien ne change : chaque échantillon reçoit son lancer
  de rayon, partagé entre le contour et le dépôt (`hover()` puis `paintPointer`).

### Preuves

- `scripts/hover-orbit-proof.mjs` (Chrome for Testing sans écran, profil
  vierge) compte les appels à `hit()` du studio réel. Variante actuelle :
  0 lancer sur 90 mouvements pendant la rotation, 1 au relâchement, 1 après la
  molette, contour à moins de 0,04 unité du point attendu ; chaque geste lance
  exactement un rayon par `pointermove` plus celui de `pointerdown`. L'ancienne
  variante échoue comme attendu : 90 lancers pendant la rotation, contour périmé
  après rotation et molette. Le total d'échantillons enregistrés sur trois gestes
  est identique (67 et 67) ; leur répartition entre gestes dépend du moment où
  la préparation du calque se termine.
- `layer-allocation-drive.mjs`, dont le harness lit le survol de façon
  synchrone : réussi sur WebGPU, CPU sur WebGPU et WebGL2.
- Tests ciblés du studio (`eye-color`, `face-motion`, `lighting`,
  `studio-shadow-cache`, `studio-render-frame`) : 40/40, et typage du projet.

### Mesures avant/après

Deux bundles figés du même instant, identiques hormis cette modification
(`output/perf-ab/`, servis par Portly sur 127.0.0.1), mesurés en alternance,
deux tours par taille, avec `scripts/perf-studio-drive.mjs`. Le Mac était très
chargé (charge moyenne de 26 à 49) : seuls les écarts entre variantes d'un même
tour sont fiables, pas les valeurs absolues.

| Rotation au clic droit | Avant | Après |
| --- | --- | --- |
| 1440 × 900 : images/s | 28,8 et 28,7 | 42,6 et 46,6 |
| 1440 × 900 : processeur occupé | 87 % | 20 et 27 % |
| 1440 × 900 : tâches longues | 592 et 585 ms | 73 et 79 ms |
| 1920 × 1080 : images/s | 27,1 et 24,1 | 31,7 et 27,9 |
| 1920 × 1080 : processeur occupé | 86 à 90 % | 14 et 16 % |

- En Full HD, la rotation reste limitée par le GPU, comme l'image au repos
  (28 à 34 images/s) : c'est le rendu des pistes 4 à 6 qui reste à alléger.
- La peinture ne change pas dans la marge de bruit (33 à 42 images/s avant,
  30 à 42 après, processeur de 73 à 84 % dans les deux cas). C'est l'objet de la
  piste 2.
- Le pilote envoie ses mouvements par CDP, sans les aligner sur les images.
  Chrome aligne déjà les vrais `pointermove` sur les images : pour une souris
  réelle, le gain vient surtout de la rotation, et le banc peut surestimer celui
  du survol simple.
