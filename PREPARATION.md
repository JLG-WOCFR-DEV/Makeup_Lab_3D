# Makeup Lab 3D — reprise du projet

Ce document complète l’archive du 22 octobre sans la modifier. La section suivante donne l’état au 28 octobre 2026. Le reste est le journal de reprise des 23 et 24 octobre, conservé tel quel : ses constats « à faire » ou « prévus » décrivent l’état de ces dates.

## État courant (28 octobre 2026)

Point d’entrée : [BILAN_CLAUDE_2026-10-28.md](BILAN_CLAUDE_2026-10-28.md), puis `RUNTIME.md` pour lancer et essayer le studio. Le dossier est un dépôt git depuis le 24 octobre. Le travail courant est sur la branche `fiabilite-b1-b3`. Les assets Epic et leurs dérivés restent ignorés.

- **Fait depuis la pause du 24 octobre :**
  - historique par checkpoints exacts (`replay-cache-v1`) ;
  - éclairage IBL (`studio-light-v1`) et ergonomie : rotation permanente, raccourcis, mode focus ;
  - catalogue `makeup-catalog-v2` de 17 produits et trousse composable ;
  - pigments Kubelka-Munk (`pigment-km-v1`) ;
  - peau vivante (`skin-shading-v1`) et yeux (`eye-shading-v1`, `eye-surround-v1`) ;
  - paupières et teint (`p1-regions-v2`, MakeupLook v0.6) puis atlas adaptatif (v0.7) ;
  - 15 coupes en cartes Epic avec `hair-shading-v1` ;
  - cinq visages MetaHuman (Neutre, Vivian, Aoi, Lani, Zuri) ;
  - découpage de `studio.ts`.
- **Fiabilisation du 28 octobre :**
  - verrou de l’étude pendant les rejeux et perte GPU (B1, B3) ;
  - diagnostics GPU de l’atlas adaptatif (B2) ;
  - tests au bit près sans délais dépassés ;
  - rendu React pur.

  Voir `benchmarks/2026-10-28-b1-b3-rapport.md`, `2026-10-28-b2-rapport.md` et `2026-10-28-tests-react-rapport.md`. Suite : 188/188 tests, build réussi.
- **Toujours à faire avant le P0 :**
  - recette anatomique sur les cinq visages ;
  - qualification des performances en 1080p ;
  - applicateurs différenciés et gestion complète des calques ;
  - calibration des matières et des couleurs ;
  - cils et occlusion de la bouche ;
  - pont image/clip, puis caméra.

  Le P0 n’est pas terminé.

## Journal de reprise (23–24 octobre)

**Pause demandée par l’utilisateur (24 octobre) :** développement suspendu au jalon de morphologie validé, avant l’implémentation du cache d’historique. La passation pour une revue avec Claude est dans `PASSATION_CLAUDE_2026-10-24.md`. Le développement a repris le 25 octobre ; le cache d’historique est fait.

**Modification des visages :** à la demande du 24 octobre, onze réglages locaux
du visage, des yeux, du nez et de la bouche sont disponibles dans « Le rendu →
Modifier le visage ». Forme réversible, UV conservés, profil séparé dans .makeup
v2 ; lecture v1 maintenue. Build, 105 tests et les trois moteurs passent.
Lire `FACE_SHAPE_MODEL.md` et `benchmarks/2026-10-24-face-rapport.md`.
Cette première version est symétrique et ne régénère pas l’identité DNA ou le
rig MetaHuman. Aucune nouvelle requête Epic ni écriture dans l’étude enregistrée.

**Mise à jour après expérimentation :** le jalon d’atlas/pinceau a été implémenté et testé. Lire désormais `RUNTIME.md` pour lancer le studio, et `benchmarks/2026-10-23-rapport.md` pour les preuves et le travail restant. Les constats « spécifications uniquement » ci-dessous décrivent l’état avant cette implémentation.

**Deuxième étape :** dépôt, estompe et composition du visage sur WebGPU, avec référence CPU et qualification numérique conservées (`benchmarks/2026-10-23-gpu-rapport.md`). Le P0 complet reste en cours.

**Préparation MetaHuman :** Launcher Epic 20.3.6 et Unreal 5.8.4/Core Data installés sur le NVMe ; signatures vérifiées. DDC et Zen externes confirmés dans les logs. Après accord explicite « Oui, autoriser les requêtes Epic », rig JOINTS_ONLY et textures sources obtenus pour le personnage synthétique MakeupNeutral. Une sauvegarde locale précède ces appels. L’export DCC sans maquillage a produit 31 fichiers. Aucun accord contractuel n’a été accepté par l’agent. Les constats d’absence d’installation et les chemins « prévus » plus bas décrivent l’état initial.

**Avatar dans le studio :** GLB de 59 426 triangles, textures peau/yeux/dents et rugosité native chargés localement. UV0 préservé pour la peau, UV1 MediaPipe pour le look. Changement canonique/MetaHuman, rotations, quatre régions, annulation et import/rejeu qualifiés sur WebGPU compute, CPU sur WebGPU et CPU sur WebGL2. 23 tests passent. Lire `benchmarks/2026-10-24-avatar-studio-rapport.md`. Le mapping frontal reste expérimental ; normal maps, SSS, cornée/grooms, physique complète et pont caméra restent à développer/qualifier.

**Réserve de pinceau :** les nouveaux gestes utilisent maintenant un budget fini, une recharge manuelle et un débit lié à la durée. Le format v0.2 préserve les gestes v0.1. Le bilan et les parcours GPU/CPU/WebGL2 passent, ainsi que les 32 tests et le build ; React Doctor reste à 92/100. Voir `benchmarks/2026-10-24-brush-rapport.md`. À cette étape, les champs physiques séparés et le séchage restaient à développer ; ils sont décrits dans la mise à jour suivante.

**Champs matière et temps :** les nouveaux gestes v0.3 séparent pigment, liant et véhicule ; le séchage préserve pigment/liant, modifie les reflets et se rejoue avec le temps enregistré. 43 tests, build et parcours GPU/CPU/WebGL2 passent ; le contrôle GPU de dix minutes simulées et sa réouverture passent. Lire `benchmarks/2026-10-24-film-rapport.md`. Le P0 reste en cours, notamment diffusion autonome, rendu avancé, stockage et pont image/vidéo.

**Persistance :** archives .makeup avec checkpoints Float32 et sauvegarde volontaire IndexedDB. Les trois modes restaurent exactement les champs et le rendu local de vingt gestes ; 55 tests et build passent, React Doctor reste à 92. Le parcours UI a également sauvegardé puis restauré l’étude ouverte de 32 gestes. Lire `PROJECT_FORMAT.md` et `benchmarks/2026-10-24-project-rapport.md`. Le P0 reste en cours.

**Peau détaillée :** normale neutre Epic et spéculaire SRMF intégrés sur UV0, avec signe tangent qualifié et contrôle shader. Trois modes passent sans modifier les champs ; 58 tests, build et React Doctor 92. Les ajouts de coiffure apparus dans le dossier ont été préservés. Lire `benchmarks/2026-10-24-skin-rapport.md`. Le P0 reste en cours.

**Étalement des films :** `surface-flow-v1` et MakeupLook v0.4 ajoutent un transport conservatif humide par pas fixes, sur GPU et dans les deux replis CPU. Les imports anciens restent inchangés jusqu’à une activation explicite au temps courant. Les événements sont portables, la reprise .makeup reste sans perte ; import/rejeu et historique v0.4 sont asynchrones. Lire `FLOW_MODEL.md` et `benchmarks/2026-10-24-flow-rapport.md`. Le prélèvement, la calibration, les géodésiques, le cache d’historique, la qualification 1080p et le pont image/vidéo restent notamment à faire. L’étude enregistrée de 32 gestes et les coiffures ont été préservées. Le P0 reste en cours.

**Prélèvement et réserve retenue :** `brush-pickup-v1` et le conteneur v0.5 ajoutent une réserve d’estompeur qui survit aux gestes, un nettoyage annulable et un bilan incluant la matière retirée. `.makeup` conserve cette réserve avec `paint-f32-v2`, sans changer les anciens formats. Les passes GPU sont locales et parallélisées ; l’historique cède aussi la main dans un long geste en pause. Les 82 tests et le build passent. Lire `PICKUP_MODEL.md` et `benchmarks/2026-10-24-pickup-rapport.md`. La calibration, les géodésiques, le cache d’historique, la qualification 1080p et le pont image/vidéo restent à poursuivre ; le P0 reste en cours.

## Décisions de reprise

Décisions du 23 octobre. La première a été remplacée le 24 octobre par la demande de l’utilisateur de solliciter Claude (voir `AGENTS.md`).

1. **Codex prend la suite.** La passation à Claude prévue dans l’archive est suspendue conformément à la demande actuelle.
2. **Conserver l’orientation produit :** studio de maquillage 3D, puis essayage caméra ; priorité à l’équilibre entre matière crédible et photoréalisme.
3. **Conserver la stack documentée pour le premier prototype :** TypeScript, React, Three.js/WebGPU, atlas facial canonique et format `MakeupLook` indépendant de l’avatar.
4. **Évaluer MetaHuman pour fabriquer l’avatar.** C’est une piste de production d’assets ; ce choix ne rend pas Unreal nécessaire à l’exécution de l’application web.
5. **Différer le téléchargement d’Unreal pour le jalon initial.** Le premier test de pinceau/atlas peut se faire sur le visage canonique. L’installation devient utile pour l’essai de création/export d’un avatar MetaHuman.

Les points 3 à 5 sont la recommandation technique de reprise, fondée sur le cahier existant ; ils ne constituent pas une nouvelle demande utilisateur de développer toute l’application.

## Contexte retrouvé

- Projet ChatGPT : **Makeup lab**.
- Chat consulté : **Concevoir une application makeup 3D** (`6ada3b3b-64dc-83eb-a565-398f83c4840c`). Ses messages utilisateur confirment le choix hybride et la priorité physique/photoréalisme.
- Le dossier local contient déjà les transcriptions, les spécifications v0.1, les contrats et le ZIP d’origine.
- Contrôle effectué : les **20 entrées** de `SHA256SUMS.txt` sont conformes avant ajout de ces fichiers de reprise.
- État réel : spécifications uniquement ; aucune application exécutable, aucun moteur de maquillage ni benchmark livré dans ce dossier.

## Environnement observé

| Élément | Constat local |
| --- | --- |
| Ordinateur | Mac mini, Apple M4, CPU 10 cœurs, GPU 10 cœurs |
| Mémoire | 24 Go unifiés |
| Système | macOS 27.0.1 |
| Outils Apple | Xcode 27.1 ; Xcode sélectionné ; compilateur `metal` trouvé |
| Espace système | Environ 96 Gio disponibles au moment du relevé |
| Volume `/Volumes/Dev` | Environ 1,8 Tio au total et 690 Gio disponibles |
| Dossier projet | `/Volumes/Dev/Code/Makeup_Lab_3D` |
| Installation Epic/Unreal | Aucune trouvée dans les emplacements standards inspectés (`/Applications`, `/Users/Shared`, dossiers utilisateur Epic/Unreal) |
| Dépôt Git | Le projet local est signalé comme non Git par l’application (dépôt git créé le 24 octobre, commit de référence `41758d8`) |

Ces constats ne sont pas un test de fonctionnement d’Unreal ou de MetaHuman. La liaison physique et les performances du volume `/Volumes/Dev` n’ont pas été mesurées. L’archive mentionne aussi une station RTX 4080 / 64 Go, dont la disponibilité actuelle n’a pas été vérifiée.

## Ce que MetaHuman apporte et ce qui reste à construire

MetaHuman Creator permet de créer un personnage humain détaillé avec peau, yeux, géométrie et rig. Il est intégré à Unreal et disponible sur macOS depuis la version 5.7. Epic documente également la version 5.8 et ses outils d’export.

La configuration recommandée publiée par Epic pour Creator/Animator mentionne 32 Go de RAM, 16 cœurs physiques performants et un GPU de classe RTX 3070, RX 6800 XT ou Apple M2 Ultra, avec 8 Go de mémoire vidéo. L’assemblage peut dépasser 32 Go. **Le Mac M4 / 24 Go observé est sous cette recommandation ; cela n’établit pas une incompatibilité, mais impose un essai mesuré avant d’en faire la machine de production des avatars.**

Pour Makeup Lab, il reste à réaliser :

- un essai d’export de tête et de textures vers un outil de préparation tel que Blender, puis vers GLB ;
- l’adaptation des matériaux de peau, lèvres, yeux et cheveux au rendu Three.js ;
- la correspondance entre les UV de l’avatar et l’atlas canonique du maquillage ;
- les comportements de dépôt, accumulation, estompe et film cosmétique ;
- le transfert du même look vers le suivi caméra.

La présence de réglages de maquillage dans MetaHuman ne prouve pas ces fonctionnalités propres à notre moteur. Le rendu visible dans Unreal ne constitue pas non plus une preuve de rendu équivalent dans le navigateur.

Epic indique que les MetaHumans peuvent être utilisés avec d’autres moteurs et logiciels. La licence applicable aux assets retenus et à leur distribution devra être documentée au moment de leur intégration ; aucun asset tiers n’a été téléchargé ici.

## Organisation de stockage prévue pour Unreal

Les chemins ci-dessous sont **prévus**, pas créés ni configurés par cette reprise.

| Données | Emplacement prévu |
| --- | --- |
| Installation moteur | `/Volumes/Dev/Unreal/UE_<version-stable>` |
| Projet de création d’avatar | `/Volumes/Dev/Code/Makeup_Lab_3D/pipeline/metahuman/` |
| Cache local DDC/Zen | `/Volumes/Dev/Caches/UnrealEngine/DDC/` |
| Bibliothèque/cache d’assets Epic/Fab | `/Volumes/Dev/Unreal/Assets/` |
| Téléchargements d’installation | `/Volumes/Dev/Unreal/Downloads/` |
| Exports d’avatar | `/Volumes/Dev/Code/Makeup_Lab_3D/assets-source/metahuman/` |

Avant le premier lancement :

1. Choisir une version **stable** d’Unreal disponible pour macOS ; la version exacte reste à sélectionner dans le Launcher. Activer **MetaHuman Creator Core Data** dans les options d’installation, puis le plugin Creator dans le projet.
2. Choisir explicitement le répertoire d’installation sur `/Volumes/Dev` et régler les emplacements de bibliothèque/téléchargement exposés par la version du Launcher.
3. Régler **Global Local DDC Path** vers le chemin externe indiqué, avant l’import/assemblage des personnages. Préparer la configuration avant le premier lancement lourd pour éviter une première génération du cache sur le disque système.
4. Contrôler le stockage **Zen**, utilisé par défaut dans les Unreal récents : Epic indique qu’il respecte un chemin local DDC personnalisé situé hors de la racine de travail Unreal et utilise un sous-dossier `Zen`. Le chemin proposé est volontairement hors du projet et du moteur.
5. Vérifier les chemins DDC/Zen dans les logs, l’espace libre et la mémoire durant une petite création/assemblage. Réduire le contenu chargé et le coût des cheveux pour l’essai initial. Ne pas activer une collecte de capture faciale sans besoin du projet.

La contrainte porte sur le moteur et les données volumineuses. Quelques préférences, logs ou composants système peuvent rester dans la bibliothèque macOS ; aucun déplacement global ni lien symbolique de `~/Library` n’est effectué.

## Première preuve à produire

Recommandation du 23 octobre, réalisée depuis : peinture canonique, puis MetaHuman affiché dans le navigateur avec la même trace (voir `benchmarks/2026-10-23-gpu-rapport.md` et `benchmarks/2026-10-24-avatar-studio-rapport.md`).

Le jalon suivant recommandé reste **P0-001** : initialiser le renderer, charger le visage canonique, afficher les UV/régions et déposer une trace persistante sur une joue. La trace doit rester ancrée pendant la rotation et respecter gauche/droite anatomiques. Il faut identifier le backend réellement utilisé et vérifier séparément la disponibilité du compute.

Après cette preuve, l’essai MetaHuman doit démontrer une tête exportée et affichée dans le navigateur sous plusieurs éclairages, puis le placement correct de la même trace canonique sur cet avatar. C’est le critère utile pour retenir cet asset.

## Sources Epic consultées le 23 octobre 2026

- [MetaHuman Creator intégré à Unreal et installation des Core Data](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-in-unreal-engine)
- [Disponibilité macOS de Creator depuis MetaHuman 5.7](https://www.metahuman.com/releases/metahuman-5-7-is-now-available?lang=en-US)
- [Configuration matérielle recommandée](https://dev.epicgames.com/documentation/metahuman/metahuman-hardware-requirements-in-unreal-engine?lang=en-US)
- [Nouveautés MetaHuman 5.8, dont les outils d’export](https://dev.epicgames.com/documentation/metahuman/metahuman-5-8-release-notes-in-unreal-engine)
- [Cache DDC et redirection du stockage Zen](https://dev.epicgames.com/documentation/unreal-engine/using-derived-data-cache-in-unreal-engine?lang=en-US)
- [Licence MetaHuman et usage dans d’autres moteurs](https://www.metahuman.com/license)
