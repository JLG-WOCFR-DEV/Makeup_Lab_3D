# Préparation avatar — 23 octobre 2026

Rapport historique. L’accord Epic, les textures et l’intégration au studio ont depuis abouti : voir [le rapport du 24 octobre](2026-10-24-avatar-studio-rapport.md). Les mentions d’attente ci-dessous décrivent l’étape précédente.

Cette étape prépare le pipeline d’assets. Elle ne valide ni l’intégration MetaHuman au studio ni le P0 complet.

## Installation externe

Launcher officiel Epic 20.3.6, installé dans `/Volumes/Dev/Unreal/Launcher/Epic Games Launcher.app`. Signature stricte et Gatekeeper : succès ; identité Developer ID Epic et notarisation acceptées. Le DMG source et les preuves de vérification sont conservés dans les relevés `pipeline/metahuman/launcher-*.json`.

Après connexion et intervention de l’utilisateur dans le Launcher, l’installation 5.8.4 s’est terminée dans `/Volumes/Dev/Unreal-engine/UE_5.8`. Le manifeste final confirme les données MetaHuman (`metahuman_content`), le staging sur ce même volume et `bIsIncompleteInstall=false`. L’option Android et les sources moteur sont également installées. Taille annoncée : 61 529 168 259 octets. `engine-installation.json` conserve le relevé horodaté.

Les liens Epic Application Support, cache Launcher, DDC et Zen pointent vers le NVMe. Le premier lancement du commandlet Unreal confirme DDC externe, ZenData externe et le service Zen opérationnel sur localhost ; voir `cache-validation.json`. La version 5.5 apparaissant dans les logs du Launcher est celle de son propre runtime.

## Qualification MetaHuman locale

L’API 5.8.4 est disponible : classes de création, paramètres et méthodes d’export inspectés réellement dans `engine-probe.json`. La création du personnage `MakeupNeutral` réussit et son `.uasset` est sauvegardé, avec maquillage remis aux valeurs neutres. Ces deux commandlets se terminent sans erreur ni avertissement. Les pics de mémoire physique rapportés par Unreal sont respectivement 1 281 et 2 396 Mo ; ce sont des tests CPU, pas des benchmarks de viewport Creator.

Une tête SkeletalMesh de contrôle de 18 290 318 octets a ensuite été extraite et sauvegardée dans le projet. `geometry-stage.json` conserve le chemin et son SHA-256. Le FBX LOD0 de 4 182 592 octets est maintenant validé et importé dans Blender 5.2.1. La procédure finale a été rejouée avec une nouvelle extraction : les deux étapes et l’inspection Blender réussissent. La dernière importation compte 34 657 sommets, 64 094 triangles, un canal `DiffuseUV` aux coordonnées finies dans [0,1], et 874 os. Ce comptage ne prouve pas un rig facial personnalisé. Les matériaux restent ceux de contrôle ; aucun rig ou texture haute résolution n’a été demandé au cloud.

Les essais ont isolé trois contraintes de cette version : notifications Slate dans Geometry Export (échec en commandlet pur), toolchain Metal absente au premier démarrage graphique (corrigée), puis préparation des données de mesh du convertisseur FBX qui requiert le rendu même lorsque la cuisson des matériaux est désactivée. Le mode éditeur NullRHI sauvegarde le maillage ; le batch de conversion active `AllowCommandletRendering` avec un niveau Entry vide. Les premiers essais et leurs assertions sont conservés dans les JSON de diagnostic ; aucun moteur n’a été modifié et aucune assertion n’a été supprimée.

La toolchain Apple **27A266a** est installée et activée. Sa copie exportée sur le NVMe représente environ 907 Mo ; le composant utilisé reste géré par macOS dans ses assets système et un montage Cryptex. `metal-smoke.json` vérifie compilation et liaison d’un kernel Metal, avec sorties et cache de modules dans le projet externe. L’initialisation Metal native réussit ensuite. Un démarrage graphique à froid a été arrêté pendant les compilations initiales pour poursuivre l’export sans viewport ; `native-metal-startup.json` conserve ses événements. Cela ne constitue pas une validation du photoréalisme ou de la fluidité de Creator.

## Référence de peau licenciée et testée

Le scan **Infinite, 3D Head Scan**, Lee Perry-Smith / Infinite-Realities, a été téléchargé depuis [McGuire Computer Graphics Archive](https://casual-effects.com/data/). Son fichier de licence dans l’archive confirme **CC BY 3.0** ; les crédits McGuire/Cárdenas et la licence sont conservés. La provenance et les SHA-256 figurent dans `assets-source/reference/lps-head/provenance.json`.

| Vérification réelle | Résultat |
| --- | --- |
| Import dans Blender 5.2.1 LTS isolé | réussi |
| Géométrie source | 8 844 sommets ; 17 684 triangles après triangulation |
| Géométrie glTF chargée dans le navigateur | 9 287 sommets après séparation aux discontinuités UV/normales ; 17 684 triangles |
| Texture peau | 4096 × 4096, sRGB |
| Relief | source non colorimétrique convertie en normale tangentielle 2048² |
| Attributs GLB chargés | position, normale, UV0, tangente |
| Renderer observé | WebGPUBackend |
| Résolution du renderer de contrôle | 768 × 768, DPR 1 |
| Mapping canonique | absent |
| Calibration / SSS | absents |

Le GLB contient les deux textures ; la structure a été inspectée puis chargée et rendue dans un navigateur réel. La référence de contrôle est séparée du studio et ne modifie ni son atlas ni ses looks sauvegardés.

![Preuve de rendu du GLB sur WebGPU](../output/playwright/avatar-reference-webgpu.jpg)

Les scripts `inspect-lps-head.py` et `prepare-lps-head.py` s’exécutent avec Blender en arrière-plan via Portly. Les originaux restent dans `original/` ; les exports, le `.blend` de préparation et les rapports sont dans `derived/`. La page de contrôle est `scripts/avatar-reference.html`, accessible en développement via le chemin `/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/avatar-reference.html` sur le serveur 5194.

Le relief importé par défaut était marqué sRGB ; le script le corrige en Non-Color avant le bake normal. Le bake utilise un seul échantillon, suffisant pour cette normale déterministe. Le rendu de contrôle utilise 32 échantillons. Roughness et specular sont des réglages de référence non calibrés, sans SSS ; aucune équivalence avec la peau MetaHuman n’est revendiquée. Aucun benchmark FPS de cet avatar n’a été effectué.

## Travail suivant

Préparer les textures et le GLB de l’avatar. Le mapping canonique séparé des UV de peau et la composition du maquillage restent les prochaines preuves visuelles à produire. Le contrôle TypeScript du viewer de référence passe. Les 20 fichiers de l’archive d’origine sont toujours conformes à `SHA256SUMS.txt`. Le pipeline natif de géométrie fonctionne sur ce M4 / 24 Go ; le viewport Creator et le photoréalisme complet restent à mesurer.

## Complément : GLB MetaHuman et projection canonique

Le GLB géométrique est désormais préparé et rendu sur le backend WebGPU. Les slots `M_Hide` (4 668 triangles) et le squelette de contrôle sont exclus. Restent 59 426 triangles, pour 2 191 340 octets ; les UV natifs de peau sont conservés. Les quatre vues Blender confirment l’orientation, puis le navigateur charge réellement les quatre primitives peau/dents/yeux. `glb-geometry.json` et `browser-geometry-inspection.json` identifient les fichiers et leurs attributs.

La détection MediaPipe locale sur le rendu frontal synthétique fournit 478 repères. Les poids version 1 et le paquet 1.1.1 sont figés avec provenance et licence Apache-2.0 vérifiée dans les trois fiches modèles officielles. Ce test ne traite aucune photo personnelle ni caméra. La projection barycentrique des 468 premiers repères ajoute UV1 ; un contrôle de visibilité 3D exclut les surfaces cachées. L’empreinte binaire d’UV0 est inchangée avant/après ajout. Le GLB de contrôle mappé pèse 2 984 676 octets ; 21 737 triangles sont mappés, les autres restent hors atlas.

Le test WebGPU utilise une texture de régions 1024² échantillonnée sur UV1 par TSL, en remplaçant le matériau de couleurs de sommets du GLB. Les raycasts ont d’abord révélé l’inversion V de l’export glTF. La conversion `v_canonique = 1 - v_glTF` est désormais appliquée au shader et aux clics. **Huit contrôles passent** : quatre régions anatomiques correctes à l’avant, quatre rayons depuis l’arrière avec résultat hors région. Les rendus ¾ et arrière Blender confirment visuellement les exclusions. `browser-mapping-inspection.json` contient les coordonnées et les résultats.

![Contrôle WebGPU des régions canoniques sur le MetaHuman neutre](../output/playwright/metahuman-canonical-webgpu.jpg)

Cela valide une projection expérimentale sur une topologie indépendante. La précision des contours des lèvres, les zones latérales auto-occluses, les coutures, la peinture continue, le transfert/replay d’un look complet et le rendu de peau restent à qualifier. Ce contrôle n’est pas un benchmark FPS ni une validation du photoréalisme. Le studio principal reste sur le canonique.

La requête cloud Epic rig/textures a été refusée par la vérification automatique d’autorisation avant son lancement. Une question explicite est en attente ; `cloud-request-status.json` décrit l’envoi envisagé. Le script prépare une sauvegarde locale préalable et utilise l’API officielle ; il n’a pas été exécuté. Aucune condition contractuelle n’a été acceptée par l’agent.

Validation finale de cette étape : `npm run build` et les **16 tests** passent. Le gros chunk de production connu reste signalé (375,38 ko gzip) ; MediaPipe n’est importé que par l’outil de préparation séparé, pas par le studio de production.
