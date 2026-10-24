# Plan de réalisation du premier prototype P0 — Makeup Lab 3D

**Version :** 0.1 — 22 octobre 2026  
**Objectif P0 :** démontrer *un visage photoréaliste + des cosmétiques aux comportements physiques distincts + un look portable vers l'AR*, et non construire toute l'application finale.

## 0. Définition exacte de P0

Le prototype à développer comporte **une seule scène avatar**, avec peau/yeux/lèvres crédibles, un système de peinture non destructive et trois démonstrateurs :

| Produit | Région | Outil privilégié | Comportement visible attendu |
|---|---|---|---|
| Blush poudre rose | Deux joues | Pinceau souple | Accumulation granulaire, dépôt diffus et estompe |
| Rouge à lèvres crème rouge | Lèvres | Applicateur précis | Dépôt dense, épaisseur locale, étalement avec vitesse/pression |
| Gloss transparent | Lèvres | Applicateur précis | Film transparent brillant, se superposant au rouge sans l'effacer |

Le prototype doit également offrir : orbit/zoom, vues préréglées, trois éclairages, curseurs intensité/diamètre/charge/vitesse de dépôt, couches, gomme/estompe, annulation/rétablissement, comparaison avant/après, sauvegarde/rechargement et export de `MakeupLook`.

**Ce que P0 ne doit pas bloquer :** webcam directe, classification automatique des produits commerciaux, reconstruction faciale à partir d'une photo, calage chromatique absolu, mascara fibre à fibre.

**Expérience d'architecture obligatoire en parallèle :** prendre une carte cosmétique issue de P0 et l'afficher sans repeindre sur le *canonical_face_model* MediaPipe ou une photo/vidéo de référence via maillage reconstruit.

## 1. Jalons et dépendances

```
J0  Cadrage, repo, tests/capacités, atlas canonique
 ├────────────── J1  Avatar/rendu peau + photo de référence
 └────────────── J2  Raycast et peinture UV canonique
                        |
                        v
                    J3  Poudre et brush dynamique
                        |
                        v
                    J4  Crème + gloss + multicouches
                        |
                        v
                    J5  Optimisation, undo/redo, fichiers et UX
                        |
                        v
                    J6  Démo validée, transferts canonique/AR, rapport
```

### J0 — Mise en place et élimination des risques (sprint exploratoire)

**Tâches :**

- Créer monorepo TypeScript Vite/React + Three.js à version figée, test runner et vérification lint/format.
- Initialiser WebGPURenderer, présenter adaptateur et type de backend actif. Tester le comportement sans WebGPU, en particulier compute/storage textures ; écran de compatibilité explicite.
- Lire l'OBJ canonique MediaPipe et sa topologie 468 ; produire UV et masques anatomiques en texture.
- Définir type `FaceAtlas`, mapping asset↔atlas et `MakeupLook` versionnés.
- Charger scène glTF/GLB factice et effectuer un render pipeline neutre.
- Mesurer la présence d'API et limites matérielles sur machine principale et navigateur de secours.
- Ajouter capture automatisée de captures « golden image » et un écran de statistiques.

**Livrables :** scène navigable, page diagnostic, première carte UV colorée sur visage canonique, schéma de sauvegarde et test JSON.

**Critère de sortie :** la couleur placée à des coordonnées canoniques connues apparaît exactement sur la zone anatomique attendue ; échec contrôlé si WebGPU compute indisponible.

**Risque bloquant :** ne pas écrire le moteur poudre avant de résoudre ce mapping ; le mapping est la condition de P1.

### J1 — Avatar et rendu de référence

**Tâches :**

- Sélectionner un avatar licencié pour les livrables, choisir topologie et préparer export Blender→GLB.
- Vérifier flux textures couleur linéaire vs sRGB, normales, roughness, éclairage physique.
- Créer configurations « studio doux », « latéral rasant » et « lumière neutre ».
- Affiner yeux, cils, reflets, SSS et microreliefs sans surdétail coûteux.
- Définir six captures d'angles imposés (face, 3⁄4 G/D, profil, gros plan joue, gros plan lèvres) pour comparaisons ultérieures.

**Livrables :** avatar exploitable, assets référencés, scène neutre stable, rendu sans maquillage évalué sous trois éclairages.

**Critère de sortie :** un groupe de revue peut inspecter macro peau/lèvres/yeux, aucun artefact évident de UV/normales ni de reflets ; FPS mesurées avec budget.

### J2 — Moteur de peinture non destructif

**Tâches :**

- Raycaster sur triangle, extraction `intersection.uv`, conversion vers atlas canonique, échantillonnage de stroke uniforme en distance.
- Pinceau circulaire + embout précis, souris avec pression simulée et stylet si disponible.
- Splat de matière dans la zone autorisée par mask, mise à jour atlas texture en passe GPU ; solution CPU provisoire autorisée pour valider contrat.
- Correctif couture UV et bordure anatomique ; affichage d'un mode diagnostic couleur par région.
- Event log des strokes avec seed, identifiant produit, paramètres outil et région.

**Livrables :** trace persistante colorée sur visage tourné, expérience de peinture lèvres/joues, tests couture.

**Critère de sortie :** tracé fluide sans saut sur un ensemble de 10 parcours de test ; aucun dépôt sur surface non autorisée ; tourner le modèle ne bouge pas les traces.

### J3 — Dépôt « blush poudre » et vraie estompe

**Tâches :**

- Définir profil poudre (`adhesion`, `grain`, `spread`, `pigmentStrength`, `pickupEfficiency`).
- Répartir le dépôt selon la distance à l'empreinte, la pression, l'orientation et une distribution stochastique à graine fixe.
- Introduire réserve de pigment dans le pinceau, épuisement sur stroke prolongé et mode rechargement.
- Estomper par redistribution locale de pigment, avec tests de conservation de masse avant/après dans une tolérance choisie.
- Créer comparaison de 3 gestes (tapoter, balayage lent, balayage rapide).

**Livrables :** une vraie démonstration poudre non équivalente à « peinture transparente ».

**Critère de sortie :** la même interaction produit des résultats répétables ; les gestes ont un impact visuel cohérent ; test de bilan de matière réussi.

### J4 — Rouge crème, gloss et empilement optique

**Tâches :**

- Ajouter état `pigment`, `binder/film`, `wetness` pour produits concernés ; résoudre diffusion/étalement local en compute ou approximation explicitement étiquetée.
- Ajouter couche rouge à lèvres dense ; épaisseur et estompe dépendantes du geste.
- Ajouter couche gloss transparente avec roughness faible et spéculaire dépendant de l'épaisseur.
- Gérer l'ordre des couches (poudre/blush sur peau ; gloss sur rouge) et leur opacité séparée.
- Tester sous lumières frontales/latérales : les reflets gloss bougent avec la lumière mais la couleur de base ne change pas arbitrairement.

**Livrables :** trois looks démo (« naturel », « intense mat », « gloss sur rouge ») + valeurs de référence.

**Critère de sortie :** différences identifiables au premier regard entre poudre, crème et gloss ; lèvres sans débordement vers ouverture buccale au repos.

### J5 — Expérience complète, performance et stockage

**Tâches :**

- Interface simple mais finie : palette gauche, viewport central, propriétés à droite, couches en bas, ajustement responsive.
- Undo/redo par journal de strokes et checkpoints ; replay à `dt` fixe ; tests après 20 modifications.
- IndexedDB + export/import ZIP : manifest versionné, strokes + cartes checkpoint, vérification d'intégrité.
- Diagnostics FPS, résolution atlas, timings GPU si disponibles ; quality presets `Ultra`, `Balanced`, `Lite`.
- Gestion perte GPU, GPU indisponible, imports corrompus, assets manquants, undo pendant calcul.
- Revue accessibilité clavier, focus, labels, contraste des commandes et `prefers-reduced-motion`.

**Livrables :** studio P0 utilisable hors réseau après chargement des assets, tests de sauvegarde et page de benchmark.

**Critère de sortie :** démonstration reproductible de 10 minutes sans erreurs console ni chute durable de fluidité inexpliquée ; contrôle FPS et consommation estimée.

### J6 — Pont vers l'AR, revue et décision P1

**Tâches :**

- Exporter un look depuis le studio ; le charger sur un avatar canonique distinct à faible polygonage.
- Tester l'alignement sur une image ou un clip de référence autorisé : extraction de landmarks MediaPipe, triangles, UV canonique, compositing simple.
- Vérifier symétrie gauche/droite, miroirs, lèvres ouvertes et inclinaison modérée.
- Produire un rapport : performances réelles, qualité perçue, limites connues, captures avant/après, logs.
- Évaluer les risques résiduels et ouvrir le backlog P1 (worker MediaPipe, stabilisation, masque bouche/yeux, variation d'éclairage, compatibilité mobile).

**Livrables :** vidéo courte de démonstration P0 et prototype de transfert sur image/clip, rapport go/no-go.

**Critère de sortie :** un look ne requiert pas d'être redessiné pour être appliqué au second support ; aucune dépendance à la topologie du premier avatar.

## 2. Ordre d'exécution des tâches critiques

Il est préférable de faire **trois spikes en parallèle** dès J0/J1 :

- `SP-UV` : un point bleu sur la joue canonique se transpose à la même région sur l'avatar haut détail et sur le maillage de tracking.
- `SP-COMPUTE` : mise à jour d'un petit atlas `StorageTexture` et lecture du résultat dans un matériau, performance calculée ; test séparé du renderer en fallback WebGL2.
- `SP-SKIN` : une scène photo de peau nue, lèvres et yeux sous deux lumières, avec SSS et colorimétrie correcte.

Si un de ces trois spikes échoue, il faut réduire ou modifier l'architecture avant de développer les produits cosmétiques.

## 3. Backlog priorisé de P0

| Epique | Histoires/tâches prioritaires | Priorité |
|---|---|---|
| Fondations | TypeScript, WebGPU capabilities, rendu Three.js, CI | P0 |
| Atlas | Canonical UV, remap, masques, debug atlas, seams | P0 |
| Assets | Avatar peau/lèvres/yeux, textures, lumières HDR | P0 |
| Peinture | Raycast, stroke interpolation, empreinte, pression et recharge | P0 |
| Matière poudre | Dépôt stochastique, adhérence, estompe | P0 |
| Matière crème | Film, pigment, étalement, couche lipstick | P0 |
| Matière gloss | Film transparent, spéculaire, épaisseur | P0 |
| UX | palette, viewport, couches, undo/redo, avant/après | P0 |
| IO | sauvegarde locale, format portable, export/import | P0 |
| Profilage | scènes de test, FPS, latence, memory estimée | P0 |
| AR bridge | Look sur canonique/clip, correctifs lèvres et miroir | P0 |
| P1 | webcam, tracking, adaptation lumière, partage capture | Ensuite |
| P2 | fond de teint, mascara, fluides complexes, pinceaux 3D | Ensuite |

## 4. Scénarios de démonstration P0

**Démo A — Peau nue / lumière rasante** : déplacer la source principale ; voir porosité/SSS sans plastification. Baseline visuelle.

**Démo B — Blush poudre** : déposer deux passages sur la joue gauche, constater accumulation ; estomper sans effacer toute la matière ; incliner la tête.

**Démo C — Rouge + gloss** : rouge dense sur lèvres, puis gloss transparent. En lumière rasante, déplacement des reflets sans disparition du rouge. Vues face et profil.

**Démo D — Undo et persistance** : 20 gestes, annuler 5, rétablir 5, exporter, fermer/rouvrir et contrôler fidélité.

**Démo E — Pont AR** : utiliser le même `look` sur le canonique MediaPipe rendu dans une photo/vidéo de test, montrer simultanément les deux supports.

## 5. Métriques et jalons qualité

Les seuils sont **des cibles de validation**, pas des performances constatées :

- Studio 1080p sur GPU principale : 60 FPS médiane ; 1 % low ≥ 40 FPS dans les scènes P0 ; mesurer navigateur, version, taille canvas, résolution interne.
- Premier retour pinceau : P95 ≤ 50 ms mesuré de l'entrée à l'image rendue ou, à défaut, proxy instrumenté clairement nommé.
- Latence interactive acceptable même lors d'un undo ; aucune pause bloquante répétée > 200 ms sur gestes standards.
- Taux de traces sur mauvaise région : 0 dans les 10 trajectoires d'acceptation sélectionnées ; inspection macroscopique des coutures.
- Écart entre état initial et réouvert : pas de différence visible significative à seuil de comparaison défini dans `04_PLAN_DE_TESTS.md`.
- AR bridge : 5 séquences de poses préétablies avec cohérence droite/gauche et respect de masque lèvre/bouche.

**Mesure de qualité perçue :** trois évaluateurs examinent à l'aveugle références macro / rendus pour détecter les défauts majeurs de peau, produits et contour ; ce n'est pas une preuve de photoréalisme universel.

## 6. Estimation de charge indicative

Ces estimations concernent **un développement à réaliser par une personne expérimentée en WebGPU/Three.js avec accès à un artiste 3D/asset de qualité**, pas un engagement de livraison et pas le temps de travail du présent assistant.

| Jalon | Charge technique indicative |
|---|---|
| J0 — fondations, atlas, compute | 1–2 semaines |
| J1 — avatar/rendu photoréaliste de référence | 1–3 semaines, variable selon les assets |
| J2 — moteur pinceau/UV | 1–2 semaines |
| J3 — poudre | 1–2 semaines |
| J4 — crème et gloss | 2–3 semaines |
| J5 — UX/IO/performance | 1–2 semaines |
| J6 — pont AR, recette | 1–2 semaines |

En pratique, une première démonstration ciblée peut apparaître avant la fin de tous les jalons ; prévoir une enveloppe **de l'ordre de 8 à 14 semaines de travail technique**, avec chevauchements possibles et fortes dépendances à la qualité/aux droits des assets. La construction ultérieure de P1 sur plusieurs téléphones requiert un budget de validation séparé.

## 7. Priorité de développement recommandée pour Codex

Ne pas demander d'emblée « fais l'application complète ». Exécuter par tickets ordonnés avec capture/rendu/tests à chaque ticket :

1. **Ticket 001 :** squelette Vite/React/Three.js, renderer WebGPU détecté, fallback vérifié, page diagnostic.
2. **Ticket 002 :** chargement canonical OBJ, UV debug, masques région joues/lèvres, scènes de tests.
3. **Ticket 003 :** avatar GLB et projection `highres↔canonical`, tests points anatomiques.
4. **Ticket 004 :** raycaster, empreinte et `BrushStroke` serializable, trace persistante simple.
5. **Ticket 005 :** texture compute, dépôt et réserves, test de bilan et régression.
6. **Ticket 006 :** rendu poudre photoréaliste, références, estompe.
7. **Ticket 007 :** matériaux crème et gloss, couches ordonnées, éclairage.
8. **Ticket 008 :** interface, undo/redo, IO/versioning.
9. **Ticket 009 :** tests perf et profil low/medium/high.
10. **Ticket 010 :** smoke test transfert du look vers MediaPipe canonique / frame de test.

**Définition de fini pour chaque ticket :** code, test(s), scénario reproductible, capture si changement visuel, consommation mémoire/perf comparée, aucune API inventée, limitations explicites dans README.

## 8. Décision finale attendue

**GO P1** uniquement lorsque l'atlas canonique, les trois matières, les sauvegardes et le rendu P0 sont opérationnels, avec chiffres mesurés. Si le pont AR fonctionne mais que la physique ralentit trop le studio, conserver le solveur uniquement en studio et exporter un état optique compact pour AR ; c'est l'architecture voulue depuis le départ.
