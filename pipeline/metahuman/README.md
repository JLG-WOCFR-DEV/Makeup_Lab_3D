# Essai MetaHuman — état du 24 octobre 2026

Le Launcher Epic officiel est installé dans `/Volumes/Dev/Unreal/Launcher/Epic Games Launcher.app`. Il a été mis à jour de 20.3.3 vers 20.3.6. Les deux versions ont passé la vérification de signature ; Gatekeeper accepte la version courante comme Developer ID notarié. Les relevés sont `launcher-installation.json` et `launcher-current-state.json`.

Unreal Engine **5.8.4** est installé après l’intervention de l’utilisateur dans le Launcher. Le manifeste final indique une installation complète avec `metahuman_content` et une taille annoncée de 61 529 168 259 octets. L’API est qualifiée, le personnage local `MakeupNeutral` est sauvegardé et sa tête est exportée en FBX puis importée dans Blender. Le pipeline final a été rejoué avec succès. Après l’accord explicite de l’utilisateur, le rig JOINTS_ONLY et les sources de textures 2K ont été obtenus depuis Epic. L’export DCC sans maquillage a réussi (31 fichiers). Aucun accord contractuel Unreal/MetaHuman n’a été accepté par l’agent. Le studio web affiche maintenant la peau et compose le même look sur UV1.

## Stockage déjà préparé

`scripts/setup-epic-storage.py --apply` a créé les répertoires externes et les liens détaillés dans `storage-state.json`. Ce script refuse les chemins contenant des données existantes incompatibles ; il ne les déplace pas.

| Données | Destination effective ou prévue |
| --- | --- |
| Launcher | `/Volumes/Dev/Unreal/Launcher/` — installé |
| Données utilisateur Epic | `/Volumes/Dev/Unreal/UserData/Epic/` — lien actif depuis Application Support |
| Cache Launcher standard | `/Volumes/Dev/Caches/EpicGamesLauncher/` — lien actif |
| DDC par défaut | `/Volumes/Dev/Caches/UnrealEngine/DDC/` — lien actif |
| Zen par défaut | `/Volumes/Dev/Caches/UnrealEngine/ZenData/` — lien actif |
| Moteur et staging | `/Volumes/Dev/Unreal-engine/UE_5.8/` — installé |
| Assets | `/Volumes/Dev/Unreal/Assets/` — créé ; emplacement Launcher à vérifier |
| Projet de création | `MakeupAvatarLab/MakeupAvatarLab.uproject` — personnage neutre sauvegardé dans Content/Characters/MetaHumans |
| Exports sources | `/Volumes/Dev/Code/Makeup_Lab_3D/assets-source/metahuman/` — FBX, GLB, scènes et contrôles présents |

Le volume doit être monté avant Epic/Unreal. Les logs du premier lancement confirment les chemins DDC/Zen externes et le service Zen opérationnel sur localhost ; `cache-validation.json` conserve ces lignes et la résolution du lien Application Support. Les liens ne prouvent pas qu’une version future n’utilise aucun autre cache. Quelques préférences et logs peuvent rester dans la bibliothèque macOS.

## Dépendance Metal et modes d’exécution

Le premier démarrage graphique a révélé une toolchain Metal manquante derrière la commande `metal` de Xcode 27.1. Le composant Apple **27A266a** a été téléchargé et une copie exportée sur `/Volumes/Dev/Unreal/Downloads/MetalToolchain/` (~907 Mo). Son installation est gérée par macOS dans `/System/Library/AssetsV2/` et montée via Cryptex ; il s’agit d’un composant Apple système, distinct du moteur et de ses caches externes. `metal-toolchain.json` confirme son activation ; `metal-smoke.json` prouve compilation et liaison réelles d’un kernel, sans prétendre l’avoir exécuté sur GPU.

La qualification API et la création locale fonctionnent en commandlet NullRHI, avec zéro erreur/avertissement. L’export géométrique 5.8.4 appelle des notifications Slate : le même mode s’arrête sur une assertion. `--export-geometry` utilise donc **ExecutePythonScript dans l’éditeur complet avec SlateNullRenderer**, qui se ferme après le script. Ce mode sauvegarde la tête. Le convertisseur FBX prépare ensuite des données de rendu, même sans cuisson de matériaux : `--export-fbx --render` utilise un commandlet avec `AllowCommandletRendering` et charge le niveau vide Entry. Cette procédure a réussi deux fois, dont une répétition complète avec une nouvelle extraction. Les relevés d’échec restent conservés comme diagnostic historique.

Le premier démarrage graphique Metal a initialisé le GPU puis engagé ses compilations de shaders à froid. Il a été arrêté pour poursuivre le pipeline de géométrie sans viewport ; voir `native-metal-startup.json`. Une vérification graphique complète de Creator reste à réaliser.

## Procédure validée et reprise

1. Réutiliser le personnage et ses exports ; une nouvelle requête cloud n’est pas nécessaire. `cloud-assets.json` prouve les textures sources sauvegardées, et `dcc-export.json` confirme le prérequis de rig. La sauvegarde pré-cloud est dans `assets-source/metahuman/backups/20261023_234146/`.
2. Extraction locale : `python3 scripts/run-metahuman-probe.py --export-geometry`, puis `--export-fbx --render`, via Portly. Le wrapper exige un rapport récent réussi, en plus du code retour. Chaque extraction utilise un nouveau dossier.
3. `python3 scripts/run-metahuman-probe.py --export-dcc --render` utilise l’éditeur complet avec Metal. La Texture Graph et le thumbnail nécessitent Slate/RHI. `Bake Makeup=False`, pas de ZIP ; manifest final, PNG et DNA non vides vérifiés et hashés. Le thumbnail gris de contrôle n’est pas une référence de rendu de peau.
4. `scripts/compare-metahuman-cloud-geometry.py`, dans Blender isolé avec `--python-exit-code 1`, compare les FBX pré/post-cloud. Topologie, UV et slots sont identiques ; déplacement maximum 0,121 µm sous tolérance numérique de 1 µm. Le GLB déjà mappé reste compatible. Rapport `cloud-geometry-comparison.json`.
5. `scripts/prepare-web-avatar.py` copie le GLB local vérifié ; exécuter ensuite `scripts/prepare-web-skin.py` pour joindre les textures du DCC et leur provenance. Ces scripts ne déploient ni n’envoient les assets. Rejouer le premier seul remet volontairement le manifest en mode géométrique.
6. Le studio charge le GLTFLoader à la demande. UV0 adresse couleur peau/yeux/dents sRGB et canal G de SRMF linéaire ; UV1 adresse le maquillage. La peau n’est jamais repeinte ou copiée dans l’atlas canonique. La normale neutre de tête est désormais appliquée, avec normalScale=(1,-1) et lecture linéaire ; le spéculaire natif vient de R de SRMF. Lire `../../benchmarks/2026-10-24-skin-rapport.md` pour la qualification. Les normales animées restent à la source.
7. Lire `benchmarks/2026-10-24-avatar-studio-rapport.md` et les rapports `browser-skin-paint-{gpu,cpu,webgl}.json` : deux allers-retours de surfaces, JSON exact, quantité conservée, undo/redo et import/rejeu. Le rendu PBR simplifié ne reproduit pas automatiquement les shaders, SSS, cornée, RigLogic ou grooms Unreal.

Suite : mieux qualifier les profils/bords et l’anatomie du mapping frontal ; normal maps et peau sous plusieurs éclairages ; performance 1080p ; champs physiques complets et pont image/caméra. Ne pas annoncer le P0 complet.

## Sources vérifiées

- [Installation Unreal](https://dev.epicgames.com/documentation/unreal-engine/install-unreal-engine?lang=en-US)
- [Création et Core Data](https://dev.epicgames.com/documentation/en-us/metahuman/getting-started-with-metahuman-creator)
- [Outil d’export](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-export-tool-in-unreal-engine)
- [API Python et préalables d’export](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-python-scripting-in-unreal-engine?lang=en-US)
- [Modes commandlet et éditeur complet pour Python](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python)
- [Licence MetaHuman](https://www.metahuman.com/license)

## GLB et UV canoniques — mise à jour

Le GLB statique est référencé par `glb-geometry.json`. `scripts/prepare-metahuman-geometry.py` préserve les UV natifs, retire les surfaces `M_Hide` (4 668 triangles) et n’exporte pas les 874 os de contrôle. Résultat : 59 426 triangles, 2 191 340 octets, matériaux gris. `browser-geometry-inspection.json` et la capture `output/playwright/metahuman-geometry-webgpu.jpg` vérifient le chargement et le rendu WebGPU.

`scripts/landmark-reference.html` exécute MediaPipe localement sur le rendu Blender frontal gris. Le paquet `@mediapipe/tasks-vision` est figé à 1.1.1 ; les poids float16 version 1 (3 758 596 octets) et leur provenance/licence sont dans `assets-source/models/mediapipe-face-landmarker/`. Les trois fiches modèle officielles indiquent Apache-2.0. Aucun portrait ni caméra utilisateur n’est utilisé. Les 478 repères sont dans `frontal-landmarks.json`.

`scripts/map-metahuman-canonical.py` utilise les 468 premiers repères et la triangulation canonique pour ajouter `MakeupCanonical`, tout en conservant exactement UV0. Un rayon de visibilité 3D exclut les surfaces cachées avec une tolérance de 0,5 mm ; une face dont un sommet n’est pas mappé reste exclue. Les UV hors domaine valent (-2,-2) avant glTF. Le mapping est une estimation depuis une vue unique, pas une correspondance anatomique de référence.

`canonical-mapping.json` référence le GLB de contrôle : 21 737 triangles mappés, 37 689 exclus, 2 985 020 octets. Les rendus face/¾/arrière sont conservés avec le `.blend`. `scripts/avatar-reference.html?avatar=metahuman-mapping` charge ce GLB et **échantillonne le masque de régions sur UV1** via TSL ; le shader ignore les couleurs de diagnostic du GLB. **L’export Blender glTF inverse V** : shader et raycasts appliquent `v_canonique = 1 - v_glTF`. Les quatre raycasts avant reconnaissent les bonnes régions et les quatre arrière ne reçoivent aucun maquillage ; `browser-mapping-inspection.json` et la capture `metahuman-canonical-webgpu.jpg` conservent la preuve.

La peau et la peinture continue sont désormais intégrées au studio, voir le rapport du 24 octobre. Les coutures/bords, la validation anatomique indépendante et les mesures finales restent à faire. Aucun benchmark FPS 1080p de cet avatar n’a été effectué.

## Accord Epic et résultat

Le refus automatique initial précédait tout envoi. L’utilisateur a ensuite répondu explicitement « Oui, autoriser les requêtes Epic » pour la géométrie synthétique et les paramètres de MakeupNeutral. `cloud-request-status.json` conserve l’action, les données, l’accord et l’historique du refus. Ne pas redemander cet accord pour cette même opération. Toute nouvelle condition contractuelle affichée reste à valider par l’utilisateur.

`request-metahuman-cloud-assets.py` a été exécuté avec succès : sauvegarde NVMe, `request_auto_rigging` JOINTS_ONLY, puis `request_texture_sources`, appels bloquants sans progression UI. Il ne lit ni ne fournit d’identifiants. Le `.uasset` sauvegardé avec textures mesure 112 138 616 octets, SHA256 `df2ec2c0d36aff5782e12881d5dce5c296d58bd471a8cc45c7107368f3176abb`. L’export DCC ultérieur a confirmé le prérequis de rig. Cela ne constitue pas une intégration de l’animation faciale dans le navigateur.

## Visages presets — 26 octobre 2026

Quatre presets Epic installés localement (`/MetaHumanCharacter/Optional/Presets`) sont dupliqués dans le projet : Vivian, Aoi, Lani et Zuri. Leurs rapports sont dans `faces/<Nom>/`, leurs sources dans `assets-source/metahuman/faces/<Nom>/` ; MakeupNeutral garde ses chemins historiques. `presets-inspection.json` liste les 29 presets : tous sont des `MetaHumanCharacter` sans textures haute résolution, d’où la requête Epic, autorisée par l’utilisateur le 26 octobre (`cloud-request-status.json`, `preset_faces_authorization`).

Chaîne, via Portly, avec `--character <Nom>` :

1. `run-metahuman-probe.py --create-from-preset` (commandlet NullRHI) duplique le preset ; `--request-cloud-assets` demande rig JOINTS_ONLY et textures sources ; puis `--export-geometry`, `--export-fbx --render`, `--export-dcc --render`. La géométrie est exportée après la requête : aucune comparaison pré/post-cloud n’est nécessaire.
2. L’export DCC écrit toutes les cartes, corps compris, sans option pour les limiter : son empreinte mémoire dépasse 9 Go puis augmente. Les jobs `portly temp` relèvent du groupe « Temporary » et de la limite **globale** (6 Go), pas de celle du projet : ils sont arrêtés (code 143). Avec l’accord de l’utilisateur du 27 octobre, les exports DCC sont lancés directement, l’un après l’autre, avec un délai de 30 min ; les autres étapes restent sous Portly et aucun réglage Portly n’est modifié.
3. Blender : `prepare-metahuman-geometry.py -- <racine> <Nom>`, puis `transfer-canonical-mapping.py -- <racine> <Nom>`. Le transfert exige les mêmes polygones, slots et points UV0 que MakeupNeutral et apparie chaque coin par slot et UV0 (l’export peut trianguler ou ordonner autrement) : un look tombe sur les mêmes points anatomiques de chaque visage. La projection reste celle, expérimentale, de MakeupNeutral.
4. `prepare-web-avatar.py <Nom>` et `prepare-web-skin.py <Nom>` publient dans `apps/web-studio/public/assets/avatars/<nom>/`. La convention de normale est héritée de MakeupNeutral (même topologie, même export des tangentes).
5. `node scripts/prepare-face-hair-fit.mjs <nom>` écrit `hair-fit.json` (`face-hair-fit-v1`) : similitude du crâne neutre vers le visage (Umeyama, même topologie) et écart radial résiduel des crânes sur la grille de `hair-profile.json`. Les coiffures restent ajustées à MakeupNeutral ; le studio les déplace au chargement.
6. `render-face-thumbnails.py -- <racine> <id> …` rend les vignettes de la galerie (sans cheveux, matériaux Blender simplifiés).

## Détails des yeux — 28 octobre 2026

`scripts/prepare-eye-details.py -- <racine> [Nom]` exporte les sections auxiliaires 5 (eyeshell, 980 triangles) et 7 (eyeEdge, 386 triangles) de la tête LOD0 depuis le FBX de `geometry-export.json`, avec la transformation de la tête, dans `eye-details.<hash>.glb`. Le manifeste de l’avatar reçoit `eyeDetails` et le rapport `eye-details.json`. Le GLB de peau et le mapping canonique ne changent pas. Les sections sont identifiées par leurs rendus isolés ; leurs matériaux Unreal ne sont pas exportés.

## Quatre profils supplémentaires — 2 novembre 2026

Aera, Asha, Ada et Tuya suivent la même chaîne et sont disponibles dans la galerie
(neuf profils au total). Rigs, textures et exports DCC ont réussi après les accords
explicites conservés dans `cloud-request-status.json`. Ne pas répéter ces appels.
Voir `benchmarks/2026-11-02-profils-diversifies-rapport.md` pour les 53 tests ciblés,
les trois parcours navigateur et les limites du mapping.

Pour les surfaces ajoutées depuis octobre : `prepare-eyelashes.py -- <racine> <Nom>`
dans Blender exporte la section 6 et sa texture alpha, en vérifiant les sources FBX
et DCC. `node scripts/prepare-brow-fit.mjs <id> …` prépare les six sourcils ;
`python3 scripts/prepare-neck-mapping.py <id> …` transfère l’îlot du cou par UV0.
Passer les nouveaux identifiants explicitement pour préserver les assets existants.

## Animation du visage — 4 novembre 2026

`node scripts/prepare-face-motion.mjs [identifiant…]` cuit `face-motion-v1` depuis le `head.dna`
local de chaque visage, sans accès réseau ni nouvelle requête Epic, et écrit `face-motion.json` et
son binaire dans le dossier web de l’avatar. Les GLB publiés ne sont pas modifiés. Le script s’arrête
si un sommet n’a pas de correspondance dans le DNA. À relancer après tout nouvel export de visage.
Voir `../../FACE_MOTION_MODEL.md`.
