# Lot 6 — Essayage à la caméra en direct (`camera-tryon-v1`) — 1er décembre 2026

Demande : passer de l'essayage photo (`photo-tryon-v1`/`v2`, rapports du 28 novembre) à un essayage sur la vidéo de la caméra. Tout reste local, la télémétrie de MediaPipe est bloquée comme sur le Site, et l'autorisation de la caméra n'est demandée qu'au clic.

## Fonctionnement

- **Bouton « Caméra »** au-dessus de la scène, à côté de « Photo ». Sur mobile et sous 520 px, il n'affiche que l'icône (cible de 44 × 44 px, nom accessible « Caméra »). Il ouvre un dialogue modal natif (`CameraTryOn.tsx`), chargé à la demande comme l'essayage photo. La caméra n'est **pas** demandée à l'ouverture : il faut cliquer sur « Activer la caméra », qui reçoit le focus initial.
- **Maquillage composé une seule fois.** À l'activation, `Studio.composeOverlay()` lit le checkpoint et rend le calque (teinte linéaire et transmittance par texel UV1). Ce calque est ensuite réutilisé pour chaque image, sans recomposition. Le dialogue est modal : l'étude ne peut pas changer pendant l'essai.
- **Chaque image** (`camera-tryon.ts`, `CameraFrameComposer`) :
  1. image vidéo dessinée dans un canevas de 640 px au plus sur son bord long (`CAMERA_TRYON.maxEdge`) ;
  2. FaceLandmarker en mode **VIDEO** (`detectForVideo`, délégué CPU, un visage, horodatage strictement croissant) ;
  3. filtre « One Euro » sur chaque coordonnée des 478 repères (`CAMERA_TRYON.landmarks` : fréquence minimale 1,5 Hz, β = 6, dérivée 1 Hz). Il calme le tremblement d'un visage immobile sans retarder un mouvement franc ;
  4. rastérisation, estimation de la lumière et composition de l'essayage photo, réutilisées telles quelles (`rasterizeFace`, `estimateLight`, `composeMakeup`). Les tampons sont conservés d'une image à l'autre ;
  5. lumière v2 lissée dans le temps : la référence de peau (en logarithme) et le blanc de la sclérotique suivent un lissage exponentiel de constante 0,5 s (`LightSmoother`), avant le calcul du gain local. Sans visage pendant plus de 0,5 s, filtre et lissage repartent de zéro.
- Boucle cadencée par `requestVideoFrameCallback` (repli `requestAnimationFrame`) : une image n'est traitée qu'une fois, et une image en retard est simplement sautée.
- **Commandes** : « Arrêter la caméra » arrête toutes les pistes et détache la vidéo, puis « Activer la caméra » relance. « Avant » montre l'image brute, sans composition. « Enregistrer l'image » crée à la demande un PNG de l'image affichée, `makeup-lab-camera.png`, en miroir si l'effet miroir est actif. Deux cases sont proposées : « Adapter à la lumière de la pièce » (cochée, lumière v2 lissée) et « Effet miroir » (cochée, affichage en selfie). L'image traitée n'est jamais retournée : le test d'orientation des triangles reste valable.
- **Messages** (`cameraErrorMessage`) : refus (`NotAllowedError`, `SecurityError`), absence de caméra (`NotFoundError`, `OverconstrainedError`), caméra occupée (`NotReadableError`), navigateur ou page sans `getUserMedia`, modèle absent (« lancez `node scripts/prepare-photo-tryon.mjs` »). Après une erreur, le bouton devient « Réessayer ». Quand aucun visage n'est détecté, le statut le dit sans arrêter la caméra.
- **Libération** : la fermeture du dialogue (croix, Échap, clic sur le fond) arrête la piste et libère le détecteur, puis rend le focus au bouton « Caméra ». Le masquage de l'onglet arrête aussi la caméra. Un détecteur qui finit de se charger après la fermeture est fermé aussitôt.

## Confidentialité

- Les images ne quittent pas le navigateur. Elles ne vont ni dans IndexedDB, ni dans le projet, ni dans le MakeupLook. Seul « Enregistrer l'image » crée un fichier, à la demande.
- Le modèle et le wasm sont ceux de l'essayage photo (`/assets/photo-tryon/`, préparés par `scripts/prepare-photo-tryon.mjs`, SHA-256 vérifié). **Aucun nouveau téléchargement.**
- **Télémétrie** : la politique de connexion de production (`connect-src 'self' blob: data:`, plugin `studio-local-connections` de `apps/web-studio/vite.config.ts`) bloque la requête de MediaPipe vers `odml.pa.googleapis.com/v1/log`. Le pilote l'a constaté dans les deux parcours. Le bundle de preuve (`scripts/camera-tryon.vite.config.mjs`) reprend ce plugin et échoue s'il disparaît. En développement (`vite` sans build), la politique n'est pas injectée : comme pour l'essayage photo, seul le build la porte.

## Essayage photo préservé au bit près

`photo-tryon.ts` est découpé en trois fonctions exportées : `rasterizeFace` (tampons réutilisables en option), `composeMakeup` et `estimateLight` (lissage et tampons en option). L'arithmétique est inchangée :

- la médiane de la peau est triée dans un `Float32Array`. Les valeurs y sont déjà arrondies en float32, donc l'ordre et la valeur sont les mêmes qu'avec le tri par comparateur ;
- le flou en boîte n'appelle plus de fermeture par pixel. La passe horizontale ne parcourt que les lignes du visage, la verticale que ses colonnes. Hors du visage, les valeurs sont nulles : chaque pixel du visage reçoit exactement les mêmes additions.

`tests/photo-tryon-fingerprint.test.ts` fige les SHA-256 des sorties v1 et v2, en alpha et en Kubelka-Munk, sur une photo, des repères et un calque synthétiques et déterministes. Ces empreintes ont été relevées avec le code d'origine (`b7b3c4e`) avant le découpage, et elles sont identiques après. Les 7 tests de `tests/photo-tryon.test.ts` passent sans modification.

## Vérifications

- `tests/camera-tryon.test.ts` (6 tests) :
  - la première image de la caméra est **octet pour octet** l'essayage photo v1 (case décochée) et v2 (cochée), en alpha et en Kubelka-Munk ;
  - les tampons réutilisés redonnent la même image ;
  - sans visage, l'image ne change pas ;
  - le filtre ramène le tremblement d'un point immobile (bruit ±0,2 %) sous 60 % de son écart brut, et suit un saut de 10 % à moins de 2 % près en 100 ms ;
  - le lissage de la lumière converge avec sa constante de temps ;
  - tailles de traitement et messages d'erreur.
- **Pilote headless** `scripts/camera-tryon-drive.mjs` : Chrome for Testing sans écran, profils jetables, aucune écriture dans l'étude. La caméra est **fausse** : `--use-fake-device-for-media-stream` lit `--use-file-for-fake-video-capture`. Toutes les instances portent ce drapeau, donc la caméra du Mac n'est jamais ouverte et aucune fenêtre n'est visible. La vidéo vient de `scripts/camera-tryon-video.mjs` : 210 rendus du studio (Neutre, visage nu, sans cheveux, ring light), de face puis tournés vers la droite et la gauche jusqu'au profil, assemblés par ffmpeg en `.y4m` 640 × 480 dans `output/lot6-camera/`. Aucun portrait réel. Le look est l'exemple Soft glam régénéré (177 gestes). Le bundle figé est servi par Portly.

  | Parcours (bundle final, `output/lot6-final/camera/report.json`) | Bureau 1 440 × 900 | Mobile 390 × 844 tactile |
  | --- | ---: | ---: |
  | Bouton « Caméra » | 84 × 44 px | 44 × 44 px (icône) |
  | Demandes de caméra avant le clic | 0 | 0 |
  | Focus à l'ouverture | « Activer la caméra » | « Activer la caméra » |
  | Première image composée après l'ouverture du dialogue (modèle compris) | 12,2 s | 5,6 s |
  | Cadence médiane (min–max) sur 10 s | 14,4 images/s (10,4–16,4) | 20,6 images/s (16,2–25,2) |
  | Détection / composition par image (médianes) | 14,1 / 21,6 ms | 13,3 / 21,4 ms |
  | Images avec visage détecté, profils compris | 161/161 | 230/230 |
  | Pixels du visage / modifiés par image (médianes) | 91 995 / 75 846 | 91 598 / 76 799 |
  | Mode « Avant » | 0 pixel composé | 0 pixel composé |
  | PNG enregistré | 640 × 480, 242 Ko | 640 × 480, 276 Ko |
  | Pistes après « Arrêter » puis après Échap | `ended` | `ended` |
  | Focus après fermeture | bouton « Caméra » | bouton « Caméra » |
  | Requêtes hors 127.0.0.1 | 0 | 0 |
  | Connexion bloquée par la politique | `odml.pa.googleapis.com/v1/log` | idem |

  Refus et absence : un refus simulé (`NotAllowedError`), une absence simulée (`NotFoundError`) et un vrai refus du navigateur (permission non accordée, sans interface automatique) affichent chacun leur message, avec le bouton « Réessayer ». Les seuls messages de console sont les informations de TensorFlow Lite (XNNPACK).
- **Charge du Mac** : 569 → 588 pendant cette série (compilations Rust et autres sessions). Ces cadences ne qualifient donc rien. Une première série, sur le premier bundle, sous une charge de 13 à 42 et en parallèle avec le pilote des styles, donnait 21,4 images/s au bureau (19,2–22,4) et 18,9 sur mobile, avec une détection de 15,8 ms et une composition de 24,5 ms (moyennes depuis le début, préchauffage compris). Le studio continue de rendre derrière le dialogue modal ; aucune API de pause n'a été ajoutée à `studio.ts`.
- `npx tsc --noEmit`, tests ciblés, suite complète et build : voir la fin du lot (rapport des exemples).

Captures : `output/lot6-final/camera/camera-{bureau,mobile}-{maquille,avant,capture}.png`. Ces captures, prises à des instants différents de la vidéo, ne servent qu'à l'illustration. Le maquillage suit bien le visage de face, de trois quarts et de profil : liner étiré, contour, lèvres.

## Limites et suite

- **Cadence** : environ 20 images/s en 640 × 480 sur le Mac de développement chargé, en Canvas 2D sur le processeur. La composition (rastérisation, lumière, mélange) coûte plus que la détection. Pour dépasser 30 images/s, il faudrait passer la composition en WebGL : triangles canoniques dessinés directement avec un test de profondeur, calque UV1 en texture et gain calculé à basse résolution. Cela demanderait un modèle `camera-tryon-v2`, sans égalité au bit avec la photo. Le délégué GPU de MediaPipe n'a pas été essayé, par cohérence avec la photo.
- **Téléphones physiques** : non essayés. Les relevés mobiles viennent de l'émulation de Chrome sur le Mac. iOS Safari (`requestVideoFrameCallback` présent depuis iOS 15.4) et Android restent à vérifier sur appareil.
- Mêmes limites de couverture que la photo : cou, cils (mascara) et fibres des sourcils ne sont pas couverts, et aucun relighting directionnel n'est fait. Le filtre des repères ajoute un léger retard sur les mouvements lents. Ses constantes ont été choisies sur des tests synthétiques, pas sur une vraie caméra.
- En développement (`vite` sans build), la télémétrie n'est pas bloquée : il faut faire les essais réels sur un build.
