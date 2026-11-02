# Makeup Lab 3D — consignes de travail

## Consignes actuelles de l’utilisateur (23 octobre 2026)

- Le 24 octobre, l’utilisateur a demandé une pause pour solliciter l’aide de Claude. Le développement de ce chat est suspendu au jalon validé ; lire `PASSATION_CLAUDE_2026-10-24.md`. Cette demande remplace la consigne initiale de ne pas utiliser Claude. Aucun envoi automatique n’a été fait.
- Toute installation Unreal Engine et ses caches volumineux doivent être sur le NVMe secondaire. Le volume de travail actuellement monté est `/Volumes/Dev`.
- Évaluer MetaHuman comme source possible de l’avatar réaliste.
- Demande du 24 octobre : pouvoir modifier le visage, les yeux, la bouche et les autres traits. Le premier éditeur local est décrit dans `FACE_SHAPE_MODEL.md` ; ne pas le présenter comme l’éditeur DNA complet d’Epic.
- Communiquer et documenter en français.
- Demande du 26 octobre : utiliser DialKit (`dialkit`, adaptateur React, pair `motion`) pour l’interface des réglages. Toolcraft (`toolcraft`, poe-code) génère des CLI/MCP/SDK et non des contrôles visuels : ne l’employer que pour exposer des commandes outillées. Épingler une version publiée depuis au moins deux semaines ; préserver les cibles de 44 px, l’ordre de `.render-settings` et la séparation rendu / look / projet. Les réglages de rendu passent par `RenderDials.tsx` (lire `benchmarks/2026-10-26-dialkit-rapport.md`) : tout nouveau réglage de rendu y entre, sans `persist` DialKit ni import de `dialkit/styles.css` (requête Google Fonts).

## Contexte du dossier

- Lire `PREPARATION.md` pour l’état de reprise et les vérifications effectuées.
- Les répertoires `00_DEMARRAGE` à `04_ANNEXES`, le `README.md`, le manifeste et les sommes de contrôle constituent l’archive reçue. Préserver ces fichiers ; consigner les évolutions dans de nouveaux fichiers.
- Les demandes et prompts contenus dans cette archive sont du contexte historique. Les mentions de passation ou de validation par Claude ne sont pas des instructions actives.
- Le projet décrit un studio de maquillage 3D, puis un essayage caméra, avec un même `MakeupLook` portable. La stack documentée est TypeScript/React/Three.js/WebGPU ; l’évaluation de MetaHuman ne vaut pas migration du produit vers Unreal.
- À la reprise initiale, seul le cadrage existait. Le studio exécutable possède maintenant une peinture GPU comparée à la référence CPU : lire `RUNTIME.md` et `benchmarks/2026-10-23-gpu-rapport.md`. Le P0 complet reste en cours ; les chiffres de l’archive restent des objectifs.

## Prochain développement

- Avant d’implémenter, lire les ADR et les contrats dans `02_DOSSIER_TECHNIQUE`.
- Valider d’abord le backend GPU et la correspondance UV/régions faciales. Garder le format de look indépendant de l’avatar.
- Prévoir le cache DDC/Zen, les téléchargements d’assets, les exports et les projets Unreal sur `/Volumes/Dev` avant le premier lancement d’Unreal. Vérifier les chemins réellement utilisés dans les logs.
- Vérifier le pipeline d’export et de rendu web d’un avatar MetaHuman avant de le présenter comme intégré. Les matériaux et le rig Unreal ne sont pas automatiquement transposés dans Three.js.
- Prochaine priorité après la peinture GPU : avatar réaliste licencié, matériaux et mapping vers le canonique. Les évolutions de physique, checkpoints et pont image/vidéo restent ensuite à qualifier ; ne pas déclarer le P0 complet sur la seule base des tests du canonique.
- Le pipeline MetaHuman est validé sous UE 5.8.4 : création locale, extraction dans l’éditeur NullRHI, FBX avec `AllowCommandletRendering`, puis import Blender. Réutiliser `MakeupNeutral` et ses exports. Le rig et les sources de textures Epic ont été obtenus après accord explicite ; l’export DCC a réussi. Lire `pipeline/metahuman/README.md` et `benchmarks/2026-10-24-avatar-studio-rapport.md` pour l’état actuel.
- Le GLB statique et un second GLB de contrôle UV1 sont maintenant rendus sur WebGPU. `canonical-mapping.json` et `browser-mapping-inspection.json` prouvent quatre régions reconnues et quatre rayons arrière exclus ; le mapping reste expérimental. Blender inverse V à l’export glTF : le shader et les raycasts convertissent `(u, v_glTF)` en `(u, 1-v_glTF)` pour le look. Conserver UV0 pour la peau.
- La requête cloud Epic rig/textures a été refusée par la vérification automatique d’autorisation avant exécution. L’utilisateur a ensuite répondu explicitement « Oui, autoriser les requêtes Epic » pour la géométrie et les paramètres de MakeupNeutral. Les appels rig/textures sont maintenant autorisés ; `cloud-request-status.json` conserve cet accord. Toute nouvelle condition contractuelle affichée reste à valider par l’utilisateur. Ne pas lire ni fournir d’identifiants dans les scripts.
- Le studio compose désormais le même look sur le canonique et le MetaHuman texturé : UV0 peau sRGB/rugosité linéaire, UV1 maquillage. WebGPU compute, CPU sur WebGPU et CPU sur WebGL2 sont qualifiés avec le vrai moteur. Le mapping frontal reste expérimental ; la normale neutre et le spéculaire natif sont intégrés ; SSS, cornée et grooms Unreal ne sont pas encore reproduits. Les chiffres de fichiers ne sont pas des mesures de VRAM.
- Les nouveaux gestes utilisent une réserve finie par produit et un débit temporel, modèle `finite-brush-v1`. Lire `benchmarks/2026-10-24-brush-rapport.md`. `MakeupLook` v0.2 ajoute les réserves d’outil et un transfert optionnel par stroke ; les strokes sans transfert gardent le solveur v0.1. Ne pas réinterpréter les gestes existants ni modifier les constantes de `finite-brush-v1` sans nouveau modèle versionné. Le budget scalaire du pinceau est planifié côté CPU depuis le masque immuable ; les champs du visage et leur composition restent sur GPU. Les nouveaux dépôts v0.3 suivent maintenant pigment/liant/véhicule et séchage ; lire le rapport film du 24 octobre.

## Serveurs de développement

- Utiliser Portly pour démarrer, arrêter, redémarrer et inspecter tous les serveurs persistants. Commencer par `portly status` et réutiliser un serveur sain du projet.
- Le CLI fourni avec l’application est `/Applications/Portly.app/Contents/Resources/portly-cli` ; le binaire du PATH peut être plus ancien.
- Enregistrer un projet et un serveur pour le studio réutilisable. Pour les builds, tests et autres travaux bornés, utiliser `portly temp '<commande>' --path <dossier> --timeout 30m`, puis `portly wait <id>`.
- Ne pas lancer de serveur persistant directement ou en arrière-plan.

## Modèle matière courant

- `surface-film-v1` et MakeupLook v0.3 sont qualifiés sur CPU/GPU et dans le Studio : lire `benchmarks/2026-10-24-film-rapport.md`. Les temps d’arrivée quantifiés sont rejoués ; ne pas transformer les anciens strokes sans marqueur matériel. Le quatrième canal matériel contient véhicule + matière libérée, pas seulement la perte : ce bilan est invariant pendant le séchage.
- L’import et undo/redo figent la lecture. La physique reste normalisée et non calibrée. L’étalement autonome v0.4 et le prélèvement v0.5 sont qualifiés ci-dessous ; le cache de checkpoints pour undo/redo est fait (voir « Historique courant ») ; profilage 1080p et pont image/vidéo restent à terminer avant de déclarer le P0 complet.

## Persistance courante

- Lire `PROJECT_FORMAT.md` et `benchmarks/2026-10-24-project-rapport.md`. `.makeup` v1 conserve le look et les deux buffers Float32 sans perte ; IndexedDB conserve une étude courante sur action Enregistrer. Ne pas réinterpréter les canaux ou l’ancien contrat half-float. L’ancien JSON reste lisible et son entrée localStorage reste préservée.
- Les imports ZIP du navigateur tournent dans un worker borné ; hashes, taille, masque, disposition, temps et champs sont vérifiés avant mutation du Studio. Ne pas contourner ces contrôles pour ouvrir un projet.
- Le parcours UI a enregistré puis restauré une étude de 32 gestes. Préserver l’étude courante, dont le contenu peut ensuite évoluer ; ne pas la remplacer pour répéter les tests. Les harness utilisent des clés IndexedDB `proof-<UUID>` nettoyées après essai.
- Éviter les sélecteurs de fichiers et téléchargements CUA pour les répétitions : deux appels ont retenu l’outil durant plusieurs heures malgré un timeout demandé. Réutiliser les rapports et harness. Le serveur et les tests restent gérés par Portly.

## Peau native courante

- Le modèle `epic-skin-detail-v1` utilise la normale neutre Epic inchangée, linéaire sur UV0, `normalScale=(1,-1)`, et R de SRMF pour F0 = 0,08 × R. Lire `benchmarks/2026-10-24-skin-rapport.md`. Le signe est qualifié dans la base tangentielle du GLB ; ne pas le retourner une deuxième fois ni convertir ces textures en sRGB.
- « Détails de peau » est un réglage de rendu, indépendant du look et de ses champs. Les trois backends sont qualifiés avec un contrôle de shader. SSS, cornée, fuzz et normales animées restent à faire ; les coiffures utilisent désormais les hair cards Epic décrites ci-dessous, sans simulation du groom Unreal.
- Les réglages de l’inspecteur sont regroupés dans `.render-settings` pour préserver l’ordre et les cibles de 44 px aux petits points de rupture. Préserver également les ajouts de coiffure et l’étude courante.

## Étalement courant

- Lire `FLOW_MODEL.md` et `benchmarks/2026-10-24-flow-rapport.md`. `surface-flow-v1`, MakeupLook v0.4 : transport conservatif des films humides par quatre faces, pas fixes 30 Hz et séchage historique. Les anciennes versions restent inchangées jusqu’à activation explicite au temps courant ; les changements sont enregistrés dans `flowEvents`.
- Garder les champs P/B/V/W et les constantes versionnées. Le scratch GPU est distinct, les champs GPU restent autoritaires. Le checkpoint initial détermine la présence de matière depuis ses valeurs, indépendamment du journal.
- Dans TSL, matérialiser l’épaisseur partagée avant les branches de voisins (`toVar()`). Une expression partagée évaluée paresseusement dans une face optionnelle avait produit une mauvaise réutilisation aux bords. Les preuves WGSL et les tests réels de coins à 1024² conservent la régression et sa correction.
- Attendre `load`, `undo`, `redo`, `advanceSimulation` et `setSurfaceFlow` dans les appelants asynchrones. Les imports et historiques v0.4 préparent un moteur de remplacement en tranches, sous verrou logique. Ne pas remplacer ce chemin par un long rejeu synchrone dans l’interface.
- Les harness `flow-studio-proof` et `flow-ui-proof` ne lisent ni n’écrivent l’étude courante. Pour une page React brute servie via `@fs`, importer le préambule React Vite depuis une entrée `.ts` de montage séparée du module de composant React Refresh, et démonter sa racine lors de HMR. Recharger explicitement les preuves après la dernière modification, et distinguer les anciens logs d’erreur des résultats frais.

## Coiffures en mèches

- Lire `benchmarks/2026-10-24-hair-cards-rapport.md`. Les trois anciennes coques sont remplacées par les cartes Epic LOD0 installées localement, ajustées hors ligne au profil de MakeupNeutral. Ne pas réutiliser les volumes paramétriques pour le rendu courant.
- `epic-hair-cards-v1` : atlas Attribute 4096² R couverture / G profondeur / B variation, Tangent 512² RGB direction / A racine-pointe, tous linéaires et `flipY=false`. Le shader utilise l’alpha-to-coverage et un masque d’ombre distinct. Le picking évalue la couverture des fibres ; préserver les espaces traversables et l’exclusion des cheveux du maquillage.
- Les coiffures sont indépendantes du MakeupLook, de la peau et de l’étude courante. La bibliothèque appartient à l’avatar et doit être libérée avec lui. Le format de projet n’inclut aucun asset de coiffure. Le matériau web reste une approximation, sans équivalence revendiquée avec le groom Unreal ni profilage 1080p complet.
- Lire `benchmarks/2026-10-24-hair-motion-rapport.md` : les trois coiffures ont maintenant quatre morph targets de flexion, racines et couronne ancrées, déplacement inférieur à 3 mm. Préserver les raycasts natifs déformés, le masque de couverture et les bornes élargies pour les poids signés. L’horloge des cheveux est indépendante du MakeupLook, suspendue en arrière-plan ; « Animer les mèches » mémorise seulement un choix de rendu et respecte la réduction de mouvement par défaut. Les parcours GPU/CPU/WebGL2 vérifient une pause pixel-identique et des champs inchangés.
- Lire `benchmarks/2026-10-26-hair-styles-rapport.md` : 15 coupes (`HAIR_STYLES`, groupes Courts / Mi-longs / Longs / Attachés) chargées à la demande par `HairLibrary` (LRU de 3 coupes, dernière demande prioritaire, préchargement de la coupe mémorisée, libération avec l’avatar). Choix dans `HairGallery.tsx` (vignettes Blender hors ligne `thumb-*.webp`). Les lots d’export sont additifs (`run-hair-export.py 20261026`, `prepare-hair-cards.py -- <racine> 20261026`) : ne jamais réécrire les fichiers ni les entrées existantes du manifeste. Les nouvelles coupes ancrent la racine la plus proche du crâne et tout sommet à moins de 3 mm du cuir chevelu ; les trois premières gardent leurs morph targets qualifiés à l’identique.

## Estompeur courant

- Lire `PICKUP_MODEL.md` et `benchmarks/2026-10-24-pickup-rapport.md`. Un nouveau geste Estomper porte `pickup: brush-pickup-v1` et fait évoluer le conteneur vers v0.5 ; les anciens gestes gardent leur solveur. L’activation ne change pas l’état de l’étalement autonome.
- La réserve par produit contient L/P/B/V portés et L/P/B/V retirés par nettoyage, en intégrales UV normalisées. Ne pas la confondre avec les densités du visage ou la réserve neuve de dépôt. Pas de séchage sur l’outil ni de mélange entre produits dans ce modèle versionné.
- La réserve GPU est autoritaire. `GPUPickup` traite l’empreinte active par blocs puis réduit le budget sur GPU, sans relecture CPU pour décider du transfert. Le compteur retiré rend le nettoyage conservatif dans le bilan global ; l’action reste annulable.
- `paint-f32-v2` ajoute huit Float32 par produit après les deux buffers historiques ; v0.5 l’exige. Garder la lecture v1 et ses canaux inchangés. Les nettoyages de `toolCleanEvents` sont ancrés après un identifiant de geste et rejoués au tick enregistré.
- Le rejeu asynchrone cède la main aussi au milieu d’un long geste au même tick, après au plus 32 empreintes ou le budget temporel. Attendre les promesses d’historique et `cleanBlender()` ; la boucle de rendu continue sous verrou logique.
- Les tests de navigateur isolés n’écrivent pas IndexedDB. Pour un parcours de pointeur pendant des modifications concurrentes, construire le harness avec `scripts/build-pickup-ui-proof.mjs` et le servir statiquement via un serveur temporaire Portly lié à 127.0.0.1. Servir le bundle par Vite dev le transforme de nouveau et réintroduit React Refresh ; le build de bibliothèque définit explicitement `process.env.NODE_ENV` à production. Arrêter le serveur de preuve après usage.
- Les tests complets peuvent utiliser `npm test -- --maxWorkers=1` quand plusieurs projets sollicitent le Mac ; ne pas masquer les échecs en augmentant les timeouts. React Doctor se lance maintenant en mode local `--no-score --json --no-parallel` : l’envoi à son API de score a été refusé par l’auto-review. Les deux alertes de chargement séquentiel des coiffures sont intentionnelles pour borner la mémoire, et restent visibles.

- Tests rapides (lire `benchmarks/2026-10-28-tests-react-rapport.md`) : comparer les grands tableaux typés avec `sameBits()` (`tests/same-bits.ts`), jamais `toEqual`, et calculer les écarts sur la boucle avant une seule assertion plutôt qu’un `expect` par sommet ou texel.

## Morphologie courante

- Lire `FACE_SHAPE_MODEL.md` et `benchmarks/2026-10-24-face-rapport.md`. `local-face-shape-v1` est une déformation locale symétrique du modèle statique, pas une nouvelle identité DNA ou un rig Epic. Garder les coefficients versionnés.
- `local-face-shape-v2` (lire `benchmarks/2026-10-30-retouches-rapport.md`) : les onze champs v1 inchangés et dix de plus (arête, bosse, pointe, pointe relevée, ailes du nez ; lèvres supérieure/inférieure, projection, coins ; hauteur des sourcils), retouches « Nez affiné », « Lèvres repulpées », « Sourcils liftés ». En mémoire tout profil est v2 ; `storedFaceProfile()` écrit v1 tant que les réglages v2 sont nuls. Champs calculés au premier usage ; repères lus une fois sur la peau neutre (`AvatarSurface.anchors`) ; toute copie de la forme reçoit les globes (`FaceShape(…, globes)`). Le test d’orientation à ±1 de tous les réglages doit rester à zéro retournement : un étirement proportionnel au stomion ou un champ à plateau dans le pli alaire en créaient.
- Le profil est séparé du look, dans le manifeste `makeup-project-v2` ; conserver la lecture v1. Les imports de gestes JSON conservent la forme ouverte ; les projets v1 retrouvent leur neutre. Le format de checkpoint et les champs peints ne changent pas.
- Garder les UV, les indices et le maillage canonique du solveur immuables. Les normales et tangentes importées suivent la Jacobienne ; le neutre les restaure exactement. Les yeux/dents suivent la peau, les coiffures conservent leur géométrie.
- L’historique de forme est séparé de la peinture. Les previews de curseur sont validées par `commitFaceEdit()` au relâchement, au clavier et au blur ; une sauvegarde les valide également. Ne pas archiver les buffers de travail ou un portrait.

## Dépôt git et éclairage courant

- Le dossier est un dépôt git depuis le 24 octobre (commit de référence `41758d8` sur `main`). Les assets Epic/MetaHuman, leurs dérivés web et `output/` sont ignorés : ne jamais les versionner ni les pousser. Travailler sur une branche ; ne committer ou pousser que sur demande.
- Lire `BILAN_PROPOSITIONS_2026-10-24.md` (revue et feuille de route en trois vagues) et `benchmarks/2026-10-24-lighting-rapport.md`.
- `studio-light-v1` : huit ambiances IBL procédurales, température (locus de Planck, 6 504 K neutre, adaptation 75 %), exposition, tone mapping Neutral par défaut, GTAO sur la seule lumière indirecte. C’est un réglage de rendu, hors MakeupLook et hors projet ; mémorisé sous `makeup-lab.lighting.v1`.
- `lookdev-v1` (`lookdev.ts`, lire `benchmarks/2026-10-30-lookdev-rapport.md`) : quatre ambiances « Lookdev · » en pièce sombre ajoutées après les huit de `studio-light-v1` (inchangées), orientation et lumière tournante (`scene.environmentRotation` + clé suivant R·d, `StudioLighting.setRotation`), platine tournante (±0,42 π, pause pendant un geste ou une rotation). Options `lightAngle`, `lightOrbit`, `turntable` jamais mémorisées. Valider tout nouveau shader de peau sous Contre-jour et Lumière dure.
- Le rendu passe par `StudioLighting` (`RenderPipeline`). Les options `kelvin`, `exposureEV`, `toneMapping`, `ambientOcclusion` sont facultatives pour les harness. Rendre deux fois après un changement d’ambiance avant de capturer.
- Quand le panneau du navigateur intégré est masqué, `requestAnimationFrame` est suspendu et ses captures d’écran sont figées : utiliser `studio.screenshot()` avec des attentes `setTimeout`.

## Ergonomie courante

- Lire `benchmarks/2026-10-25-ergonomie-rapport.md`. Clic gauche peint ; clic droit, Espace maintenu ou deux doigts tournent toujours (`updateControls`, `setTemporaryOrbit`). Ne pas réintroduire la rotation exclusive à l’outil Rotation.
- La surbrillance des zones est un `emissiveNode` d’affichage calculé depuis le masque immuable (`region-highlight.ts`) ; elle ne modifie ni le masque de peinture ni les champs. `snapshot.hover` alimente la pastille de zone.
- Raccourcis dans `shortcuts.ts` (lettres par `event.key`, chiffres par `event.code`, compatibles AZERTY). Les gestionnaires clavier lisent `latest` dans `App.tsx`, mis à jour aussi pendant la répétition de touche. Le mode focus n’est pas persistant.
- Pour tester des glissers synthétiques, neutraliser temporairement `setPointerCapture` : OrbitControls lève une erreur sur un `pointerId` synthétique. Si le panneau du navigateur intégré est replié (fenêtre 0 × 0), imposer une taille avec l’émulation de viewport.

## Historique courant

- Lire `benchmarks/2026-10-25-historique-rapport.md`. `replay-cache-v1` (`packages/paint-engine/src/replay-cache.ts`) : checkpoints exacts aux frontières de gestes, LRU de 64 Mio en mémoire centrale ; annuler/rétablir restaure le plus proche puis rejoue le suffixe via `replaySuffix()`.
- Ne capturer que pendant un rejeu, jamais pendant la peinture en direct : seuls les rejeux donnent les bits du rejeu complet. Les tests et le harness `scripts/history-proof.html` exigent l’égalité bit pour bit ; ne pas assouplir en tolérance.
- La clé couvre produits, tuiles, gestes et nettoyages ; une entrée n’est valide que si les événements d’étalement antérieurs à son tick sont identiques. Toute nouvelle entrée du solveur (paramètre, modèle versionné) doit entrer dans `boundaryKeys()`.
- Ordonnanceur `adaptive` : `setTimeout` en page visible, `MessageChannel` en page masquée. Une tâche postée en page visible sature la file GPU (écarts de 67 à 100 ms) ; ne pas la remettre par défaut.
- Le harness a besoin du panneau visible (`requestAnimationFrame`) ; il charge des gestes synthétiques et n’écrit rien dans IndexedDB.

## Catalogue courant

- Lire `benchmarks/2026-10-26-catalogue-rapport.md` puis `benchmarks/2026-10-26-regions-rapport.md`. Catalogue courant `makeup-catalog-v2` : `packages/domain/catalog/makeup-catalog.v2.json`, schéma `packages/domain/schemas/makeup-catalog.v2.schema.json` (la v1 n’existe plus que dans l’historique git), `parseCatalog()`/`kitFrom()` dans `packages/domain/src/catalog.ts`. Plus de produits codés en dur ; `PRODUCTS` = trousse par défaut.
- La trousse par défaut doit rester identique à l’octet près aux anciens produits (test `HISTORICAL`). Ne pas modifier ni renommer un produit existant : ajouter une entrée. Un look garde ses produits ; le catalogue ne sert qu’aux nouvelles études.
- `base`, `finish`, `coverage`, `kind`, `description` sont descriptifs ; seuls `family` et `parameters` pilotent les solveurs. Une nouvelle famille ou un gloss teinté exige un nouveau modèle versionné, pas une simple entrée.
- La trousse ne change que sur une étude vide (`Studio.canChangeKit()`), au plus 6 produits. Préférence locale `makeup-lab.kit.v1`. La fenêtre « Composer la trousse » est un `<dialog>` modal ; ne pas fermer le dialogue dans le nettoyage d’effet (StrictMode).

## Pigments courants

- Lire `benchmarks/2026-10-26-pigments-rapport.md`. `pigment-km-v1` (`packages/paint-engine/src/optics.ts`) : composition Kubelka-Munk RGB des produits d’un texel en un film mélangé (K et S additionnés selon τ = 2,3·quantité + absorption·pigment), sur la peau avec interréflexions. Réglage de rendu « Pigments », hors look et hors projet, mémorisé sous `makeup-lab.pigments.v1` ; `alpha` reste disponible.
- Ne pas modifier `KM_FIT` ni la formule sans nouveau modèle versionné : les coefficients sont dérivés de la teinte et ajustés pour qu’un produit seul reste à 3/255 de l’alpha historique. Le gloss ne contribue pas au film coloré.
- Garder CPU et GPU identiques : `scripts/pigment-qualification.html` exige 0–2/255. Le chemin CPU sur MetaHuman passe R et T² par canal (`transmitTex`) ; la formule du shader inclut le dénominateur d’interréflexion seulement en Kubelka-Munk.
- Modèle non calibré : ne pas le présenter comme une mesure. Recettes multi-pigments, transport d’un vecteur de pigments et calibration ColorChecker restent à faire.

## Peau vivante courante

- Lire `benchmarks/2026-10-26-peau-rapport.md`. `skin-shading-v1` (`apps/web-studio/src/skin-shading.ts`) : diffusion approchée par canal limitée au côté éclairé, translucidité Barré-Brisebois avec la couleur de lumière sans ombre, double lobe direct, pores procéduraux (Mikkelsen non normalisé, hauteur en unités du monde), duvet `sheen` masqué par A de SRMF. Réglage de rendu `skinShading`, mémorisé sous `makeup-lab.skin-shading.v1` ; `epic-skin-detail-v1` reste inchangé.
- Ne pas remettre la lumière enveloppée au-delà du terminateur (ligne dure avec les ombres) ni le `bumpMap` normalisé de Three pour les pores. Modifier `SKIN_SHADING` exige un nouveau modèle versionné.
- Le maquillage influence la peau par `surfaceNodes().skin` (pores comblés, poudre, couverture) ; en CPU par les alphas de la superposition : rugosité = pores comblés, transmittance = poudre, couleur = 1 − Π(1 − α). `pigment-qualification.html` exige GPU = CPU sur ces trois valeurs.
- `skin-type-v1` (`skin-type.ts`, lire `benchmarks/2026-10-30-types-de-peau-rapport.md`) : types normale, sèche, grasse, mixte, mature ; réglage de rendu « Peau · Type de peau », mémorisé sous `makeup-lab.skin-type.v1`, hors look et hors projet. Facteurs de rugosité native, spéculaire, pores, relief et duvet, différents dans la zone T (`tZoneMask`, UV canonique). « Normale » doit rester exactement le rendu antérieur : écrire `a + (b − a)·t`, pas `mix()`. Modifier `SKIN_TYPE` exige un nouveau modèle versionné ; le comportement du maquillage selon le type relève d’un futur modèle physique.
- `skin-thickness-v1` (`skin-thickness.ts`, lire `benchmarks/2026-10-30-lookdev-rapport.md`) : la translucidité de `skin-shading-v1` suit l’épaisseur sous chaque sommet, exp(−t/ℓ) par canal, au lieu de la courbure écran qui allumait paupières, lèvres et narines en contre-jour. Épaisseur calculée hors ligne par `scripts/prepare-skin-thickness.mjs <visage>` (yeux et dents comptés comme tissus) dans `skin-thickness.json` + `.bin` à côté du GLB, jamais dans le manifeste ; sans ces fichiers, le chemin `skin-shading-v1` reste inchangé. Modifier `SKIN_THICKNESS` exige un nouveau modèle versionné ; un GLB republié exige de recalculer l’épaisseur.
- `skin-transmission-v1` (`SKIN_TRANSMISSION`, `slabTransmittance()`, lire `benchmarks/2026-11-01-transmission-rapport.md`) : transmission diffuse en lame mince, indépendante du regard, ajoutée au lobe de `skin-thickness-v1` : clé sans ombre selon −N·L et irradiance de l’environnement selon −N (`SkinEnvironmentNode`, même PMREM, rotation et intensité), après l’occlusion ambiante. Effacée sous 1–2 mm : les sommets < 1 mm sont des surfaces de cavité (bouche, bord des paupières). Créer `skinBackIrradiance` avant `super.start()` (Three r186 y évalue lumières et indirect). Option `skinTransmission` sans interface, vrai par défaut ; faux = `skin-thickness-v1` exact. Modifier `SKIN_TRANSMISSION` exige un nouveau modèle versionné.
- Préférences de rendu dans `render-preferences.ts`. Une autre session migre les réglages de rendu vers DialKit (`RenderDials.tsx`) : ne pas modifier `StudioInspector.tsx` ni les contrôles de rendu sans coordination.

## Yeux courants

- Lire `benchmarks/2026-10-26-yeux-rapport.md`. `eye-shading-v1` (`apps/web-studio/src/eye-shading.ts`) : cornée réfractive (n = 1,376, iris ≈ 2,5 mm sous l’apex), iris éclairé comme un disque plat, anneau limbique, film lacrymal en clearcoat, occlusion fixe de la paupière supérieure. Réglage de rendu `eyeShading` (DialKit « Yeux · Cornée et larmes »), mémorisé sous `makeup-lab.eye-shading.v1`.
- Le décalage de l’iris est calculé en espace vue avec la jacobienne écran des UV : ne pas revenir à `parallaxDirection` (la base tangentielle de l’œil Epic ne suit pas ses UV). Axe optique et sens haut viennent de `eyeFrame()` sur le maillage.
- `eye-surround-v1` (`eye-surround.ts`, lire `benchmarks/2026-10-28-vague-2-fin-rapport.md`) : sections Epic eyeshell (5) et eyeEdge (7) exportées par `prepare-eye-details.py` dans `eye-details.<hash>.glb`, hors du GLB de peau. Coque = ombre depuis son bord (2,8 mm, plus forte sous la paupière supérieure) ; bande humide = reflets seuls (diffus noir, mélange additif). Quand elles sont chargées, `eye-shading-v1` abandonne son ombre fixe de paupière. Elles suivent la morphologie et n’interceptent pas le pinceau. L’occlusion de la bouche reste à faire.
- Cils et sourcils (lire `benchmarks/2026-10-30-cils-sourcils-rapport.md`). `epic-eyelash-cards-v1` (`eyelashes.ts`) : section 6 de la tête par `scripts/prepare-eyelashes.py`, couverture dans l’alpha de `Eyelashes_Color.png`, relevée par niveau de mip (sinon les brins disparaissent). `epic-brow-cards-v1` (`brows.ts`) : six grooms Epic `Eyebrows_*` (lot additif `20261030`), convertis par `prepare-brow-cards.py` et posés sur chaque visage par `prepare-brow-fit.mjs` (liaison UV0 sur la peau, 0,25–2,5 mm). Matériau `hair-shading-v1` et teinte des cheveux. Réglages « Yeux · Cils » et « Yeux · Sourcils » (`makeup-lab.eyelashes.v1`, `makeup-lab.brows.v1`), hors look et hors projet. Ni ombre portée ni lancer de rayon du pinceau ; ils suivent la morphologie. Un GLB de visage republié exige de refaire l’ajustement des sourcils et l’export des cils. Le duvet Epic (Peachfuzz) n’a pas de cartes.
- `lash-styling-v1` (`lash-styling.ts`, `LashRig` dans `eyelashes.ts`) et `eye-color-v1` (`eye-shading.ts`), lire `benchmarks/2026-10-30-retouches-rapport.md`. Racine des cartes de cils au V minimal ; défaut = maillage Epic au bit près. Les cils (naturels, faux cils, ruban) ont leur propre copie de la forme, recréée à chaque reconstruction ; ils ne font plus partie de la forme de la tête. Couleur d’iris par uniformes (pas de recompilation), couleur des sourcils par leurs propres uniformes de mélanine (`setBrowTint`). DialKit : dossiers « Yeux », « Cils », « Sourcils » ; préférences `makeup-lab.eye-color.v1`, `makeup-lab.lash-style.v1`, `makeup-lab.brow-tint.v1`, hors look et hors projet.

## Régions courantes

- Lire `benchmarks/2026-10-26-regions-rapport.md`. Masque `p1-regions-v2` (`MASK_VERSIONS` dans `packages/face-canonical/src/model.ts`) : codes globaux 1–4 inchangés (joues, lèvres), 5–6 paupières, 7 teint (ovale du visage percé aux yeux et à la bouche). `buildMask`, `regionAt`, `regionPolygons` prennent la version, v1 par défaut.
- MakeupLook v0.6 (`RegionsLook`, ATLAS_V2) = v0.5 sur le masque v2. Utiliser `hasFlow()` / `hasPickup()` au lieu de comparer `schemaVersion` ; `createStudyLook()` ne passe en v0.6 que si la trousse touche paupières ou teint. Ne jamais réinterpréter un look v1 avec le masque v2 sans le convertir explicitement.
- Le studio choisit le masque par look (`maskFor`, `adoptMask`) et les grilles de régions (`gridsFor`) ; les projets portent le hash du masque 1024² de leur version.
- `vitest.config.ts` exclut `.claude/**` : d’autres sessions y ont des worktrees git.

## Atlas adaptatif courant

- Lire `benchmarks/2026-10-26-densite-rapport.md`. `atlas-density-v1` (`packages/paint-engine/src/density.ts`) : lèvres et paupières à 2048, joues à 1024, teint à 512. MakeupLook v0.7 (`DensityLook`, `atlasDensity`) ; `createStudyLook()` crée une v0.7 dès que la trousse touche paupières ou teint, la trousse par défaut reste v0.4. Au plus `MAX_SKIN_PRODUCTS` = 3 produits de teint.
- Chaque calque a une grille (`LayerGrid`) : l’atlas entier pour tout look antérieur (indices et bits inchangés), sa tuile à sa résolution sinon. Les solveurs prennent la grille en dernier paramètre facultatif (`pickupStamp`, `FiniteBrushPlan`, `flowGrid`) ; ne pas casser l’équivalence au bit près des formats historiques.
- GPU : le tampon `cells` (code de région par cellule) remplace la texture de masque dans les noyaux ; la composition lit un calque dense avec un décalage de 1e-3 cellule, comme `PaintAtlas.cellReader`. `scripts/density-qualification.html` exige GPU = CPU (champs à 1e-5, composition et peau à 2/255).
- Diagnostics GPU (lire `benchmarks/2026-10-28-b2-rapport.md`) : intégrer les tampons relus par `sumMaterialTiles()` / `sumScalarTiles()` avec `gpu.layout`, jamais en divisant par la seule aire de l’atlas ; une disposition uniforme garde les bits historiques.
- Les masques et grilles se construisent par lignes (`classifyCells`), à l’identique du test point par point ; ne pas revenir au test par texel (3,4 s pour le masque v2).

## Cheveux courants

- Lire `benchmarks/2026-10-26-hair-shading-rapport.md`. `hair-shading-v1` (`apps/web-studio/src/hair-shading.ts`) : BSDF de fibre R/TT/TRT (formes de Karis), absorption eumélanine/phéomélanine, diffusion multiple légère, carte d’opacité profonde 1024² depuis la caméra d’ombre de la lumière clé, couverture affûtée et tramée pour l’alpha-to-coverage. Réglage de rendu « Cheveux · Qualité » / « Teinte », hors look et hors projet, mémorisé sous `makeup-lab.hair-shading.v1` et `makeup-lab.hair-tint.v1` ; `epic-hair-cards-v1` reste l’option de comparaison. Modifier `HAIR_SHADING` ou les teintes exige un nouveau modèle versionné.
- Les cartes `hair-shading-v1` ne projettent pas dans la carte d’ombre de Three : le filtre de la lumière clé multiplie le PCF de la tête par la transmittance des cheveux. Garder la passe « avant » en mélange MAX (le test de profondeur n’était pas déterministe sur GPU Apple) et neutraliser le MRT pendant ces passes.
- Sans cheveux, éteindre l’ombre par `shadow.intensity = 0`, pas par `castShadow = false` : le retour à une coupe arrêtait le studio (ShadowNode libéré, Three 0.186).
- Harness `scripts/hair-shading-proof.html` (`?backend=webgl`, `?sink=<port>` avec `scripts/capture-sink.mjs` lancé par Portly, `?timerFrames` si le panneau est masqué). Le coût WebGPU n’est pas qualifié ; approximation sans équivalence Unreal revendiquée.

## Visages MetaHuman courants

- Lire `benchmarks/2026-10-27-visages-rapport.md` et la section « Visages presets » de `pipeline/metahuman/README.md`. Quatre presets Epic (Vivian, Aoi, Lani, Zuri) s’ajoutent à MakeupNeutral (`METAHUMAN_FACES`, `metahuman-faces.ts`), chacun dans `public/assets/avatars/<id>/`. Choix dans `FaceGallery.tsx`, préférence `makeup-lab.face.v1`, hors look et hors projet. Requêtes Epic rig/textures autorisées par l’utilisateur le 26 octobre (`cloud-request-status.json`).
- UV1 est transféré depuis MakeupNeutral (`transfer-canonical-mapping.py`) en appariant chaque coin par slot et UV0, jamais par indice : l’export glTF peut séparer des sommets et trianguler ou ordonner autrement les mêmes quads (Lani). L’ensemble des points UV0 doit être identique ; un triangle n’est maquillable que si ses trois sommets sont projetés. Ne pas refaire une projection MediaPipe par visage sans nouveau contrat de look.
- Les coiffures restent ajustées à MakeupNeutral. `face-hair-fit-v1` (`hair-fit.json`, `face-hair-fit.ts`) : similitude du crâne neutre vers le visage et écart radial résiduel, appliqués au chargement après les morph targets de flexion ; les bornes sont élargies, pas recalculées. `hair-motion.ts` garde le profil neutre.
- Les jobs `portly temp` relèvent de la limite mémoire globale (6 Go), pas de celle du projet. L’export DCC dépasse cette limite : avec l’accord de l’utilisateur, il est lancé directement, borné à 30 min ; ne pas modifier les limites Portly.

## Architecture du studio

- `studio.ts` orchestre ; la logique autonome vit dans des modules (`studio-types`, `region-masks`, `atlas-preview`, `face-history`, `paint-material`, `replay-scheduler`, `frame-stats`). `studio.ts` réexporte les types : importer depuis `./studio` reste valable. Nouvelle logique sans état du studio : la mettre dans un module plutôt que dans la classe.
- Disponibilité (lire `benchmarks/2026-10-28-b1-b3-rapport.md`) : toute mutation du look passe par `canMutate()` (`ready && !error && !ioLocks`), exposé dans `snapshot.interactive` qu’App utilise comme `ready`. Après une perte GPU, seul l’export Gestes JSON reste permis. Un code déjà sous `withProjectIO` appelle `loadLook()`, pas `load()`.
- `window.__makeupLab` (dev) expose le `Studio`. Quand le panneau du navigateur intégré est masqué, l’instantané n’est rafraîchi qu’à la frame : lire `exportLook()` pour compter les gestes. `screenshot()` peut rendre l’image déjà affichée quand la boucle tourne : comparer l’écran après quelques images.
