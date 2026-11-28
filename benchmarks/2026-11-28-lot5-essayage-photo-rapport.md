# Lot 5.3 — Premier jalon « Essayage photo » (MediaPipe → UV1) — 28 novembre 2026

Demande : `ROADMAP_2026-11-28.md`, L5.3. Il s'agit de projeter localement un `MakeupLook` sur une photo fixe importée, avant de passer à la vidéo.

## Fonctionnement (`photo-tryon-v1`)

1. **Maquillage composé** : `Studio.composeOverlay()` lit le checkpoint du moteur autoritaire (GPU ou CPU) et le restaure dans un `PaintAtlas` jetable (`restoreCheckpoint`), puis appelle `compose(look, …, overlay = true, modèle de pigments)`. On obtient, par texel UV1, une teinte linéaire et une transmittance. Il n'y a ni rejeu ni mutation de l'étude. L'opération passe par `withProjectIO`, comme un enregistrement.
2. **Repères** : MediaPipe FaceLandmarker (`@mediapipe/tasks-vision` 1.2.2, modèle float16 v1, délégué CPU, mode IMAGE, deux visages au plus pour pouvoir refuser une photo de groupe). Les 468 premiers repères suivent l'ordre des sommets du maillage canonique.
3. **Projection** (`photo-tryon.ts`, `applyMakeupToPhoto`) : rastérisation des 898 triangles canoniques dans la photo. Un z-buffer départage les surfaces avec le z de MediaPipe, et les triangles vus de dos sont écartés (orientation à l'écran comparée à celle des UV). Chaque pixel lit le calque en bilinéaire dans la convention de l'atlas (`u = (x + 0,5)/taille`, `v = 1 − (y + 0,5)/taille`, comme `classifyCells`).
4. **Composition en linéaire** : en alpha, `teinte + T·photo` ; en Kubelka-Munk, `R + T²·photo / (1 − R·photo)`, avec le même dénominateur que le shader de peau. La photo est convertie de sRGB en linéaire, puis reconvertie.
5. **Interface** : bouton « Photo » au-dessus de la scène, dialogue modal natif (`PhotoTryOn.tsx`, chargé à la demande) avec choix du fichier, statut, bascule « Avant » et « Enregistrer l'image » (PNG créé à la demande).

## Confidentialité

- La photo est lue par `createImageBitmap`, puis analysée et maquillée dans le navigateur. Elle n'est **ni envoyée, ni stockée** : pas d'IndexedDB, pas de projet, pas de MakeupLook. Elle est oubliée à la fermeture du dialogue.
- Le modèle et le wasm sont locaux. `scripts/prepare-photo-tryon.mjs` copie le modèle déjà présent dans `assets-source/models/mediapipe-face-landmarker/` (Apache-2.0, SHA-256 vérifié contre `provenance.json`) et le wasm de `node_modules` vers `apps/web-studio/public/assets/photo-tryon/`. Ce dossier est ajouté au `.gitignore`. Le script ne fait aucun téléchargement. Sans ces fichiers, le dialogue indique la commande à lancer.
- Photos d'essai : des rendus du studio lui-même (visage nu, de face), dans `output/lot5-photo/`. Aucun portrait réel n'a été utilisé.

## Vérifications

- `tests/photo-tryon.test.ts` (4 tests) :
  - sans maquillage (transmittance 1), la photo reste identique à l'octet près ;
  - un film couvrant remplace exactement la peau par sa teinte (128 linéaire → 188 sRGB) ;
  - une photo en miroir (envers du maillage) n'est pas composée ;
  - un visage incomplet est refusé.
- `scripts/photo-tryon-drive.mjs` (bundle figé, Chrome for Testing, profils jetables) : photo de 952 × 1 093 px, exemple soft glam (156 gestes).

  | Visage de la photo | Pixels du visage | Pixels modifiés | Écart max | Durée (modèle compris) |
  | --- | ---: | ---: | ---: | ---: |
  | Neutre | 179 264 | 149 343 | 91/255 | 17,5 s |
  | Zuri | 171 181 | 144 236 | 127/255 | 16,6 s |

  Captures : `output/lot5-photo/essayage-*.png`. Liner étiré, fards, teint et lèvres sont posés aux bons endroits. Aucune erreur, hormis les messages d'information de TensorFlow Lite (XNNPACK).
- Charge du Mac : 20 à 25 pendant les mesures. Les durées sont indicatives.

## Limites

- **Lumière** : la teinte composée n'est pas réajustée à l'éclairage de la photo. Un fard sombre sur une joue dans l'ombre reste aussi clair que sur la joue éclairée.
- **Couverture** : le maillage canonique s'arrête à la lisière. Le cou (`neck`), la peau périphérique, les cils (mascara) et les fibres des sourcils ne sont pas couverts. Un fond de teint posé sur la région des sourcils recouvre les sourcils de la photo, qui n'ont pas de fibres séparées.
- **Précision** : 8 bits linéaires pour la teinte, d'où un risque de bandes dans les teintes très sombres, et des triangles canoniques de quelques pixels. Pas d'anticrénelage sur le bord du maillage.
- **Durée** : environ 17 s, surtout pour l'initialisation du wasm et du modèle, plus la relecture du checkpoint GPU (76 Mo sur un soft glam). Le modèle n'est pas gardé entre deux photos.
- **Hors périmètre** : vidéo temps réel, suivi des expressions, peau réelle mesurée.
