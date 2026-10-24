# Conversations antérieures liées — synthèses contextuelles

**Attention :** ces éléments proviennent d'indices ou synthèses de discussions antérieures accessibles pendant la préparation. **Les transcriptions intégrales des chats précédents ne sont pas accessibles ici.** Ils ne constituent pas des citations exactes des échanges et ne doivent pas être confondus avec les demandes du projet Makeup Lab 3D.

## 6 juin 2026 — travail connexe d'édition d'image / détourage

Les échanges portaient notamment sur un projet d'application de traitement visuel, avec options temps réel : **MediaPipe Selfie Segmentation**, **MODNet**, **rembg** (`u2net_human_seg`, `u2netp`) et **BiRefNet_lite-matting** ; architecture envisagée React/Electron, ONNX Runtime Web et WebGPU/WASM. Il a également été question de contours de masque et vectorisation via OpenCV.js et Clipper2.

**Pertinence éventuelle pour Makeup Lab** : un futur traitement de silhouettes ou de superpositions vidéo. **Ne pas remplacer Face Landmarker par Selfie Segmentation** : ils ne répondent pas au même problème. Il n'est pas établi que ce projet antérieur soit celui de Makeup Lab 3D.

## 23 juin 2026 — autre outil visuel 2D/3D hybride

Réflexions sur des moteurs d'édition combinant 3D, shaders, particules et exports autonomes. Pistes : Three.js + WebGPURenderer/TSL pour la 3D, compositing 2D et documents séparés, export portable (ZIP), formats structurés et couches indépendantes de l'interface.

**Pertinence pour Makeup Lab** : architecture modulaire, découplage UI / moteur / document. Il s'agit toutefois d'un projet voisin, **pas** d'une décision prise pour Makeup Lab.

## Autres habitudes et projets connexes

L'utilisateur a exploré auparavant des moteurs WebGPU/WGSL/TSL, des pipelines de shaders, des interfaces graphiques et la création 3D dans Blender. Ses critiques fréquentes portent sur la nécessité de vrais tests, d'assets corrects, de code exécutable et de comparatifs/contre-revues avec Claude ou Codex.

**Statut :** contexte secondaire uniquement. Les contraintes et choix officiels du projet Makeup Lab sont ceux de `02_DOSSIER_TECHNIQUE/`.
