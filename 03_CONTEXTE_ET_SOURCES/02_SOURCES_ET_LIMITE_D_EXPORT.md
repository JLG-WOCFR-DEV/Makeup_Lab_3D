# Sources techniques et limites du transfert

## Sources explicitement listées dans le dossier P0 (liens à revalider lors de l'implémentation)

- Three.js WebGPURenderer : https://threejs.org/manual/pages/webgpurenderer
- Three.js StorageTexture : https://threejs.org/docs/pages/StorageTexture.html
- Three.js TSL : https://threejs.org/docs/pages/TSL
- MediaPipe Face Landmarker Web : https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/web_js
- MediaPipe modèle canonique OBJ : https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj
- MediaPipe Face Mesh, UV : https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/face_mesh.md
- État de WebGPU : https://web.dev/blog/webgpu-supported-major-browsers?hl=fr
- getUserMedia / permission : https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- Physically based cosmetic rendering : https://onlinelibrary.wiley.com/doi/pdf/10.1002/cav.1523
- MetaHuman licence : https://www.metahuman.com/license
- CNIL : https://www.cnil.fr/en/node/1112

## Autres références citées dans l'échange initial

- Character Creator / SkinGen ; Daz 3D : références visuelles de peau et de maquillage numérique. **Les images qui apparaissaient dans l'interface ChatGPT ne sont pas récupérées dans le ZIP.**
- *A Practical Approach to Physically-Based Reproduction of Diffusive Cosmetics* (2018) : piste de recherche pour les couches pigmentées.
- *Geometry-Aware Foundation Makeup Simulation Using Radiative Transfer Models* (2026) : piste de recherche pour les effets optiques du fond de teint.
- MediaPipe Face Landmarker : futur module d'essayage camera, distinct du noyau physique de P0.

Les sources ont servi à la réflexion initiale ; il faut **vérifier leurs contenus et licences de manière indépendante** avant tout choix contractuel ou distribution de code/assets.

## Portée de l'export

Contenu disponible et présent :

- Les deux messages utilisateur de cadrage, plus la demande d'export.
- Les contenus textuels des deux réponses de fond, reformattés pour Claude.
- L'intégralité du dossier de spécification v0.1 qui était effectivement présent dans l'environnement.
- Des résumés de conversations antérieures éventuellement pertinentes.

Contenu non disponible / non représenté comme présent :

- L'intégralité verbatim de chaque autre chat de l'utilisateur dans ChatGPT.
- Les images consultées/affichées par des composants distants de l'interface.
- Les éléments d'interface interactifs (boutons, cartes, sélecteurs), transformés en indications textuelles.
- Des fichiers de code exécutable non créés ; **aucune implémentation de la simulation n'existe dans ce dossier**.
- Toute vidéo, photo personnelle, scanner facial ou donnée biométrique d'utilisateur.

**À Claude :** utiliser ce dossier comme base de travail complète *du projet Makeup Lab 3D à cette étape*, mais ne jamais prétendre disposer d'un export exhaustif du compte ChatGPT.
