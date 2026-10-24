# Cahier des charges technique — Makeup Lab 3D

**Version :** 0.1 — 22 octobre 2026  
**Statut :** spécification initiale, soumise à validation expérimentale  
**Périmètre :** studio de maquillage 3D temps réel (P0), puis essayage caméra (P1)  
**Priorité :** équilibre simulation physique / photoréalisme / fluidité

---

## 1. Vision produit et objectifs

### 1.1 Objectif

Développer une application Web où l'utilisateur applique des cosmétiques par des gestes interactifs sur un visage 3D photoréaliste. Chaque produit doit posséder des comportements distincts (dépôt, transfert, étalement, accumulation, séchage éventuel, brillance). Les looks doivent être persistants, éditables, exportables, puis projetables en temps réel sur le visage réel de l'utilisateur via caméra dans une phase ultérieure.

### 1.2 Principes structurants

1. **Un seul modèle canonique de maquillage** pour les deux modes : la physique est calculée au moment de l'application en studio ; le rendu caméra projette ensuite l'état cosmétique, sans relancer le solveur par image.
2. **Physique visuellement crédible mais explicite sur ses approximations** : conservation approximative des masses déposées, variables distinctes pour pigments et véhicule/solvant, comportement dépendant du produit. Ne pas prétendre à un modèle rhéologique ou colorimétrique scientifiquement validé avant mesures.
3. **Rendu photoréaliste d'abord sur un asset maîtrisé** : peau microtexturée, effets spéculaires, éclairage cohérent, teintes plausibles, absence de rendu plastique.
4. **Fonctionnement côté client** pour P0 ; pas de compte, pas de serveur et aucune transmission d'images/caméra par défaut.
5. **Progressivité matérielle** : WebGPU calcul sur machines compatibles ; fallback explicite pour le rendu et l'édition simplifiée sans compute. Ne pas confondre fallback WebGL2 du renderer et compatibilité du solveur compute.
6. **Qualité observable et mesurée** plutôt que démonstrations marketing : jeux de références, profilage, tests de conservation, comparaisons visuelles.

### 1.3 Usages cibles

- Création libre et expérimentation de looks cosmétiques sur avatar.
- Comparaison d'effets de produit et d'applicateur ; visualisation en lumière variée.
- Formation / démonstration d'application cosmétique et des mécanismes optiques.
- Essayage d'un look sur l'utilisateur via caméra, dans P1.

### 1.4 Hors périmètre explicite P0

- Vêtements, coiffure, génération d'un visage depuis une photo, reconstruction 3D individuelle.
- Simulation de mascara fibre par fibre, fluides 3D SPH/FLIP à pleine résolution, collisions volumétriques détaillées.
- Prédiction fidèle de teintes commerciales sans mesures spectrophotométriques.
- Essai caméra en production sur tous appareils, tracking des mains et pinceaux dans la webcam.
- Comptes utilisateur, achat de cosmétiques, catalogue de marques, collaboration en ligne, backend de sauvegarde.

## 2. Cibles et parcours utilisateur

### 2.1 Plateformes

- **Développement/recette primaire** : ordinateur Windows doté d'une GPU récente, Chrome ou Edge stables avec WebGPU ; résolution d'interface de référence 1920 × 1080, écran à calibration connue.
- **Secondaires P0** : macOS Apple Silicon dans un navigateur WebGPU ; vérification Linux/WebGPU uniquement après test de capacité réelle de la pile navigateur + pilote + adaptateur.
- **P1** : Chrome/Edge Android compatibles et Safari iOS 26+ si capacités vérifiées, sans garantie de parité compute ; caméra via HTTPS et permission explicite.
- **Mode dégradé** : navigateur non compatible WebGPU => rendu statique ou peinture simple CPU/WebGL2, sans promettre de simulation physique complète.

### 2.2 Parcours studio (P0)

1. Ouverture de l'application et contrôle de capacité GPU avec mode annoncé.
2. Chargement d'un visage prédéfini, d'un environnement de studio et de cosmétiques d'exemple.
3. Rotation, zoom, vues face/profil/3⁄4, lumière réglable.
4. Sélection d'un produit et d'un applicateur ; choix des propriétés pertinentes.
5. Dépôt par gestes sur la joue ou les lèvres ; résultat visible pendant l'interaction.
6. Estompe, effacement, ajout de couches, masquage, annulation et rétablissement.
7. Inspection avant/après, sauvegarde locale, export du look.
8. Test expérimental de projection de ce look sur visage canonique/une image de référence.

### 2.3 Parcours caméra (P1)

1. Sélection d'un look issu de P0, autorisation caméra volontaire.
2. Détection d'un seul visage, stabilisation temporelle, affichage de l'overlay.
3. Projection du maquillage sur les zones anatomiques cibles, adaptation visuelle à l'éclairage.
4. Mouvement de la tête et expressions : le maquillage conserve sa position et sa forme apparente.
5. Interruption du suivi : effet masqué/atténué ; pas de dérive flottante.
6. Capture d'image uniquement sur action volontaire, arrêt de la caméra et suppression de la session.

## 3. Exigences fonctionnelles identifiées

| ID | Priorité | Exigence | Critère de recette |
|---|---|---|---|
| F-001 | P0/Must | Afficher un avatar 3D réaliste et contrôlable | Vues face, profil et 3⁄4 ; orbit, zoom, remise à zéro |
| F-002 | P0/Must | Sélectionner un produit et un applicateur | Au moins 3 produits de familles différentes et 2 applicateurs |
| F-003 | P0/Must | Déposer du maquillage par raycasting UV | Trace suit le pointeur, demeure correcte après rotation |
| F-004 | P0/Must | Limiter chaque produit à sa région anatomique | Blush joue, rouge/gloss lèvres, pas de fuite grossière dans l'œil/la bouche |
| F-005 | P0/Must | Différencier le comportement poudre/crème/gloss | Réponses visiblement et paramétriquement distinctes à pression et vitesse égales |
| F-006 | P0/Must | Gérer couches et outils | Ajouter, masquer, opacité, estomper, effacer, annuler/rétablir |
| F-007 | P0/Must | Enregistrer un projet local et l'exporter | Réouverture fidèle dans les tolérances visuelles documentées |
| F-008 | P0/Must | Modifier l'éclairage sans modifier le maquillage | Trois presets et comparaison avant/après |
| F-009 | P0/Must | Exposer données de performance | FPS, temps CPU/GPU (si accessible), résolution simulation, mémoire estimée |
| F-010 | P0/Must | Produire un `MakeupLook` canonique portable | Projection correcte sur maillage canonique de test, sans re-peinture |
| F-011 | P0/Should | Saisir pression stylet et inclinaison si supportée | Paramètres observables avec valeurs alternatives pour souris |
| F-012 | P0/Should | Traces reproductibles pour tests | Même séquence avec même graine produit des images comparables |
| F-013 | P1/Must | Autoriser et arrêter caméra | Permission utilisateur, aucun flux réseau, arrêt effectif des tracks |
| F-014 | P1/Must | Projeter un look canonique sur un visage détecté | Suivi stable en mouvements modérés et expressions simples |
| F-015 | P1/Must | Ne pas couvrir l'intérieur de la bouche/les yeux | Masques anatomiques et tests d'occlusion |
| F-016 | P1/Should | Adapter l'apparence aux variations de luminosité | Réglages automatiques simples + correctif manuel ; résultat non calibré déclaré |
| F-017 | P1/Should | Réduire jitter et latence perceptible | Filtrage temporel et mesure sur clips de référence |
| F-018 | P2/Could | Simulation avancée des coulures, mascara et cils | Recette spécifique ultérieure |

`Must` = indispensable ; `Should` = souhaitable si budget ; `Could` = version ultérieure. P0 et P1 sont des jalons, pas des dates de livraison.

## 4. Architecture logicielle

### 4.1 Choix de la stack

- **Langage / application** : TypeScript strict, React + Vite pour interface ; état UI via store léger ; sans dépendance serveur obligatoire.
- **3D** : Three.js `WebGPURenderer`, TSL/NodeMaterials, glTF/GLB ; ne pas utiliser directement `ShaderMaterial`/`onBeforeCompile` avec WebGPURenderer ; pipeline colorimétrique linéaire et sortie contrôlée.
- **Calcul** : shaders de calcul WebGPU pilotés depuis l'application, idéalement via TSL lorsque ses API couvrent le besoin. Si nécessaire, sous-système WGSL/WebGPU explicite encapsulé derrière un adaptateur, après vérification d'interopérabilité avec les ressources du renderer Three.js ; aucune interop implicite supposée.
- **Visages/objets** : Blender ; cartes adaptées (base color, normals, roughness, masques) ; compression des textures statiques via KTX2 selon support.
- **Caméra P1** : `getUserMedia` + MediaPipe `@mediapipe/tasks-vision` + superposition WebGL/WebGPU ; inférence hors thread UI si possible.
- **Tests** : Vitest pour logique pure ; Playwright pour parcours ; captures de références et tests manuels comparés visuellement ; profilage navigateur + traces d'événements de brosse.
- **Stockage** : IndexedDB pour brouillons/ressources ; export zip local contenant manifeste, strokes et checkpoints binaires documentés ; pas de stockage cloud par défaut.

### 4.2 Modules et frontières

```
apps/web-studio/                  React, UI, router Studio/AR
packages/domain/                  CosmeticMaterial, MakeupLook, BrushStroke
packages/face-canonical/          UV canonique, régions, correspondances avatars
packages/paint-engine/            Raycasting, stroke sampling, outils
packages/physics-engine/          Dépôt, transfert, flux de surface, séchage
packages/optics-engine/           Couches, réflectance, roughness, SSS
packages/render-three/            Avatar, lumière, camera 3D, TSL
packages/ar-engine/               MediaPipe, projection, smoothing, occlusion
packages/project-io/              version, sérialisation, migrations, sauvegarde
packages/benchmarks/              scènes fixes, métriques et golden images
assets/                            GLB, textures, masques, HDRI licenciés
```

Chaque paquet devra posséder un contrat explicite et des tests. `paint-engine` publie des événements normalisés ; `physics-engine` possède le véritable état des matières ; `render-three` consomme cet état sans le modifier ; `ar-engine` consomme le `MakeupLook` préparé/baké.

### 4.3 Chaîne de données canonique

```
Pointer/stylet
   -> échantillons écran + pression
   -> intersection triangle avatar
   -> coordonnées UV et région canonique
   -> événements BrushStroke versionnés
   -> état physique GPU (matières)
   -> cartes optiques dérivées
   -> rendu studio
   -> sauvegarde MakeupLook + checkpoints
   -> projection AR sur mesh MediaPipe canonique
```

La correspondance avatar ↔ atlas canonique est une **pièce obligatoire** : un beau visage 3D avec un UV arbitraire et un filtre caméra construit séparément rendrait P1 très coûteux. Un asset studio de haute résolution doit disposer d'une carte de projection (barycentric map / UV remap) vers le maillage canonique utilisé pour l'AR.

**Subtilité MediaPipe** : le modèle canonique historique utilise 468 points avec coordonnées UV ; la sortie Face Landmarker moderne expose 478 points dont 10 iris. Les iris ne deviennent pas magiquement des sommets de l'atlas facial. Versionner la correspondance de topologie et vérifier les indices avant utilisation.

## 5. Avatar 3D et pipeline d'assets

### 5.1 Contenu de l'avatar P0

- Maillage de visage propre, neutre, de densité suffisante pour inspections 3⁄4 et macro ; échelle physique cohérente.
- Texture de peau créée/licenciée, colorimétrie documentée ; normal detail pour pores et lèvres ; roughness et variations de surface non uniformes.
- Yeux avec cornée/iris et réflets contrôlés ; cils et sourcils plausibles sans obligatoirement simuler chaque fibre en P0.
- Définition explicite des lèvres supérieure/inférieure et bord de bouche, paupières, zones non maquillage.
- UV sans recouvrement dans les régions peintes ; padding/marges autour des îlots ; seams documentés.
- Rig minimal (neutre, sourire, ouverture de bouche, clignement) **optionnel P0 mais important pour les tests de transfert**.
- Au moins une peau de référence bien calibrée ; une petite gamme de carnations supplémentaire souhaitable avant P1, sans simple multiplication RGB présentée comme modèle anatomique fidèle.

### 5.2 Sources d'assets

- Option commerciale rapide : Character Creator/SkinGen ou MetaHuman, sous réserve des droits d'utilisation, d'export et de redistribution des fichiers livrés.
- Option autonome : personnage original Blender + textures produites/achetées sous licence compatible.
- La licence MetaHuman autorise l'usage hors Unreal Engine mais les conditions de licence et la redistribution des assets restent à vérifier au cas par cas avant publication.
- Aucun contenu tiers non redistribuable ne doit être embarqué dans un dépôt public sans permission.

### 5.3 Optimisation

- Séparer géométrie haute définition de l'atlas de simulation pour éviter de faire croître le compute avec le nombre de triangles.
- Charger textures statiques compressées KTX2 si pertinentes ; textures dynamiques en formats de travail GPU non compressés.
- Éviter que la fidélité des reflets dépende d'une seule image HDR : prévoir plusieurs configurations et une exposition réglable.

## 6. État cosmétique, matières et physique

### 6.1 Unité de surface

L'unité stable est le **texel canonique** représentant une région de peau/lèvre, avec correspondance vers le maillage 3D et le maillage suivi par caméra. On stocke des quantités relatives normalisées ou calibrées, et **on indique explicitement leur unité**. Ne jamais confondre RGB destiné au rendu et masse de pigment.

### 6.2 Données par couche

Au minimum :

- `pigmentLoad` : densité ou composition des pigments pour une famille de produit (couche sans teinte fixe codée dans la texture de peau).
- `filmThickness` : épaisseur relative de couche / liant ; valeur nulle hors zone.
- `wetness` : proportion de véhicule/solvant permettant étalement et évolution de la brillance.
- `roughnessModifier` et `specularModifier` **dérivés**, pas arbitrairement écrits par le pinceau.
- `regionMask`, `validSurfaceMask`, `seamPadding` : cartes statiques, séparées de l'état physique.
- `layerOrder`, `opacityOverride`, `blendMode` : composition artistique contrôlée et versionnée.
- `toolReservoir` : quantité de produit encore présente sur l'applicateur.

Éviter un schéma trop large « tout RGBA » comme vérité métier : la structure logique est en champs typés, la représentation GPU est un détail interchangeable (plusieurs textures R16F/RG16F/RGBA16F, buffers ou formats plus compacts selon mesures).

### 6.3 Modèle de brossage

Pour chaque échantillon du geste :

1. Raycast vers avatar, interpoler UV, convertir vers atlas canonique, vérifier masque autorisé.
2. Construire empreinte du pinceau : rayon, angle, forme, pression, vitesse tangentielle et texture de brosse.
3. Déterminer dépôt par empreinte et charge restante de l'outil, saturer selon la capacité locale.
4. Mettre à jour les champs matériels dans une région active ; éviter d'exécuter un compute plein atlas pour un petit coup.
5. Pour brosses estompeuses, transférer une partie de la matière entre texels ; garder un bilan de masse avec tolérance.
6. Appliquer, selon matériau, un ou plusieurs pas d'évolution surfacique à `dt` fixé ; reconstituer le rendu.
7. Archiver des événements non destructifs et checkpoint périodique pour undo/redo.

La **souris** n'a pas de pression native fiable : choisir une pression simulée réglable, ne pas s'appuyer sur un `PointerEvent.pressure` qui vaut zéro ou une valeur par défaut selon l'appareil. Avec un stylet, utiliser les données disponibles sans les rendre obligatoires.

### 6.4 Modèles de produit P0

**Blush poudre**

- Dépôt discret, distribution stochastique reproductible (graine par stroke), adhérence et accumulation non uniforme selon zone et outil.
- Estompe par redistribution limitée de pigment ; rugosité plutôt élevée ; couche optique diffuse.
- Aucun solveur de fluide requis ; particules microscopiques représentées statistiquement en texture.

**Rouge à lèvres crémeux**

- Dépôt lié à la charge, pression, vitesse ; étalement latéral dépendant de la viscosité et du cisaillement appliqué.
- Quantité de pigment et liant suivies séparément ; épaisseur contrôlée ; bordures et microreliefs des lèvres.
- Limitation du dépôt à `upperLip` et `lowerLip`, sans baver dans l'ouverture de la bouche à l'état nominal.

**Gloss**

- Film translucide avec rugosité très basse et réponse spéculaire forte ; épaisseur inégale.
- Flux surfacique et lissage/accumulation limités, guidés par la gravité tangentielle et l'applicateur si désiré.
- Peut se superposer au rouge à lèvres sans détruire les pigments dessous ; reflets réactifs à l'éclairage.

### 6.5 Évolution temporelle

- P0 : pas déterministe (ex. simulation à `dt` fixe), quelques itérations locales pendant le geste, retour à l'équilibre court et borné.
- Séchage éventuel du véhicule / humidité ; ne pas supprimer la masse pigmentaire quand l'eau s'évapore.
- `mass_before + deposited - removed - transferred ≈ mass_after` dans les cas pertinents ; tolérance explicitée et surveillée en test.
- Pas de revendication « simulation Navier–Stokes réelle » pour un modèle simple de diffusion/transport surfacique.
- P2 : coulures, micro-gouttes, dépôt multi-couches plus avancé, adhérence dépendant de la formulation réelle.

### 6.6 Frontières spatiales

- Masques lèvres/joues et distance géodésique approximée pour éviter les brosses franchissant des trous du maillage.
- Dilation / stitching aux seams UV ; vérifier un coup de brosse traversant une couture.
- Orientation gauche/droite exprimée par rapport **au sujet**, pas à l'écran miroir.
- Ne pas interpréter un texel de surface absente comme vide à remplir : empêcher toute diffusion hors domaine.

## 7. Rendu optique photoréaliste

### 7.1 Peau

- BRDF PBR avec cartes de couleur, normales fines et rugosité spatialisée.
- Approximation de diffusion sous-cutanée (SSS) adaptée au visage ; budget et mode de repli.
- Calibration de l'exposition, color management en espace linéaire, conversion correcte de sortie sRGB ; pas de mélange physique en sRGB encodé.
- Reflets des yeux, cornée, film humide, lèvres ; éviter qu'un modèle de peau et un shader de cosmétique donnent deux éclairages contradictoires.

### 7.2 Compositing cosmétique

- Couleur de la couche calculée à partir du pigment, de l'épaisseur et des propriétés optiques ; transparence issue d'un modèle documenté.
- À P0, approximation paramétrique RGB/Beer-Lambert ou modèle d'absorption plus simple pour permettre l'interactivité ; distinguer mélange de pigments et simple alpha blending.
- P1+ : modèle Kubelka–Munk, tabulation pré-calculée ou LUT pour des produits spécifiques, voire spectral à quelques bandes, **après** constitution de mesures et validation ; ne pas présenter une adaptation arbitraire de K-M comme vérité physique.
- Top layer du gloss géré optiquement au-dessus du lipstick ; roughness et spéculaire influencés par épaisseur.
- L'épaisseur de matière ne doit pas donner une silhouette géométrique irréaliste en P0 (pas de vraie géométrie de goutte nécessaire).

### 7.3 Références visuelles et contrôles

Pour chaque famille de produit, capturer des photos d'échantillons réels : même éclairage frontal/latéral, même focale de référence, plusieurs intensités de dépôt, différentes peaux et outils. P0 vise une correspondance **perceptuelle qualitative** ; la précision colorimétrique absolue n'est pas un critère avant calibration.

## 8. Atlas canonique et contrat de portabilité

### 8.1 Atlas stable

- Topologie et UV canoniques numérotés (`atlasVersion`, `topologyVersion`).
- Registres des régions : `leftCheek`, `rightCheek`, `upperLip`, `lowerLip`, `leftEyelid`, `rightEyelid`, etc.
- Masques et zones interdites : sclère, iris, bouche interne, peau non couverte, cheveux si segmentation disponible.
- Correspondance asset haute résolution → canonique : par indexation triangle et coordonnées barycentriques, ou carte de remap UV bakée et testée.
- Au besoin, atlas distinct lèvres/surface peau, **mais représentation unifiée en API**. Les UV source Blender et ceux du modèle MediaPipe ne sont pas supposés identiques.

### 8.2 `MakeupLook`

Objet portable comprenant : version de format, atlas, produits et propriétés physiques, ordre des couches, `BrushStroke` horodatés/seedés, checkpoints binaires optionnels, région d'application, profil de rendu et métadonnées non personnelles. Les fichiers sauvegardés **ne doivent pas contenir un portrait/capture caméra par défaut**.

### 8.3 Export

- Format cible : archive `.makeup` (ZIP) avec `manifest.json`, données de couches en binaire versionné, et `preview.png` **uniquement si l'utilisateur choisit un aperçu** ; sauvegarde locale en IndexedDB en P0.
- Un `look.json` léger pourra être exporté pour les démos tant que les strokes suffisent à reconstruire l'état ; **les différences de calcul entre GPU imposent ensuite un checkpoint pour une fidélité exacte**.
- Les fichiers à version inconnue ou invalides sont refusés proprement ; migrations explicites, jamais modification silencieuse.

## 9. Phase P1 : essayage caméra

### 9.1 Pipeline

```
Webcam HTTPS avec consentement
 -> image caméra locale
 -> MediaPipe FaceLandmarker (478 points, 52 blendshapes optionnels)
 -> espace de tracking et maillage triangulé canonique
 -> association des UV / masques cosmétiques
 -> stabilisation temporelle + corrections pose/expression
 -> shader de projection optique sur image vidéo
 -> occlusion (bouche, yeux; cheveux/mains en version ultérieure)
 -> composition vidéo + maquillage
```

**Attention :** MediaPipe renvoie des repères 3D estimés, pas un scan fidèle de l'épiderme. La caméra ne mesure pas directement la rugosité, l'absorption spectrale ni la quantité de fond de teint. L'AR sera donc un **transfert d'apparence** fondé sur le maquillage créé en studio, pas une seconde simulation physique égale à un visage mesuré.

### 9.2 Précautions d'implémentation

- Versionner et tester indices et repères 468/478 ; gérer miroir écran indépendamment du repère physique.
- En mode vidéo Web, `detectForVideo` est synchrone : organiser un Worker lorsque le pipeline et les capacités navigateur le permettent, et mesurer la contention.
- Réduire jitter au moyen d'un filtre de pose/landmarks qui ne crée pas une latence excessive ; recaler régulièrement pour limiter drift.
- Les yeux, lèvres et bouche nécessitent des masques dynamiques dépendant des expressions ; un simple rectangle collé au visage ne suffit pas.
- En cas de non-détection ou de confiance insuffisante, masquer/fondre l'overlay et signaler l'état plutôt que prolonger un faux tracking.
- Gestion photométrique P1 : estimation grossière de lumière ambiante/contraste ; pas de promesse de correspondance exacte avec une teinte réelle sans échantillons et calibration.
- Phase mobile : adapter résolution d'atlas et budget shader au profil matériel.

### 9.3 Confidentialité

- Caméra uniquement après interaction explicite ; HTTPS (ou localhost en développement), permission navigateur ; indicateur vidéo visible et bouton d'arrêt.
- Aucune transmission par défaut des images, landmarks ou frames à une API distante ; éviter les trackers tiers dans la page caméra.
- Capture/export uniquement sur action volontaire ; suppression locale des vidéos/stills, nettoyage des streams et buffers persistants lorsque l'utilisateur le demande.
- Politique de confidentialité et audit RGPD avant déploiement public. Ne pas confondre suivi de landmarks pour effet cosmétique et identification biométrique ; il reste possible de traiter des données personnelles, selon l'usage effectif.

## 10. Exigences non fonctionnelles et budgets

| ID | Cible initiale mesurable | Portée / réserve |
|---|---|---|
| NF-001 | 60 FPS médiane, 1 % low ≥ 40 FPS | P0 1080p sur GPU de développement ; **objectif**, à mesurer sur scène fixée |
| NF-002 | Premier retour visible au pinceau ≤ 50 ms P95 | Instrumentation vidéo/événements ; objectif ergonomique |
| NF-003 | 30 FPS cible en profil allégé | P0 appareils moins puissants ; réduction atlas, SSS, post-process |
| NF-004 | Atlas 1024² pour P0 initial puis test 2048² | Pas de taille maximale décrétée sans test visuel mémoire/perf |
| NF-005 | Pas de couture/trou visible en vue macro | Tests sur seams et bouche, sous lumières variées |
| NF-006 | 20 undo/redo consécutifs sans corruption visuelle | Critère de démonstration ; planifier historique scalable ensuite |
| NF-007 | Rechargement du projet sans perte des régions/couches | Comparaison visuelle avec seuil documenté |
| NF-008 | Aucune image caméra uploadée par défaut | Contrôle réseau et politique de confidentialité |
| NF-009 | Contrastes UI WCAG 2.2 AA/RGAA applicables | Les teintes de maquillage sont une palette artistique, pas des éléments de texte |
| NF-010 | Mode mouvement réduit et contrôles clavier | Zoom et outil utilisables sans animation non essentielle |
| NF-011 | Modules testables sans dépendre d'un serveur | Application Web installable facultative, testable en local via serveur de dev |
| NF-012 | Aucun crash GPU sans récupération d'interface | Gestion `device.lost`, états de chargement et erreurs |

**Budget mémoire indicatif :** un atlas 2048² en RGBA16F ≈ 32 Mio ; 4 textures ≈ 128 Mio, ou ≈ 256 Mio en double buffering, hors masques, textures peau, targets de rendu et surcoûts. Cette évaluation est théorique ; elle guide le choix de formats et de résolutions, elle ne prédit pas la VRAM effective.

## 11. Sécurité et exploitation

- Pas de secrets dans le frontend ; verrouillage de version (`pnpm-lock.yaml`) et analyse des dépendances.
- CORS et chemins locaux des médias maîtrisés ; échappement des noms de projets ; import de ZIP en environnement non privilégié avec quotas de taille et contrôle des formats.
- Gestion des pertes de contexte GPU, d'erreur shader, de caméras refusées, de fichiers corrompus et de GPU non compatible.
- Journal de performance minimal et local ; aucune télémétrie intrusive activée sans information appropriée.
- Conservation des droits des assets et crédits d'auteur dans un manifeste de licence.
- Stockage projet chiffré **non requis P0** si aucun compte ni donnée personnelle, mais explorer la protection de captures visage pour P1.

## 12. Risques et mesures de réduction

| Risque | Impact | Mesure de réduction |
|---|---|---|
| Aspect plastique du visage | Très fort | Qualité peau + yeux + calibration éclairage avant moteur pinceau |
| Couture UV/AR non compatible | Très fort | Spike atlas canonique dès sprint 0 ; contrôles visuels des régions |
| Performance GPU non maîtrisée | Fort | Textures parcimonieuses, compute local, FPS/VRAM instrumentés |
| Rendu des pigments incorrect | Fort | Séparer physique matière et optique ; références photo et adaptation progressive |
| TSL/API Three.js évolutive | Fort | Version épinglée, tests de non-régression, architecture derrière adaptateur |
| FallBack WebGL2 incomplet | Moyen/Fort | Capacités annoncées clairement, dégradation fonctionnelle explicite |
| Artefacts AR bouche/yeux/cheveux | Fort | Masques explicites, priorité bouche/yeux, segmentation avancée repoussée |
| Performances inférence caméra | Fort | Worker, fréquence de détection adaptative, streaming optimisé |
| Problèmes licence d'avatars | Fort | Validation de droits avant partage du dépôt et des fichiers |
| Risques vie privée en P1 | Fort | Traitement local, absence d'upload, permission explicite, revue RGPD |

## 13. Critères de validation P0 — go/no-go

P0 est considéré démontré si :

1. Un visage crédible peut être manipulé sans anomalie majeure sous trois éclairages.
2. Trois matériaux distincts (poudre, crème, gloss) possèdent trois signatures de dépôt/optique identifiables, même avec la même couleur nominale.
3. Les couches persistent lors de la rotation et du changement de lumière ; aucune fuite significative aux limites anatomiques.
4. Le studio comporte deux applicateurs, estompe, gomme, undo/redo, avant/après et rechargement de projet.
5. Les métriques de performances ont été mesurées, exportées et confrontées aux objectifs ; aucun résultat non mesuré ne sera annoncé comme atteint.
6. Un `MakeupLook` est correctement reprojeté sur la géométrie faciale canonique de test ; un second avatar ou une image de référence permet de vérifier le passage vers AR.
7. Le code source, les licences des assets, les contrats, les tests et un guide d'exécution reproductible sont présents.

En cas de déficit de réalisme, ne pas accélérer P1 : améliorer d'abord éclairage, peau, matériaux et textures. En cas de déficit de performance, garder la simulation physique sur studio desktop et créer un rendu AR plus léger, consommant uniquement des cartes pré-calculées.

## 14. Évolutions après P1

- Familles avancées : fond de teint, correcteur, eyeliner, fards métalliques, paillettes, mascara 3D, coulures.
- Simulation avancée de pigments par absorption/diffusion (Kubelka–Munk calibré, spectral simplifié).
- Gestion de pinceaux 3D avec déformation des fibres, tamponnement de poudre, salissure et nettoyage de l'outil.
- Essai caméra de plusieurs visages et appareils, occlusion par mains/cheveux, correction colorimétrique personnalisée.
- Bibliothèque de looks, partage optionnel, catalogue produit, modes tutoriel et formation.
- Application native seulement si performances et accès aux capacités caméra ne sont pas suffisants en Web.

## 15. Références techniques vérifiées (consultées en octobre 2026)

- Three.js — WebGPU/WebGL2 fallback, TSL et statut expérimental : https://threejs.org/manual/pages/webgpurenderer
- Three.js — StorageTexture WebGPU only : https://threejs.org/docs/pages/StorageTexture.html
- Three.js — compute TSL : https://threejs.org/docs/pages/TSL
- Three.js — textures compressées KTX2 : https://threejs.org/docs/pages/KTX2Loader.html
- MediaPipe — Face Landmarker JS, 478 landmarks, 52 blendshapes, appels sync : https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/web_js
- MediaPipe — maillage canonique avec UV (topologie historique 468) : https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj
- MediaPipe — Face Mesh (atlas, projection et modèle canonique) : https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/face_mesh.md
- MDN — permissions et HTTPS caméra : https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- WebGPU — état navigateurs : https://web.dev/blog/webgpu-supported-major-browsers?hl=fr
- Huang et al. (2013), *Physically based cosmetic rendering* : https://onlinelibrary.wiley.com/doi/pdf/10.1002/cav.1523
- Licence MetaHuman : https://www.metahuman.com/license
- CNIL — reconnaissance faciale, données biométriques : https://www.cnil.fr/en/node/1112
