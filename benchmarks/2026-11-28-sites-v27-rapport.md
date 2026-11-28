# Makeup Lab 3D — publication Sites du 28 novembre 2026

La **v27** est publique depuis 17 h 20 min 14 s (Europe/Paris). Le déploiement Sites `appgdep_6b0aff2853348191b155db08c93efff6` est réussi. La politique d’accès public est restée à la révision 2. [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

## Source et compatibilité

- Source applicative `deb620d2f5cb2d03b56e83f13a350c879e2a0e1b` sur `main`, extraite par `git archive` dans un dossier temporaire supprimé après préparation. Le checkout Sites conserve son chargeur WebP `avatar-hair.ts`.
- TypeScript et Vite passent via Portly (`tmp_abf74e1d`). L’entrée publique est `/assets/index-2V8mGsP_.js` (1,95 Mo minifiés, 614 ko gzip). Le build reprend « Mes looks », la symétrie, le stabilisateur, la pipette, le comparateur, l’export PNG, le démarrage progressif, le rejeu des styles, le conseiller carnation, le coaching, l’essayage photo, le mascara v2 et le correctif du rail.
- Commit du checkout Sites `15e1a12f70df65fc287731e02416bf584d84a54c`. Archive locale SHA-256 `25c3644c979860b1779afe22dd6bf9dacee9935147da794243787c481277467c`. [Archive Sites](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v27/site.tar.gz)
- La v26 a brièvement servi le nouveau build. La comparaison a révélé dix fichiers du build v25 absents de son manifeste. La v27 les restaure à leur URL d’origine, notamment le point d’entrée JavaScript v25 et ses modules. Les 535 routes de la v25 hors HTML d’entrée gardent les mêmes données dans l’archive, dont les 355 objets R2 historiques et leurs 94 jumeaux sans perte. Les clés R2, le manifeste d’hébergement et le chargeur WebP n’ont pas changé.

## Essayage photo

Le modèle Face Landmarker float16/1 et MediaPipe Tasks Vision 1.2.2 sont publiés sous `/assets/photo-tryon/` avec leur licence Apache 2.0 et leur notice. La fiche du modèle liée par Google couvre le paquet complet et donne le même SHA-256 que le fichier préparé localement (`64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`). Le SDK déclare la même licence. [Documentation Google](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker), [fiche du modèle](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker), [licence du SDK](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE)

Le script `prepare-photo-tryon.mjs` de `deb620d` a préparé les fichiers avec Portly (`tmp_9f0a48a1`). Le Worker embarque ces fichiers compressés et les sert avec leurs octets d’origine. Les deux binaires WebAssembly sont servis en `application/wasm`.

## Recette en production

Chrome for Testing headless, profil vierge, bureau 1 440 × 900, WebGPU. Le parcours Portly `tmp_88de87d1` charge le bundle attendu en HTTP 200. Le rail d’étapes forme une colonne à gauche du studio, avec des boutons empilés. Le tutoriel Teint passe de « Pas 1 sur 6 » à « Pas 2 sur 6 » et Échap restitue le focus. « Mes looks » s’ouvre et se ferme. [Résultat de la recette](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v27/production.json)

- « Toutes les zones » affiche les pointillés. L’activation modifie 3 801 pixels au seuil de deux niveaux par canal. La désactivation restaure le rendu initial au pixel près. [Pointillés actifs](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v27/zones-on.png)
- En partant du look Soft glam, le dialogue Photo affiche « Maquillage posé sur la photo » sur un portrait de synthèse local. Aucun incident de page ni réponse HTTP en erreur. La console reste sans erreur sur les quatre vérifications demandées. À l’initialisation de l’essayage, TensorFlow Lite écrit son message informatif XNNPACK sur la sortie de niveau erreur.
- Les 535 routes conservées répondent HTTP 200. Les 86 fichiers embarqués ont la même taille et le même SHA-256. Les 449 routes R2 répondent à HEAD. Les huit fichiers de l’essayage photo correspondent aussi à leurs empreintes et tailles de build (`tmp_bef2b39c`). [Vérification des routes](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v27/compat-production.json)

Le profil de recette est isolé de l’onglet et de l’étude IndexedDB de l’utilisateur. Le serveur studio sur le port 5194 est resté en service.
