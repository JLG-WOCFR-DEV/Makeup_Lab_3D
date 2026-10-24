# Architecture Decision Records (ADR) — Makeup Lab 3D

## ADR-001 — Studio avant AR, noyau `MakeupLook` commun
- **Statut :** accepté.
- **Contexte :** deux expériences, mais un seul look à transmettre.
- **Décision :** représenter le maquillage dans un atlas canonique et des propriétés optiques/physiques indépendantes de l'avatar ; le studio écrit cet état, l'AR le projette.
- **Conséquence :** difficulté initiale de mapping UV, mais économie structurelle majeure pour P1.

## ADR-002 — Three.js WebGPURenderer + TSL, capacité feature-gatée
- **Statut :** accepté sous réserve de *spike*.
- **Décision :** version figée de Three.js, WebGPURenderer, NodeMaterials/TSL. Calcul surfacique sur WebGPU ; API backend abstraite.
- **Attention :** le fallback automatique WebGL2 concerne le renderer ; `StorageTexture` pour compute nécessite un backend WebGPU. Ne jamais annoncer une équivalence fonctionnelle du fallback.
- **Critère :** test à froid `navigator.gpu`, initialisation backend, exécution shader, gestion device lost.
- **Source :** https://threejs.org/manual/pages/webgpurenderer

## ADR-003 — Physique surfacique plutôt que solveur volumétrique complet
- **Statut :** accepté.
- **Décision :** atlas 2D + champs matière, enregistrement du transfert de pigment/liant ; poudre par distribution stochastique, crème et gloss par écoulement/étalement simplifiés.
- **Conséquence :** temps réel possible sur desktop, sans prétendre simuler les véritables formulations chimiques.
- **Critère :** 3 comportements distincts, bilan de matière, tests visuels.

## ADR-004 — Maillage canonique MediaPipe comme pont, pas comme asset studio
- **Statut :** accepté.
- **Décision :** asset studio haute résolution indépendant, correspondance explicite vers topologie canonique 468 UV ; suivi 478 positions avec 10 repères supplémentaires pour iris.
- **Conséquence :** remap/bake et test symétrie essentiels.
- **Sources :** https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/face_mesh.md ; https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/iris.md

## ADR-005 — Deux niveaux d'optique
- **Statut :** accepté.
- **Décision :** P0 PBR peau/SSS + réflectance film cosmétique paramétrique ; P1+ absorption/diffusion mesurée et possibilité Kubelka–Munk/lookup spectral.
- **Motif :** sans mesures de véritables pigments, le spectre simulé donne une précision trompeuse.
- **Source :** https://onlinelibrary.wiley.com/doi/pdf/10.1002/cav.1523

## ADR-006 — Export portable, aucune donnée faciale d'utilisateur par défaut
- **Statut :** accepté.
- **Décision :** `MakeupLook` JSON versionné + checkpoints binaires optiques/physiques ; pas de vidéo ni landmark dans le projet de look ; capture explicite et facultative.
- **Risque :** reconstructions à GPU différent. Prévoir checkpoints et tolérances visuelles.

## ADR-007 — Web d'abord, native uniquement si P1 le justifie
- **Statut :** accepté sous validation.
- **Décision :** P0 sur desktop Chromium WebGPU, puis essai P1 navigateur mobile. Réévaluer wrapper natif seulement sur preuve de limitations caméra, GPU ou thermique.
- **Conséquence :** application accessible, code partagé, déploiement contrôlé.

## ADR-008 — Mesures avant optimisation
- **Statut :** accepté.
- **Décision :** aucun chiffre FPS, latence, VRAM ni qualité AR ne sera revendiqué sans trace de benchmark liée à l'environnement de test.
- **Livrable :** `/benchmarks` + tableaux (navigateur, GPU, fenêtre, DPR, qualité, résolution atlas, FPS, p95).

## ADR-009 — Sources d'assets sous licence vérifiée
- **Statut :** accepté.
- **Décision :** avatar commercial/ouvert possible, mais pas d'export non autorisé dans le dépôt ; conserver fichier de licences et documentation du pipeline.
- **Source :** https://www.metahuman.com/license

## ADR-010 — Confirmer ultérieurement le besoin de vrai mélange spectral
- **Statut :** à investiguer après J4.
- **Décision :** concevoir les contrats pigments indépendants des couleurs de sortie, mais ne pas complexifier les shaders par un modèle spectral complet en P0.
- **Validation :** comparaison de mélanges réels, profils de réflectance mesurés, tolérance colorimétrique à définir.
