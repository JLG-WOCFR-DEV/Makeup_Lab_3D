# MetaHuman texturé dans le studio — 24 octobre 2026

Le studio compose maintenant le même MakeupLook sur le canonique et sur le
MetaHuman synthétique MakeupNeutral, avec sa peau native. Le choix de visage
ne modifie ni les gestes JSON ni la quantité de matière. Ce jalon ne termine
pas le P0 complet.

## Sources Epic et stockage

L’utilisateur a explicitement autorisé l’envoi de la géométrie et des paramètres
de MakeupNeutral à Epic pour le rig et les textures. Aucun portrait personnel
n’a été utilisé. Sauvegarde locale avant modification dans
`assets-source/metahuman/backups/20261023_234146/`. L’agent n’a accepté aucune
nouvelle condition contractuelle.

Les appels JOINTS_ONLY et textures sources ont réussi. Le `.uasset` sauvegardé
mesure 112 138 616 octets ; son SHA256 est
`df2ec2c0d36aff5782e12881d5dce5c296d58bd471a8cc45c7107368f3176abb`.
`pipeline/metahuman/cloud-assets.json` conserve le résultat, et
`cloud-request-status.json` l’accord ainsi que l’historique du refus initial.

L’export DCC local, Bake Makeup désactivé, a produit 31 fichiers, dont les deux
DNA et 17 PNG. Le manifest final et les sommes de contrôle sont dans
`pipeline/metahuman/dcc-export.json`. La miniature grise de cet export ne sert
pas de référence de peau. Les sources, exports, Unreal, DDC et Zen restent sur
`/Volumes/Dev` ; les composants Apple gérés par macOS et quelques logs restent
sur le système, comme documenté dans le pipeline.

La comparaison Blender des FBX pré/post-cloud confirme topologie, UV et slots
de matériaux identiques. Écart maximal de position : 0,121 µm, sous tolérance
numérique de 1 µm pour l’import FBX. Le GLB UV1 existant reste compatible.
Rapport : `pipeline/metahuman/cloud-geometry-comparison.json`.

## Rendu et composition

Le GLB statique conserve 59 426 triangles : peau 48 004, dents 8 350, yeux
1 536 chacun. Les os du template et surfaces M_Hide restent hors du web.
La provenance publique locale est dans
`apps/web-studio/public/assets/avatars/makeup-neutral/manifest.json` et SOURCE.md.

- UV0 : couleur de peau 2048², yeux 2048² et dents 1024² en sRGB ; SRMF peau
  2048² en données linéaires, canal G pour la rugosité.
- UV1 : atlas canonique MediaPipe. L’inversion V de l’export Blender est
  compensée dans le shader et les raycasts. UV0 reste intact.
- WebGPU : composition de la couleur native et des champs de peinture GPU
  directement dans le matériau. Aucun champ de peinture CPU créé.
- CPU : atlas de tintes prémultipliées/transmittance et de rugosité affine,
  composé dans le shader avec la texture native. La peau n’est pas recopiée
  dans l’atlas du look. L’aperçu canonique utilise un fond de travail.

Les quatre PNG originaux sont copiés sans retouche ni conversion. GLB et PNG
représentent 19 439 118 octets de fichiers, dont 16 454 098 pour les textures.
Ce nombre ne mesure pas la VRAM. Le GLTFLoader est chargé à la demande.

## Vérifications

Moteur testé : le vrai `Studio`, via `scripts/avatar-paint-proof.html`, dans le
navigateur intégré Chromium 155 sur Apple Metal. Rendu 840 × 700, DPR 1,
atlas 1024². Entrée : un geste réellement peint puis exporté depuis l’UI,
complété par quatre gestes déterministes sur l’autre joue, les lèvres et le gloss.

| Chemin | Résultat | Quantité totale normalisée | Champs de peinture CPU |
| --- | --- | --- | --- |
| WebGPU compute | Réussi | 0,0035153122713295682 | 0 |
| Référence CPU sur WebGPU | Réussi | 0,003515312179264712 | 5 |
| Référence CPU sur WebGL2 | Réussi | 0,003515312179264712 | 5 |

Les cinq états comparés gardent la même quantité sur chacun des chemins.
L’écart GPU/CPU est d’environ 9,2 × 10⁻¹¹ en unités normalisées ; ce ne sont pas
des grammes calibrés.

Les trois parcours vérifient deux allers-retours canonique/MetaHuman, JSON exact,
quatre différences avant/après RGB non nulles, undo/redo et import/rejeu après
remplacement des ressources de peinture. Les vues face, ¾ gauche/droite et
lèvres sont rendues. Rapports :
`pipeline/metahuman/browser-skin-paint-{gpu,cpu,webgl}.json`.

Sur GPU, la différence RGB moyenne avant/après autour des quatre points est
de 6,27 / 12,60 / 18,21 / 27,47 valeurs sur 255. Cela prouve une modification
visible, pas une qualité anatomique ou cosmétique finale.

Un nouveau geste à la souris a aussi été peint directement sur la peau dans
l’UI, avec annulation disponible. Les trois éclairages ont été inspectés.
Contrôle de mise en page dans des frames de 768 × 1024 et 390 × 844 : largeur
de contenu 753 et 375 px après scrollbar, sans débordement horizontal. Les
trois sélecteurs et atlas/calques occupent des rangées distinctes. Ce contrôle
sur ordinateur ne remplace pas un essai tactile sur appareil mobile.

Captures : `output/playwright/avatar-skin-gpu-comparison.jpg`,
`studio-metahuman-peau.jpg`, `studio-skin-{softbox,raking,neutral}.jpg` et
`studio-responsive-controls.jpg`. Mesures de mise en page :
`pipeline/metahuman/browser-responsive.json`.

23 tests passent, dont quatre sur le vrai GLB et trois nouveaux sur la
composition au-dessus d’une peau variable. TypeScript et build Vite passent.
React Doctor a produit 92/100 avec une alerte de complexité existante sur App ;
son menu interactif a ensuite atteint le timeout, donc ce n’est pas un contrôle
CI terminé avec code 0. Les 20 sommes SHA256 de l’archive d’origine sont conformes.

## Limites et suite

Le mapping provient d’une vue frontale unique. Les rayons arrière et les
yeux/dents sont exclus ; profils, coutures et placement anatomique indépendant
restent à qualifier. Le matériau PBR actuel utilise couleur et rugosité ; il
ne reproduit pas encore normal maps, SSS, fuzz, cornée, grooms ou animation
faciale RigLogic. Les normal maps DCC restent préservées à la source jusqu’à
validation de la convention tangentielle.

Les FPS transitoires dans les rapports incluent chargements/compilations et
ne sont pas un benchmark 1080p. Restent aussi les champs pigment/liant/épaisseur/
humidité séparés, la réserve du pinceau, le séchage, les checkpoints, IndexedDB
et le pont image/vidéo/caméra. Le moteur cosmétique reste une référence non calibrée.

## Références primaires

- [Export MetaHuman DCC et Bake Makeup](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-export-tool-in-unreal-engine)
- [Matériaux et canaux SRMF](https://dev.epicgames.com/documentation/metahuman/metahuman-materials-and-textures)
- [API Python MetaHuman](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-python-scripting-in-unreal-engine?lang=en-US)
- [Licence applicable MetaHuman](https://www.metahuman.com/license)

Les sources C++ de l’installation UE 5.8.4 ont également servi à vérifier les
prérequis DCC et les sorties de la Texture Graph. Les fichiers sources et
licences sont conservés ; aucune publication ou mise en ligne n’a été effectuée.
