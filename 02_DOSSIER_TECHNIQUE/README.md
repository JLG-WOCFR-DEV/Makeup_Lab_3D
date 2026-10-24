# Makeup Lab 3D — Dossier d'architecture v0.1

Date : 22 octobre 2026  
Statut : cadrage technique, **aucun moteur ni prototype implémenté à ce stade**.  
Décision produit : **hybride** — studio 3D photoréaliste d'abord, essayage caméra ensuite.  
Compromis : équilibre entre simulation physique crédible et rendu photoréaliste en temps réel.

## Livrables

1. `01_CAHIER_DES_CHARGES_TECHNIQUE.md` — exigences fonctionnelles et non fonctionnelles, architecture, simulation physique, rendu, IA caméra, confidentialité, risques et critères de recette.
2. `02_PLAN_PREMIER_PROTOTYPE.md` — séquençage concret de P0, tâches, dépendances, estimations, critères de sortie, premières expériences.
3. `03_DECISIONS_ARCHITECTURE.md` — décisions structurantes et points à valider expérimentalement.
4. `04_PLAN_DE_TESTS.md` — scénarios de test reproductibles et niveaux de performance visés.
5. `contracts/domain.ts` — contrats TypeScript conceptuels (pas une bibliothèque fonctionnelle).
6. `contracts/makeup-look.schema.json` — schéma JSON v0.1 de sauvegarde portable du look.
7. `assets-notes/ASSETS.md` — cahier des charges des modèles et textures.

## Organisation cible

```
Makeup Look (canonique, indépendant de l'avatar)
           |                         |
           v                         v
     STUDIO 3D                    ESSAYAGE AR
  Three.js/WebGPU                MediaPipe + vidéo
  Simulation matières           Projection et éclairage
  Optique PBR/SSS               Compositing caméra
```

**Principe cardinal :** le mode caméra consomme l'état cosmétique généré par le studio. Il ne refait pas le solveur physique à chaque image.

## Périmètre de P0

- Un avatar de qualité contrôlée, au moins un ensemble de textures de peau correctement calibrées.
- Trois familles de produits démonstrateurs : blush poudre, rouge crémeux et gloss.
- Deux familles d'applicateurs : pinceau souple et embout précis.
- Couches de maquillage persistantes, dépôt sous le pointeur, gomme/estompe, annuler/rétablir.
- Éclairage de studio et inspection macro ; rendu et simulation instrumentés.
- Export d'un `MakeupLook` et preuve technique d'alignement sur une géométrie faciale canonique compatible avec le futur AR.
- Une image ou une courte vidéo de référence consentie pour le *spike* de transfert ; **pas de caméra live requise pour valider P0**.

## Ordre de lecture conseillé

Lire d'abord le cahier, puis le plan, puis les décisions, les tests et les contrats. Le dossier est conçu pour être transmis à une équipe ou à un agent de développement (Codex, etc.).

## Sources de vérification

- Three.js WebGPURenderer : https://threejs.org/manual/pages/webgpurenderer
- Three.js StorageTexture : https://threejs.org/docs/pages/StorageTexture.html
- Three.js TSL : https://threejs.org/docs/pages/TSL
- MediaPipe Face Landmarker Web : https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/web_js
- MediaPipe modèle facial canonique : https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj
- MediaPipe Face Mesh/UV : https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/face_mesh.md
- WebGPU compatibilité : https://web.dev/blog/webgpu-supported-major-browsers?hl=fr
- Caméra : https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- Optique cosmétique (Huang et al., 2013) : https://onlinelibrary.wiley.com/doi/pdf/10.1002/cav.1523
- Licence MetaHuman : https://www.metahuman.com/license
- CNIL : https://www.cnil.fr/en/node/1112
